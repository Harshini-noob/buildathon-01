"""Text rules. Each rule returns the exact spans it matched, so every flag carries evidence.

Weights are 0..1 and are combined with noisy-OR in fuse.py. `floor` is a minimum final
score when the rule fires (used only for signals that are close to proof of a scam).
"""
from __future__ import annotations

import re
from dataclasses import dataclass

from .extract import Extracted, url_host


@dataclass(frozen=True)
class Rule:
    id: str
    category: str
    weight: float
    en: str
    hi: str
    patterns: tuple[str, ...]
    floor: int = 0


def _p(*xs: str) -> tuple[str, ...]:
    return xs


RULES: list[Rule] = [
    Rule("urgency", "urgency", 0.25,
         "Rushes you to act now", "आपको तुरंत कुछ करने के लिए जल्दी मचाता है",
         _p(r"\b(urgent(ly)?|immediately|right now|turant|jaldi|abhi turant|aaj hi|aaj raat|tonight|"
            r"within\s+\d+\s*(hours?|hrs?|minutes?|mins?)|in\s+\d+\s*(hours?|hrs?|minutes?|mins?)|"
            r"last\s+(chance|warning|reminder|date)|final\s+(notice|warning)|expir(e|es|ed|ing)\s+today)\b",
            r"(तुरंत|तुरन्त|अभी|आज रात|आज ही|जल्दी|अंतिम चेतावनी)")),
    Rule("threat_cut", "utility", 0.35,
         "Threatens to cut your electricity or service", "बिजली या सेवा काटने की धमकी देता है",
         _p(r"\b(electricity|bijli|power|light|gas|lpg|cylinder|water|dth|connection)\b.{0,60}\b(cut|disconnect\w*|band|kat\w*|suspend\w*)\b",
            r"\b(disconnect\w*|cut)\b.{0,40}\b(electricity|bijli|power|connection)\b",
            r"(बिजली).{0,40}(कट|काट|बंद)")),
    Rule("threat_block", "kyc", 0.3,
         "Threatens to block your account or card", "आपका खाता या कार्ड बंद करने की धमकी देता है",
         _p(r"\b(account|a/c|acct|card|sim|upi|wallet|khata)\b.{0,40}\b(block\w*|suspend\w*|freez\w*|frozen|deactivat\w*|band|close\w*)\b",
            r"(खाता|अकाउंट).{0,30}(बंद|ब्लॉक)")),
    Rule("kyc", "kyc", 0.35,
         "Asks you to update KYC / PAN / Aadhaar", "KYC / PAN / आधार अपडेट करने को कहता है",
         _p(r"\b(kyc|e-?kyc|pan\s*card|pan|aadhaa?r)\b.{0,40}\b(update\w*|expir\w*|verif\w*|pending|suspend\w*|link\w*|incomplete)\b",
            r"\b(update|verify|complete)\b.{0,20}\b(kyc|pan|aadhaa?r)\b",
            r"\b(pending|incomplete|expired?)\s+(e-?kyc|kyc|pan|aadhaa?r)\b",
            r"(केवाईसी|KYC).{0,30}(अपडेट|बंद)")),
    Rule("scan_to_receive", "refund_qr", 0.65,
         "Says you will GET money by scanning or entering your PIN. That never happens.",
         "कहता है कि स्कैन करने या PIN डालने से पैसे मिलेंगे। ऐसा कभी नहीं होता।",
         _p(r"\b(scan|enter\s+(your\s+)?(upi\s+)?pin|pin\s+(daal|dal|enter)\w*|approve)\b.{0,50}\b(receive|get|credit\w*|refund|cashback|milega|milenge|paise\s+mil\w*|wapas|return|aa\s+jaye?nge|aayenge|credit\s+ho\w*)\b",
            r"\b(receive|get|claim)\b.{0,15}\b(refund|cashback|money|payment|amount|reward|prize)\b.{0,50}\b(scan|pin|approve)\b",
            r"\bto\s+(receive|get|claim)\b.{0,30}\b(scan|enter\s+pin|approve)\b",
            r"\b(refund|cashback|money|paise|paisa|amount|reward|prize|inaam)\b.{0,25}\b(receive|get|claim|lene|paane|pane|milne)\b.{0,50}\b(scan|pin|approve)\b",
            r"(स्कैन|पिन|PIN).{0,40}(मिलेंगे|मिलेगा|वापस)"), floor=85),
    Rule("secret_ask", "secret", 0.55,
         "Asks for your OTP, PIN, CVV or password", "आपका OTP, PIN, CVV या पासवर्ड माँगता है",
         _p(r"\b(share|send|tell|give|bata\w*|bhej\w*|forward)\b.{0,30}\b(otp|cvv|upi\s*pin|m-?pin|atm\s*pin|pin|password)\b",
            r"\b(otp|cvv|upi\s*pin|m-?pin|password)\b.{0,30}\b(share|send|tell|bata\w*|bhej\w*|de\s*do)\b",
            r"\b(upi\s*pin|m-?pin|atm\s*pin|otp|cvv)\b.{0,15}\b(daal\w*|dal(o|e|iye|na)|enter|type|likh\w*)\b",
            r"(OTP|ओटीपी|पिन).{0,20}(बताएं|बताओ|भेजें|शेयर)"), floor=75),
    Rule("remote_app", "remote", 0.6,
         "Asks you to install a screen-sharing app", "स्क्रीन शेयर करने वाला ऐप डाउनलोड करवाता है",
         _p(r"\b(anydesk|any\s*desk|teamviewer|quick\s*support|rustdesk|airdroid|screen\s*shar\w*)\b"), floor=80),
    Rule("lottery", "lottery", 0.3,
         "Claims you won a prize or lottery", "कहता है कि आपने इनाम या लॉटरी जीती है",
         _p(r"\b(you\s+(have\s+)?won(?![’'])|winner|lottery|jackpot|lucky\s+(draw|day|winner|customer)|kbc|prize\s+money|inaam|congratulations.{0,30}(won(?![’'])|selected))\b",
            r"\b(chosen|selected|picked)\b.{0,25}\bto\s+(receive|win|get)\b",
            r"\b(won(?![’'])|awarded|win)\b.{0,40}(\b(prize|award|reward|cash\s+prize|holiday|voucher|bonus)|(?<![a-z])(lakhs?|crores?))\b",
            r"\b(prize|award|reward|holiday)\b.{0,40}\b(await\w*|waiting\s+for\s+you)\b",
            r"\bclaim\s+(number|code)\b",
            r"(लॉटरी|इनाम|जीत\s*गए|विजेता)")),
    Rule("mistake_transfer", "mistaken", 0.6,
         "Says money was sent to you by mistake and asks you to return it",
         "कहता है कि गलती से पैसे भेजे गए और वापस माँगता है",
         _p(r"\b(sent|transferred|bheje?|bhej\s*diye?|transfer\s+ho\s+gaya)\b.{0,40}\b(by\s+mistake|mistakenly|wrongly|galti\s+se|accidentally)\b",
            r"\b(galti\s+se|by\s+mistake|mistakenly)\b.{0,80}\b(return|wapas|refund|send\s+back|lauta\w*)\b",
            r"\b(galti\s+se)\b.{0,60}\b(bhej\w*|transfer\w*|sent|aa\s+gaye)\b",
            r"(गलती से).{0,40}(वापस|लौटा)")),
    Rule("collect_words", "collect", 0.3,
         "Mentions a payment request you must approve", "पेमेंट रिक्वेस्ट अप्रूव करने को कहता है",
         _p(r"\b(collect\s+request|payment\s+request|request\s+money|approve\s+(the\s+)?(request|payment)|accept\s+(the\s+)?request)\b")),
    Rule("call_number", "generic", 0.25,
         "Asks you to call or WhatsApp a personal mobile number", "किसी निजी मोबाइल नंबर पर कॉल या WhatsApp करने को कहता है",
         _p(r"\b(call\w*|contact|whatsapp|sampark|dial)\b.{0,25}(?<!\d)(\+?91[\s-]?)?[6-9]\d{9}(?!\d)")),
    Rule("job_task", "job", 0.45,
         "Offers easy money for tasks or part-time work", "छोटे-मोटे काम के बदले आसान कमाई का लालच",
         _p(r"\b(work\s+from\s+home\b.{0,60}\b(earn|income|salary|daily|join|whatsapp|telegram)|part[\s-]?time\s+job\b.{0,60}\b(earn|income|salary|daily|per\s+day|join|apply|whatsapp|telegram|rs\.?|₹)|daily\s+(income|earning)|earn\s+(rs\.?|₹)?\s?\d[\d,]*\s*(daily|per\s+day|/day)|like\s+(youtube\s+)?videos?|simple\s+tasks?|task\s+based)\b")),
    Rule("investment", "investment", 0.45,
         "Promises to double money or guaranteed returns", "पैसे दुगने या पक्के मुनाफे का वादा करता है",
         _p(r"\b(double\s+(your\s+)?money|guaranteed\s+(returns?|profit)|\d{2,3}\s*%\s*(daily|weekly|monthly)\s+(returns?|profit)|paisa\s+double|crypto\s+(investment|trading)\s+profit)\b")),
    Rule("secrecy", "generic", 0.3,
         "Tells you to keep it secret", "बात किसी को न बताने को कहता है",
         _p(r"\b(do\s*n[o']?t\s+tell\s+anyone|keep\s+(it|this)\s+(secret|confidential)|kisi\s+ko\s+(mat|na)\s+bata\w*)\b",
            r"(किसी को (मत|न) बताएं)")),
    Rule("account_verify", "kyc", 0.35,
         "Says there is a problem with your account and asks you to verify or log in",
         "खाते में दिक्कत बताकर वेरिफाई या लॉग-इन करने को कहता है",
         _p(r"\b(unusual|suspicious|unauthori[sz]ed)\s+(activit\w*|login|log-?in|sign[\s-]?in|transactions?)\b",
            r"\b(verify|confirm|re-?activate|unlock|restore|validate)\b.{0,30}\b(your\s+)?(account|login|details|information|card|credentials)\b")),
    Rule("reward_link", "phishing_link", 0.4,
         "Promises cashback, a refund or a reward if you click a link",
         "लिंक पर क्लिक करने से कैशबैक, रिफ़ंड या इनाम मिलने का लालच देता है",
         _p(r"\b(cashback|refund|reward|prize|bonus|gift)\b.{0,60}\b(click|tap|open|visit)\b",
            r"\b(click|tap|open|visit)\b.{0,40}\b(to\s+)?(get|claim|receive)\b.{0,20}\b(cashback|refund|reward|prize|bonus|gift)\b")),
    Rule("fake_authority", "impersonation", 0.25,
         "Pretends to be a bank, police or government officer", "बैंक, पुलिस या सरकारी अफसर बनकर बात करता है",
         _p(r"\b(bank\s+(manager|officer|executive)|kyc\s+(executive|officer|department)|cyber\s+(cell|police)|cbi|customs\s+officer|rbi\s+officer|electricity\s+(officer|department))\b")),
]

