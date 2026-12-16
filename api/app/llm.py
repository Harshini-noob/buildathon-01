"""AI analyst: a second opinion from an LLM, used only after the instant verdict.

Provider: Gemini (free tier) by default, set GEMINI_API_KEY. Claude Haiku is used instead
if only ANTHROPIC_API_KEY is set, or if AI_PROVIDER=claude.

Rules it must live with:
- It never sets the score. It can only add flags.
- Every flag must quote words that are really in the input. Quotes we cannot find in the
  input are dropped, and the count of dropped flags is returned so the UI can say so.
- Answers are cached by input, so repeated demo checks are instant and use no quota.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
from collections import OrderedDict

import httpx

TIMEOUT_S = float(os.getenv("AI_TIMEOUT_S", "10"))
# Lite is the fast tier. Thinking models were too slow for an 8 to 10 s budget.
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-flash-lite-latest")
# Optional: "0" sends thinkingBudget 0 (2.5 models); "minimal"/"low" sends thinkingLevel (3.x models).
GEMINI_THINKING = os.getenv("GEMINI_THINKING", "").strip().lower()
CLAUDE_MODEL = "claude-haiku-5-5"

SYSTEM = """You check messages that Indian users receive (SMS, WhatsApp, UPI payment requests) for scams.
You are a second opinion: fast rules have already run. Find warning signs the rules may have missed.

Rules:
- Only report a warning sign if you can quote the exact words from the message that show it.
  Copy the quote character for character from the message. Never paraphrase or translate the quote.
- If nothing is suspicious, return an empty list. Do not invent problems. "Not sure" is a valid answer.
- Messages may be in English, Hindi (Devanagari) or Hinglish.
- Remember: scanning a UPI QR or approving a collect request always SENDS money. Banks never ask for
  OTP, PIN, KYC or remote-access apps by SMS or WhatsApp.
- Normal bank, UPI and shopping alerts are NOT warning signs: debit/credit alerts with a reference
  number, "Not you? Call <toll-free 1800/1860 number>", OTPs that say "never share", delivery updates.
  Only flag something that pushes the user to DO a risky thing: pay or send money, scan a QR, approve a
  collect request, share an OTP/PIN/code, install an app, open an unknown link, or call a mobile number.
  When the message is a normal alert, return no flags and overall "looks_safe".
- Write `reason_en` in simple English and `reason_hi` in simple Hindi (Devanagari) that a first-time
  smartphone user understands. One sentence each.
