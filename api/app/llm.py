"""AI analyst: a second opinion from Claude Haiku, used only after the instant verdict.

Rules it must live with:
- It never sets the score. It can only add flags.
- Every flag must quote words that are really in the input. Quotes we cannot find in the
  input are dropped, and the count of dropped flags is returned so the UI can say so.
"""
from __future__ import annotations

import json
import os
import re

MODEL = "claude-haiku-5-5"

SYSTEM = """You check messages that Indian users receive (SMS, WhatsApp, UPI payment requests) for scams.
You are a second opinion: fast rules have already run. Find warning signs the rules may have missed.

Rules:
- Only report a warning sign if you can quote the exact words from the message that show it.
  Copy the quote character for character from the message. Never paraphrase or translate the quote.
- If nothing is suspicious, return an empty list. Do not invent problems. "Not sure" is a valid answer.
- Messages may be in English, Hindi (Devanagari) or Hinglish.
- Remember: scanning a UPI QR or approving a collect request always SENDS money. Banks never ask for
  OTP, PIN, KYC or remote-access apps by SMS or WhatsApp.
- Write `reason_en` in simple English and `reason_hi` in simple Hindi (Devanagari) that a first-time
  smartphone user understands. One sentence each.
"""

SCHEMA = {
    "type": "object",
    "properties": {
        "flags": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "quote": {"type": "string"},
                    "category": {"type": "string", "enum": [
                        "refund_qr", "collect", "utility", "kyc", "secret", "remote", "lottery", "mistaken",
                        "impersonation", "phishing_link", "job", "investment", "urgency", "generic"]},
                    "reason_en": {"type": "string"},
                    "reason_hi": {"type": "string"},
                    "severity": {"type": "string", "enum": ["low", "medium", "high"]},
                },
                "required": ["quote", "category", "reason_en", "reason_hi", "severity"],
                "additionalProperties": False,
            },
        },
        "overall": {"type": "string", "enum": ["scam", "suspicious", "looks_safe", "not_sure"]},
    },
    "required": ["flags", "overall"],
    "additionalProperties": False,
}

_client = None


def available() -> bool:
    return bool(os.getenv("ANTHROPIC_API_KEY"))


def _get_client():
    global _client
    if _client is None:
        import anthropic
        _client = anthropic.Anthropic(timeout=8.0, max_retries=0)
    return _client


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", s or "").strip().lower()


def verify_quotes(flags: list[dict], source_text: str) -> tuple[list[dict], int]:
    """Keep only flags whose quote is found in the input. Returns (kept, dropped_count)."""
    src = _norm(source_text)
    kept, dropped = [], 0
    for f in flags:
        q = _norm(f.get("quote", ""))
        if len(q) >= 3 and q in src:
            i = source_text.lower().find(f["quote"].strip().lower())
            f["evidence"] = [{"text": f["quote"].strip(), "start": i, "end": i + len(f["quote"].strip()) if i >= 0 else -1}]
            kept.append(f)
        else:
            dropped += 1
    return kept, dropped


def analyse(text: str, rule_flag_ids: list[str], image_b64: str | None = None, media_type: str = "image/jpeg") -> dict:
    """Call Claude Haiku. Raises on network / API errors; the caller turns those into 'AI unavailable'."""
    import anthropic

    content: list[dict] = []
    if image_b64:
        content.append({"type": "image", "source": {"type": "base64", "media_type": media_type, "data": image_b64}})
    prompt = (f"<message>\n{text}\n</message>\n\n"
              f"Rules already found: {', '.join(rule_flag_ids) or 'nothing'}.\n"
              "Report only extra warning signs, each with an exact quote from the message.")
    if image_b64:
        prompt += " The image is a screenshot of the message; quote text exactly as it appears in <message> when possible."
    content.append({"type": "text", "text": prompt})

    resp = _get_client().messages.create(
        model=MODEL,
        max_tokens=1500,
        system=SYSTEM,
        output_config={"effort": "low", "format": {"type": "json_schema", "schema": SCHEMA}},
        messages=[{"role": "user", "content": content}],
    )
    if resp.stop_reason == "refusal":
        return {"flags": [], "overall": "not_sure", "dropped": 0, "note": "AI declined to answer"}
    raw = next((b.text for b in resp.content if b.type == "text"), "{}")
    data = json.loads(raw)
    kept, dropped = verify_quotes(data.get("flags", []), text)
    weights = {"low": 0.15, "medium": 0.3, "high": 0.45}
    out = [{"id": f"ai_{i}", "category": f["category"], "weight": weights.get(f["severity"], 0.2),
            "en": f["reason_en"], "hi": f["reason_hi"], "evidence": f["evidence"], "source": "ai"}
           for i, f in enumerate(kept)]
    return {"flags": out, "overall": data.get("overall", "not_sure"), "dropped": dropped,
            "usage": {"in": resp.usage.input_tokens, "out": resp.usage.output_tokens}}


__all__ = ["analyse", "available", "verify_quotes", "MODEL", "anthropic_errors"]


def anthropic_errors():
    import anthropic
    return (anthropic.APITimeoutError, anthropic.RateLimitError, anthropic.APIStatusError,
            anthropic.APIConnectionError, json.JSONDecodeError)
