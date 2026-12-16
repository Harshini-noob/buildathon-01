"""Transaction intent firewall.

The text tells the user what will happen ("you will receive a refund"). The payment
instruction (a upi://pay QR or a collect request) says what will really happen. Paying a
QR or approving a collect request always moves money OUT of the user's account. When the
text promises money IN and the instruction takes money OUT, that is the core scam pattern.
"""
from __future__ import annotations

import re

from .extract import Extracted, UpiPayment

MONEY_IN = re.compile(
    r"\b(refund\w*|cash\s*back|receive|received|credit(ed)?|get\s+(rs|₹|inr|\d)|claim|reward|prize|won|"
    r"milega|milenge|mil\s+jayega|wapas|return(ed)?\s+(to\s+you|your)|reimburse\w*|bonus|subsidy)\b|"
    r"(मिलेंगे|मिलेगा|वापस|रिफंड|कैशबैक|इनाम)", re.I)
MONEY_OUT = re.compile(r"\b(pay|payment\s+due|bill\s+(amount|due)|fee|charges?|fine|penalty|bhar\w*|jama)\b", re.I)


def detect_claim(ex: Extracted) -> dict | None:
    ins = list(MONEY_IN.finditer(ex.text))
    if ins:
        m = ins[0]
        return {"direction": "in", "evidence": [{"text": m.group(0), "start": m.start(), "end": m.end()}]}
    outs = list(MONEY_OUT.finditer(ex.text))
    if outs:
        m = outs[0]
        return {"direction": "out", "evidence": [{"text": m.group(0), "start": m.start(), "end": m.end()}]}
    return None


def instructions(ex: Extracted, qr: list[UpiPayment], collect: dict | None) -> list[dict]:
    """Every payment instruction we can see, and which way the money really moves."""
    out = []
    for p in list(qr) + list(ex.upi_links):
        out.append({"source": "qr" if p in qr else "link", "kind": p.kind, "direction": "out",
                    "pa": p.pa, "pn": p.pn, "am": p.am, "tn": p.tn})
    if collect:
        out.append({"source": "collect", "kind": "collect", "direction": "out", "pa": collect.get("upi_id", ""),
                    "pn": collect.get("name", ""), "am": collect.get("amount"), "tn": collect.get("note", "")})
    return out


def firewall(ex: Extracted, instr: list[dict], note_text: str = "") -> list[dict]:
    flags: list[dict] = []
    if not instr:
        return flags
    claim = detect_claim(ex)
    # A collect note or QR note can itself carry the claim ("refund", "cashback").
    if not claim:
        for i in instr:
            m = MONEY_IN.search(i.get("tn") or "")
            if m:
                claim = {"direction": "in", "evidence": [{"text": i["tn"], "start": -1, "end": -1, "where": i["source"]}]}
                break
    first = instr[0]
    amt = f"₹{first['am']:,.0f}" if first.get("am") else "money"
    who = first.get("pn") or first.get("pa") or "someone"
    what = {"qr": "this QR", "link": "this payment link", "collect": "approving this request"}[first["source"]]
    what_hi = {"qr": "यह QR", "link": "यह पेमेंट लिंक", "collect": "यह रिक्वेस्ट अप्रूव करना"}[first["source"]]

    if claim and claim["direction"] == "in":
        flags.append({
            "id": "intent_mismatch", "category": "refund_qr" if first["source"] != "collect" else "collect",
            "weight": 0.9, "floor": 92, "source": "firewall", "evidence": claim["evidence"],
            "en": f"The message says you will RECEIVE money, but {what} will TAKE {amt} from you and send it to {who}.",
            "hi": f"मैसेज कहता है कि आपको पैसे मिलेंगे, लेकिन {what_hi} आपके खाते से {amt} काटकर {who} को भेज देगा।",
        })
    if first["source"] == "collect" and not (claim and claim["direction"] == "in"):
        flags.append({
            "id": "collect_request", "category": "collect", "weight": 0.2, "source": "firewall", "evidence": [],
            "en": f"Approving a collect request sends {amt} from your account. It never adds money.",
            "hi": f"कलेक्ट रिक्वेस्ट अप्रूव करने से आपके खाते से {amt} जाते हैं। इससे पैसे कभी नहीं आते।",
        })

    # Amount mismatch between what the text says and what the QR asks.
    text_amts = sorted({round(a) for a, _ in ex.amounts})
    for i in instr:
        if i.get("am") and text_amts and round(i["am"]) not in text_amts:
            span = ex.amounts[0][1]
            flags.append({
                "id": "amount_mismatch", "category": "refund_qr", "weight": 0.35, "source": "firewall",
                "evidence": [{"text": span.text, "start": span.start, "end": span.end}],
                "en": f"The message mentions {span.text}, but the payment asks for ₹{i['am']:,.0f}.",
                "hi": f"मैसेज में {span.text} लिखा है, पर पेमेंट ₹{i['am']:,.0f} की है।",
            })
            break
    return flags