_COMPILED = [(r, [re.compile(p, re.I) for p in r.patterns]) for r in RULES]

SHORTENERS = {"bit.ly", "tinyurl.com", "cutt.ly", "is.gd", "t.ly", "rb.gy", "shorturl.at", "goo.gl",
              "ow.ly", "tiny.cc", "rebrand.ly", "s.id", "v.gd", "shorte.st", "t.co", "bit.do", "smsg.io",
              "buff.ly", "bl.ink", "short.io", "tinyurl.in", "urlz.fr"}
RISKY_TLDS = (".xyz", ".top", ".click", ".info", ".online", ".site", ".live", ".buzz", ".icu",
              ".link", ".rest", ".cfd", ".sbs", ".monster", ".apk", ".tk", ".ml", ".ga", ".cf", ".gq")
OFFICIAL_DOMAINS = {
    "sbi": ("sbi.co.in", "onlinesbi.sbi", "sbi.bank.in"), "hdfc": ("hdfcbank.com", "hdfc.bank.in"),
    "icici": ("icicibank.com", "icici.bank.in"), "axis": ("axisbank.com",), "paytm": ("paytm.com",),
    "phonepe": ("phonepe.com",), "npci": ("npci.org.in",), "rbi": ("rbi.org.in",),
    "kotak": ("kotak.com",), "mahadiscom": ("mahadiscom.in",), "bescom": ("bescom.co.in",),
    "tatapower": ("tatapower.com",), "adani": ("adanielectricity.com",), "incometax": ("incometax.gov.in",),
}


