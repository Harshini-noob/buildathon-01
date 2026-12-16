"""Score fusion and the bilingual verdict. Fixed templates: instant, and never invented."""
from __future__ import annotations

from math import prod

SCAM_TYPES = {
    "refund_qr": ("Fake refund / QR scam", "नकली रिफंड / QR धोखा",
                  "Do not scan or pay. Scanning a QR never gives you money.",
                  "स्कैन न करें, पैसे न भेजें। QR स्कैन करने से पैसे कभी नहीं मिलते।"),
    "collect": ("Fake collect request", "नकली पैसे माँगने की रिक्वेस्ट",
                "Decline the request. Approving it sends YOUR money.",
                "रिक्वेस्ट रिजेक्ट करें। अप्रूव करने से आपके पैसे जाते हैं।"),
    "utility": ("Fake electricity bill threat", "बिजली कटने का नकली डर",
                "Do not call or pay. Check your bill only in the official electricity board app.",
                "कॉल न करें, पैसे न भेजें। बिल सिर्फ बिजली विभाग की ऑफिशियल ऐप में देखें।"),
    "kyc": ("Fake KYC / bank update", "नकली KYC / बैंक अपडेट",
            "Do not click, call or pay. Banks never ask for KYC by SMS or UPI.",
            "लिंक न खोलें, कॉल न करें, पैसे न भेजें। बैंक SMS या UPI से KYC नहीं माँगते।"),
    "secret": ("OTP / PIN theft", "OTP / PIN चोरी",
               "Never share your OTP or PIN, not even with bank staff.",
               "OTP या PIN किसी को न बताएं, बैंक वाले को भी नहीं।"),
    "remote": ("Screen-sharing app scam", "स्क्रीन शेयर ऐप धोखा",
               "Do not install any app they ask for.", "उनके कहने पर कोई ऐप इंस्टॉल न करें।"),
    "lottery": ("Lottery / prize scam", "लॉटरी / इनाम धोखा",
                "Do not pay any fee. Real prizes never ask you for money.",
                "कोई फीस न भरें। असली इनाम के लिए पैसे नहीं माँगे जाते।"),
    "mistaken": ("'Sent by mistake' scam", "'गलती से पैसे भेजे' धोखा",
                 "Do not send money back. Tell them to contact their bank.",
                 "पैसे वापस न भेजें। उनसे कहें कि अपने बैंक से बात करें।"),
    "impersonation": ("Fake bank / company UPI ID", "नकली बैंक / कंपनी UPI ID",
                      "Do not pay. This UPI ID is pretending to be someone official.",
                      "पैसे न भेजें। यह UPI ID किसी ऑफिशियल संस्था होने का दिखावा कर रही है।"),
    "phishing_link": ("Suspicious link", "संदिग्ध लिंक",
                      "Do not open the link or enter any details.", "लिंक न खोलें, कोई जानकारी न डालें।"),
    "job": ("Job / task scam", "नौकरी / टास्क धोखा",
            "Do not pay any joining or task fee.", "कोई जॉइनिंग या टास्क फीस न भरें।"),
    "investment": ("Investment doubling scam", "पैसे दुगने करने का धोखा",
                   "Do not invest. Guaranteed high returns are always a scam.",
                   "पैसे न लगाएं। पक्का बड़ा मुनाफा हमेशा धोखा होता है।"),
    "community": ("Reported by other users", "दूसरे लोगों ने रिपोर्ट किया",
                  "Do not pay this UPI ID or number.", "इस UPI ID या नंबर पर पैसे न भेजें।"),
    "urgency": ("Pressure tactic", "डराकर जल्दी करवाना",
                "Slow down. Check with your bank's official app before doing anything.",
                "जल्दबाज़ी न करें। कुछ भी करने से पहले बैंक की ऑफिशियल ऐप से जाँचें।"),
    "generic": ("Suspicious message", "संदिग्ध मैसेज",
                "Do not pay or share details until you check with your bank.",
                "बैंक से जाँचे बिना पैसे न भेजें, कोई जानकारी न दें।"),
}

SAFE = ("No warning signs found", "कोई खतरे का संकेत नहीं मिला",
        "This is not a guarantee. Never share OTP or PIN, and pay only people you know.",
        "यह गारंटी नहीं है। OTP या PIN कभी न बताएं, और सिर्फ जान-पहचान वालों को पैसे भेजें।")
UNSURE = ("Not sure", "पक्का नहीं कह सकते",
          "Check in your bank's official app, or call the cyber helpline 1930, before you pay.",
          "पैसे भेजने से पहले बैंक की ऑफिशियल ऐप में जाँचें, या साइबर हेल्पलाइन 1930 पर कॉल करें।")


def fuse(flags: list[dict], model_prob: float | None = None) -> int:
    """Noisy-OR over rule weights, mixed with the model, then hard floors."""
    p_rules = 1 - prod(1 - min(f["weight"], 0.99) for f in flags) if flags else 0.0
    p = p_rules if model_prob is None else 1 - (1 - p_rules) * (1 - 0.6 * model_prob)
    score = round(100 * p)
    for f in flags:
        score = max(score, f.get("floor", 0))
    return max(0, min(100, score))


def decide(flags: list[dict], score: int, thin_input: bool) -> dict:
    if score >= 60:
        band = "red"
    elif score >= 30 or (thin_input and score < 30):
        band = "amber"
    else:
        band = "green"

    by_cat: dict[str, float] = {}
    for f in flags:
        by_cat[f["category"]] = by_cat.get(f["category"], 0) + f["weight"] + (1 if f.get("floor") else 0)
    top = max(by_cat, key=by_cat.get) if by_cat else None

    if band == "green":
        t_en, t_hi, a_en, a_hi = SAFE
        scam_type = None
    elif band == "amber" and (top is None or score < 45):
        t_en, t_hi, a_en, a_hi = UNSURE
        scam_type = SCAM_TYPES[top][0] if top else None
    else:
        t_en, t_hi, a_en, a_hi = SCAM_TYPES.get(top or "generic", SCAM_TYPES["generic"])
        scam_type = t_en

    headline = {"red": ("Likely a scam", "यह धोखा लगता है"),
                "amber": ("Be careful", "सावधान रहें"),
                "green": ("Looks okay", "ठीक लगता है")}[band]
    if band == "amber" and thin_input and not flags:
        headline = ("Not enough to judge", "जाँचने के लिए जानकारी कम है")

    return {"band": band, "scam_type": scam_type, "scam_type_key": top if band != "green" else None,
            "headline": {"en": headline[0], "hi": headline[1]},
            "title": {"en": t_en, "hi": t_hi},
            "action": {"en": a_en, "hi": a_hi}}