"""

CATEGORIES = ["refund_qr", "collect", "utility", "kyc", "secret", "remote", "lottery", "mistaken",
              "impersonation", "phishing_link", "job", "investment", "urgency", "generic"]
OVERALL = ["scam", "suspicious", "looks_safe", "not_sure"]

# JSON Schema (Claude structured outputs)
SCHEMA = {
    "type": "object",
    "properties": {
        "flags": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "quote": {"type": "string"},
                    "category": {"type": "string", "enum": CATEGORIES},
                    "reason_en": {"type": "string"},
                    "reason_hi": {"type": "string"},
                    "severity": {"type": "string", "enum": ["low", "medium", "high"]},
                },
                "required": ["quote", "category", "reason_en", "reason_hi", "severity"],
                "additionalProperties": False,
            },
        },
        "overall": {"type": "string", "enum": OVERALL},
    },
    "required": ["flags", "overall"],
    "additionalProperties": False,
}

# Same shape in Gemini's responseSchema format
GEMINI_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "flags": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "quote": {"type": "STRING"},
                    "category": {"type": "STRING", "enum": CATEGORIES},
                    "reason_en": {"type": "STRING"},
                    "reason_hi": {"type": "STRING"},
                    "severity": {"type": "STRING", "enum": ["low", "medium", "high"]},
                },
                "required": ["quote", "category", "reason_en", "reason_hi", "severity"],
            },
        },
        "overall": {"type": "STRING", "enum": OVERALL},
    },
    "required": ["flags", "overall"],
}


class AIError(Exception):
    pass


def provider() -> str | None:
    want = os.getenv("AI_PROVIDER", "").lower()
    has_g, has_c = bool(os.getenv("GEMINI_API_KEY")), bool(os.getenv("ANTHROPIC_API_KEY"))
    if want == "claude" and has_c:
        return "claude"
    if want == "gemini" and has_g:
        return "gemini"
    return "gemini" if has_g else ("claude" if has_c else None)


def available() -> bool:
    return provider() is not None


def model_name() -> str | None:
    p = provider()
    return GEMINI_MODEL if p == "gemini" else (CLAUDE_MODEL if p == "claude" else None)


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", s or "").strip().lower()


def verify_quotes(flags: list[dict], source_text: str) -> tuple[list[dict], int]:
    """Keep only flags whose quote is found in the input. Returns (kept, dropped_count)."""
    src = _norm(source_text)
    kept, dropped = [], 0
    for f in flags:
        q = _norm(f.get("quote", ""))
        if len(q) >= 3 and q in src:
            quote = f["quote"].strip()
            i = source_text.lower().find(quote.lower())
            f["evidence"] = [{"text": quote, "start": i, "end": i + len(quote) if i >= 0 else -1}]
            kept.append(f)
        else:
            dropped += 1
    return kept, dropped


def _prompt(text: str, rule_flag_ids: list[str], has_image: bool) -> str:
    p = (f"<message>\n{text}\n</message>\n\n"
         f"Rules already found: {', '.join(rule_flag_ids) or 'nothing'}.\n"
         "Report only extra warning signs, each with an exact quote from the message.")
    if has_image:
        p += " The image is a screenshot of the message; quote text exactly as it appears in <message> when possible."
    return p


def _gemini(text, rule_flag_ids, image_b64, media_type) -> tuple[dict, dict]:
    parts: list[dict] = []
    if image_b64:
        parts.append({"inline_data": {"mime_type": media_type, "data": image_b64}})
    parts.append({"text": _prompt(text, rule_flag_ids, bool(image_b64))})
    body = {
        "systemInstruction": {"parts": [{"text": SYSTEM}]},
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {"responseMimeType": "application/json", "responseSchema": GEMINI_SCHEMA,
                             "temperature": 0.2, "maxOutputTokens": 1500},
    }
    if GEMINI_THINKING.isdigit():
        body["generationConfig"]["thinkingConfig"] = {"thinkingBudget": int(GEMINI_THINKING)}
    elif GEMINI_THINKING:
        body["generationConfig"]["thinkingConfig"] = {"thinkingLevel": GEMINI_THINKING}
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent"
    r = httpx.post(url, json=body, timeout=TIMEOUT_S,
                   headers={"x-goog-api-key": os.environ["GEMINI_API_KEY"]})
    if r.status_code != 200:
        print(f"Gemini error {r.status_code}: {r.text[:300]}", flush=True)
        raise AIError(f"Gemini HTTP {r.status_code}")
    j = r.json()
    cands = j.get("candidates") or []
    if not cands or cands[0].get("finishReason") in ("SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST"):
        return {"flags": [], "overall": "not_sure", "note": "AI declined to answer"}, {}
    raw = "".join(p.get("text", "") for p in cands[0].get("content", {}).get("parts", []) if not p.get("thought"))
    um = j.get("usageMetadata", {})
    return json.loads(raw or "{}"), {"in": um.get("promptTokenCount"), "out": um.get("candidatesTokenCount")}


def _claude(text, rule_flag_ids, image_b64, media_type) -> tuple[dict, dict]:
    import anthropic
    content: list[dict] = []
    if image_b64:
        content.append({"type": "image", "source": {"type": "base64", "media_type": media_type, "data": image_b64}})
    content.append({"type": "text", "text": _prompt(text, rule_flag_ids, bool(image_b64))})
    client = anthropic.Anthropic(timeout=TIMEOUT_S, max_retries=0)
    try:
        resp = client.messages.create(
            model=CLAUDE_MODEL, max_tokens=1500, system=SYSTEM,
            output_config={"effort": "low", "format": {"type": "json_schema", "schema": SCHEMA}},
            messages=[{"role": "user", "content": content}],
        )
    except anthropic.APIError as e:
        raise AIError(type(e).__name__) from e
    if resp.stop_reason == "refusal":
        return {"flags": [], "overall": "not_sure", "note": "AI declined to answer"}, {}
    raw = next((b.text for b in resp.content if b.type == "text"), "{}")
    return json.loads(raw), {"in": resp.usage.input_tokens, "out": resp.usage.output_tokens}


_CACHE: OrderedDict[str, dict] = OrderedDict()
_CACHE_MAX = 500


def analyse(text: str, rule_flag_ids: list[str], image_b64: str | None = None, media_type: str = "image/jpeg") -> dict:
    """Ask the AI. Raises errors() on network / API problems; the caller shows 'AI unavailable'."""
    p = provider()
    key = hashlib.sha1(json.dumps([p, text, sorted(rule_flag_ids), image_b64 or ""]).encode()).hexdigest()
    if key in _CACHE:
        _CACHE.move_to_end(key)
        return {**_CACHE[key], "cached": True}

    data, usage = (_gemini if p == "gemini" else _claude)(text, rule_flag_ids, image_b64, media_type)
    kept, dropped = verify_quotes([f for f in data.get("flags", []) if isinstance(f, dict)], text)
    weights = {"low": 0.15, "medium": 0.3, "high": 0.45}
    out = [{"id": f"ai_{i}", "category": f.get("category", "generic"), "weight": weights.get(f.get("severity"), 0.2),
            "en": f.get("reason_en", ""), "hi": f.get("reason_hi", ""), "evidence": f["evidence"], "source": "ai"}
           for i, f in enumerate(kept)]
    overall = data.get("overall") if data.get("overall") in OVERALL else "not_sure"
    result = {"flags": out, "overall": overall, "dropped": dropped, "usage": usage}
    if data.get("note"):
        result["note"] = data["note"]
    else:
        _CACHE[key] = result
        if len(_CACHE) > _CACHE_MAX:
            _CACHE.popitem(last=False)
    return {**result, "cached": False}


def errors() -> tuple:
    return (AIError, httpx.HTTPError, json.JSONDecodeError, KeyError, TypeError, ValueError)


__all__ = ["analyse", "available", "verify_quotes", "model_name", "provider", "errors"]