def _span(m: re.Match, text: str) -> dict:
    return {"text": text[m.start():m.end()], "start": m.start(), "end": m.end()}


NEGATION = re.compile(r"(never|do\s*n[o']?t|don't|dont|not\s+to|mat|na\s+karein|kabhi\s+na|कभी|न\s|मत)\W*(\w+\W+){0,3}$", re.I)
NEGATABLE = {"secret_ask", "remote_app", "scan_to_receive"}


def _negated(text: str, m: re.Match) -> bool:
    # Look just before the match and just before its last captured word
    # ("Never share OTP", "OTP ... never share it").
    cuts = {m.start()}
    if m.lastindex:
        cuts.add(m.start(m.lastindex))
    return any(NEGATION.search(text[max(0, c - 30):c]) for c in cuts)


def run_text_rules(ex: Extracted) -> list[dict]:
    flags: list[dict] = []
    for rule, pats in _COMPILED:
        ev = []
        for pat in pats:
            for m in pat.finditer(ex.text):
                # "Never share your OTP" is advice, not a request.
                if rule.id in NEGATABLE and _negated(ex.text, m):
                    continue
                ev.append(_span(m, ex.text))
                if len(ev) >= 3:
                    break
        if ev:
            f = {"id": rule.id, "category": rule.category, "weight": rule.weight,
                 "en": rule.en, "hi": rule.hi, "evidence": ev, "source": "rule"}
            if rule.floor:
                f["floor"] = rule.floor
            flags.append(f)
    flags.extend(_link_flags(ex))
    _threat_plus_call(flags)
    _combos(flags, ex)
    return flags


