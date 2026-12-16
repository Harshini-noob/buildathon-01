"""analyze(): the fast path. Pure Python, no network, no LLM. Target well under 100 ms."""
from __future__ import annotations

import re
import time
from typing import Callable

from .extract import extract, parse_upi_link
from .handles import check_handle, claimed_brands, _squash
from .intent import firewall, instructions
from .rules import run_text_rules
from .verdict import decide, fuse

CommunityLookup = Callable[[list[str]], dict[str, dict]]


def normalise_id(s: str) -> str:
    s = (s or "").strip().lower()
    digits = re.sub(r"\D", "", s)
    if "@" not in s and len(digits) >= 10:
        return digits[-10:]
    return s


def analyze(text: str = "", qr_payloads: list[str] | None = None, upi: dict | None = None,
            community: CommunityLookup | None = None, model: Callable[[str], dict] | None = None) -> dict:
    t0 = time.perf_counter()
    timings: dict[str, float] = {}

    def lap(name: str, since: float) -> float:
        now = time.perf_counter()
        timings[name] = round((now - since) * 1000, 2)
        return now

    text = (text or "").strip()
    upi = {k: v for k, v in (upi or {}).items() if v not in (None, "")}
    qr_payloads = [q for q in (qr_payloads or []) if q and q.strip()]

    # The UPI form's note is part of what the user was told.
    note = str(upi.get("note", "")).strip()
    combined = text if not note else (text + "\n" + note if text else note)

    ex = extract(combined)
    qr = []
    qr_other = []
    for raw in qr_payloads:
        p = parse_upi_link(raw)
        (qr.append(p) if p else qr_other.append(raw))
    t = lap("parse", t0)

    flags = run_text_rules(ex)
    collect = None
    if upi.get("upi_id"):
        if upi.get("kind", "collect") == "collect":
            collect = {"upi_id": str(upi["upi_id"]).lower(), "amount": _num(upi.get("amount")),
                       "note": note, "name": upi.get("name", "")}
    instr = instructions(ex, qr, collect)
    flags += firewall(ex, instr)

    # Handles: every UPI ID we can see, with the payee name when a QR gives one.
    seen: dict[str, str] = {}
    for s in ex.upi_ids:
        seen.setdefault(s.text, "")
    for i in instr:
        if i.get("pa"):
            seen[i["pa"]] = i.get("pn", "") or seen.get(i["pa"], "")
    if upi.get("upi_id") and not collect:
        seen.setdefault(str(upi["upi_id"]).lower(), upi.get("name", ""))
    handle_flags: dict[str, dict] = {}
    for vpa, pn in seen.items():
        for f in check_handle(vpa, pn):
            f = {**f, "source": "handle", "evidence": _find_ev(combined, vpa, f"UPI ID: {vpa}")}
            if f["id"] not in handle_flags or f["weight"] > handle_flags[f["id"]]["weight"]:
                handle_flags[f["id"]] = f
    # Text claims a brand ("SBI") but the money goes to a payee name that is not that brand.
    brands = claimed_brands(ex.lower)
    if brands and "payee_name_mismatch" not in handle_flags:
        for i in instr:
            pn = i.get("pn") or ""
            if pn and not any(_squash(b.split()[0]) in _squash(pn) for b in brands):
                handle_flags["payee_name_mismatch"] = {
                    "id": "payee_name_mismatch", "category": "impersonation", "weight": 0.4, "source": "handle",
                    "evidence": _find_ev(combined, brands[0], f"Payee: {pn}"),
                    "en": f"The message talks about {brands[0]}, but the money goes to '{pn}'",
                    "hi": f"मैसेज {brands[0]} की बात करता है, पर पैसे '{pn}' को जाएंगे"}
                break
    flags += list(handle_flags.values())
    t = lap("rules", t)

    # Community reports for every UPI ID and phone number we saw.
    ids = sorted({normalise_id(v) for v in list(seen) + [p.text for p in ex.phones]})
    reports = {}
    if community and ids:
        try:
            reports = community(ids)
        except Exception:  # the check must still answer without the database
            reports = {}
    for ident, r in reports.items():
        n = r.get("reporters", 0)
        if n <= 0:
            continue
        strong = n >= 3
        flags.append({"id": "community_" + ("flagged" if strong else "reported"), "category": "community",
                      "weight": 0.6 if strong else 0.2, "source": "community",
                      "evidence": _find_ev(combined, ident, ident),
                      "en": f"{ident} was reported by {n} {'people' if n != 1 else 'person'} (not verified by a bank)",
                      "hi": f"{ident} को {n} लोगों ने रिपोर्ट किया है (बैंक द्वारा पुष्टि नहीं)"})
    t = lap("community", t)

    model_out = None
    if model and combined:
        try:
            model_out = model(combined)
        except Exception:
            model_out = None
    t = lap("model", t)

    model_prob = model_out["prob"] if model_out else None
    score = fuse(flags, model_prob if flags else (model_prob * 0.5 if model_prob else None))
    words = len(re.findall(r"\w+", combined))
    thin = (words < 6 and not instr) or (not combined and not instr)
    if instr and not flags:
        thin = True  # a bare QR or UPI ID with nothing suspicious: we can't vouch for the payee
    v = decide(flags, score, thin)
    lap("verdict", t)
    timings["total"] = round((time.perf_counter() - t0) * 1000, 2)

    flags.sort(key=lambda f: (-(f.get("floor", 0)), -f["weight"]))
    total_w = sum(f["weight"] for f in flags) or 1
    for f in flags:
        f["points"] = round(100 * f["weight"] / total_w * (score / 100)) if score else 0
    return {
        "score": score, **v, "flags": flags,
        "payments": instr, "qr_other": qr_other,
        "model": model_out, "ids_checked": ids, "timings_ms": timings,
        "text": combined,
    }


def _num(x):
    try:
        return float(str(x).replace(",", ""))
    except (TypeError, ValueError):
        return None


def _find_ev(text: str, needle: str, fallback: str) -> list[dict]:
    i = text.lower().find(needle.lower()) if needle else -1
    if i >= 0:
        return [{"text": text[i:i + len(needle)], "start": i, "end": i + len(needle)}]
    return [{"text": fallback, "start": -1, "end": -1}]