CLAIM_ACTION = re.compile(r"\b(call|dial|claim|click|tap|reply|send|txt|text|sms|visit|log\s?on|login|log\s+in|pay|deposit|fee|charges?|gst|tax|jama|bhej\w*|lene\s+ke\s+liye)\b", re.I)


def _combos(flags: list[dict], ex: Extracted) -> None:
    """Strong, explainable combinations. Each needs two independent signals, so one weak word never makes red."""
    ids = {f["id"]: f for f in flags}
    if "lottery" in ids and CLAIM_ACTION.search(ex.text):
        m = CLAIM_ACTION.search(ex.text)
        flags.append({"id": "prize_plus_claim", "category": "lottery", "weight": 0.3, "floor": 70,
                      "en": "Says you won something, then asks you to call, click or send details to claim it",
                      "hi": "इनाम जीतने की बात कहकर कॉल, क्लिक या जानकारी भेजने को कहता है",
                      "evidence": [_span(m, ex.text)], "source": "rule"})
    for rid, en, hi in (("account_verify", "Asks you to verify your account through a link. Banks don't do this by SMS.",
                         "लिंक से खाता वेरिफाई करने को कहता है। बैंक SMS से ऐसा नहीं करते।"),
                        ("reward_link", "Asks you to click a link to get money. Real refunds and cashback don't need a link.",
                         "पैसे पाने के लिए लिंक खोलने को कहता है। असली रिफ़ंड या कैशबैक के लिए लिंक नहीं चाहिए।")):
        if rid in ids and ex.urls:
            u = ex.urls[0]
            flags.append({"id": rid + "_link", "category": ids[rid]["category"], "weight": 0.3, "floor": 70, "en": en, "hi": hi,
                          "evidence": [{"text": u.text, "start": u.start, "end": u.end}], "source": "rule"})


THREATS = ("threat_cut", "threat_block", "kyc")


def _threat_plus_call(flags: list[dict]) -> None:
    """A threat (cut, block, KYC) plus "call this mobile number" is the classic script:
    real banks and utilities never send you to a personal mobile number."""
    ids = {f["id"]: f for f in flags}
    threat = next((ids[t] for t in THREATS if t in ids), None)
    if threat and "call_number" in ids:
        flags.append({"id": "threat_plus_call", "category": threat["category"], "weight": 0.45, "floor": 70,
                      "en": "Threatens you, then asks you to call a personal mobile number",
                      "hi": "डराता है और फिर किसी निजी मोबाइल नंबर पर कॉल करने को कहता है",
                      "evidence": ids["call_number"]["evidence"], "source": "rule"})


def _link_flags(ex: Extracted) -> list[dict]:
    out = []
    for u in ex.urls:
        host = url_host(u.text)
        if not host:
            continue
        ev = [{"text": u.text, "start": u.start, "end": u.end}]
        if host in SHORTENERS or any(host.endswith("." + s) for s in SHORTENERS):
            out.append({"id": "link_shortener", "category": "phishing_link", "weight": 0.35, "evidence": ev,
                        "en": "Hides the real website behind a short link", "hi": "असली वेबसाइट को छोटे लिंक के पीछे छुपाता है",
                        "source": "rule"})
        if re.fullmatch(r"\d{1,3}(\.\d{1,3}){3}", host) or host.startswith("xn--") or ".xn--" in host:
            out.append({"id": "link_raw", "category": "phishing_link", "weight": 0.45, "evidence": ev,
                        "en": "Link uses a raw IP address or disguised letters", "hi": "लिंक में IP नंबर या छुपे हुए अक्षर हैं",
                        "source": "rule"})
        if host.endswith(RISKY_TLDS) or u.text.lower().endswith(".apk"):
            out.append({"id": "link_risky_tld", "category": "phishing_link", "weight": 0.35, "evidence": ev,
                        "en": f"Link goes to a risky website ending ({host.rsplit('.', 1)[-1]})",
                        "hi": f"लिंक एक जोखिम भरी वेबसाइट ({host.rsplit('.', 1)[-1]}) पर ले जाता है", "source": "rule"})
        for brand, domains in OFFICIAL_DOMAINS.items():
            if brand in host.replace("-", "").replace(".", "") and not any(host == d or host.endswith("." + d) for d in domains):
                out.append({"id": "link_fake_brand", "category": "phishing_link", "weight": 0.55, "floor": 70,
                            "evidence": ev, "source": "rule",
                            "en": f"Link pretends to be {brand.upper()} but is not its official website",
                            "hi": f"लिंक {brand.upper()} होने का दिखावा करता है, पर यह उसकी असली वेबसाइट नहीं है"})
                break
    # de-duplicate by id, merging evidence
    merged: dict[str, dict] = {}
    for f in out:
        if f["id"] in merged:
            merged[f["id"]]["evidence"].extend(f["evidence"])
        else:
            merged[f["id"]] = f
    return list(merged.values())
