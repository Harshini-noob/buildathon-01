"""UPI handle (VPA) checks: unknown bank suffixes, brand names in personal handles, look-alikes."""
from __future__ import annotations

import re

# Bank / app suffixes seen on real UPI IDs (after the @). Not exhaustive: an unknown
# suffix is a weak signal, never a verdict on its own.
KNOWN_PSP = {
    "ybl", "ibl", "axl", "okaxis", "okhdfcbank", "okicici", "oksbi", "paytm", "pthdfc", "ptsbi",
    "ptyes", "ptaxis", "apl", "yapl", "rapl", "upi", "sbi", "icici", "hdfcbank", "axisbank",
    "kotak", "kmbl", "idfcbank", "idfcfirst", "pnb", "boi", "barodampay", "unionbank", "uboi",
    "cnrb", "federal", "fbl", "indus", "yesbank", "yesbankltd", "ikwik", "freecharge",
    "jupiteraxis", "slice", "naviaxis", "fam", "ratn", "airtel", "aubank", "dbs", "rbl", "kbl",
    "kvb", "hsbc", "sc", "citi", "citigold", "abfspay", "axisb", "waaxis", "wahdfcbank", "wasbi",
    "waicici", "superyes", "tapicici", "timecosmos", "pingpay", "mbk", "okbizaxis", "ezeepay",
    "jio", "postbank", "ippb", "aubankltd", "equitas", "dlb", "idbi", "iob", "indianbk",
    "centralbank", "mahb", "psb", "ucobank", "sib", "tjsb", "csbpay", "dcb", "bandhan",
    "allbank", "andb", "vijb", "eazypay", "hdfcbankjd", "icicipay", "axisbiz", "zoicici",
    "fbpe", "gpay", "pockets", "imobile", "nsdl", "omni", "abcdicici", "cmsidfc",
}

# Brand words that should not appear in someone's personal UPI ID.
BRANDS = {
    "sbi": "SBI", "hdfc": "HDFC", "icici": "ICICI", "axis": "Axis Bank", "kotak": "Kotak",
    "paytm": "Paytm", "phonepe": "PhonePe", "gpay": "Google Pay", "googlepay": "Google Pay",
    "npci": "NPCI", "rbi": "RBI", "bhim": "BHIM", "amazon": "Amazon", "flipkart": "Flipkart",
    "mseb": "MSEB", "mahadiscom": "Mahadiscom", "bescom": "BESCOM", "tatapower": "Tata Power",
    "adani": "Adani Electricity", "electricity": "electricity board", "bijli": "electricity board",
    "incometax": "Income Tax", "customs": "Customs", "police": "Police", "irctc": "IRCTC",
    "lic": "LIC", "airtel": "Airtel", "jio": "Jio",
}
# Words that make a handle look official without naming a brand.
OFFICIAL_WORDS = ["kyc", "refund", "cashback", "support", "helpdesk", "customercare", "care",
                  "update", "verify", "verification", "reward", "lottery", "prize", "govt",
                  "official", "bank", "billing", "service"]

LOOKALIKE_MAP = [("rn", "m"), ("vv", "w"), ("0", "o"), ("1", "i"), ("3", "e"), ("4", "a"),
                 ("5", "s"), ("7", "t"), ("8", "b"), ("@", "a"), ("|", "l")]


def deconfuse(s: str) -> str:
    s = s.lower()
    for a, b in LOOKALIKE_MAP:
        s = s.replace(a, b)
    return re.sub(r"[^a-z]", "", s)


def _squash(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", s.lower())


def _brand_in(raw: str, plain: str) -> str | None:
    """Long brand keys match anywhere; short ones (sbi, lic) only at the start of a token,
    so 'alice' is not LIC but 'sbikyc' is SBI."""
    tokens = [t for t in re.split(r"[^a-z]+", raw.lower()) if t]
    for key, name in BRANDS.items():
        if len(key) > 3:
            if key in plain:
                return name
        elif any(t.startswith(key) for t in tokens):
            return name
    return None


def check_handle(vpa: str, payee_name: str = "") -> list[dict]:
    """Return findings for one UPI ID. Each finding: id, weight, category, labels, detail."""
    out: list[dict] = []
    vpa = vpa.strip().lower()
    if "@" not in vpa:
        return out
    local, _, psp = vpa.partition("@")
    plain = _squash(local)
    fixed = deconfuse(local)

    if psp not in KNOWN_PSP:
        out.append({"id": "handle_unknown_psp", "weight": 0.25, "category": "impersonation",
                    "en": f"Unusual bank handle '@{psp}'", "hi": f"असामान्य बैंक हैंडल '@{psp}'"})

    brand_hit = _brand_in(local, plain)
    look_hit = None
    if not brand_hit:
        look_hit = _brand_in(fixed, fixed)
    word_hit = next((w for w in OFFICIAL_WORDS if w in plain), None)

    if look_hit:
        out.append({"id": "handle_lookalike", "weight": 0.6, "category": "impersonation", "floor": 70,
                    "en": f"UPI ID '{vpa}' imitates {look_hit} using look-alike letters",
                    "hi": f"UPI ID '{vpa}' मिलते-जुलते अक्षरों से {look_hit} की नकल करती है"})
    elif brand_hit:
        out.append({"id": "handle_brand", "weight": 0.5, "category": "impersonation",
                    "en": f"'{brand_hit}' name inside a personal UPI ID ({vpa})",
                    "hi": f"निजी UPI ID ({vpa}) में '{brand_hit}' का नाम"})
    if word_hit:
        out.append({"id": "handle_official_word", "weight": 0.35, "category": "impersonation",
                    "en": f"UPI ID uses an official-sounding word '{word_hit}'",
                    "hi": f"UPI ID में सरकारी/ऑफिशियल जैसा शब्द '{word_hit}'"})

    if payee_name and (brand_hit or look_hit):
        brand = brand_hit or look_hit
        if _squash(brand.split()[0]) not in _squash(payee_name):
            out.append({"id": "payee_name_mismatch", "weight": 0.35, "category": "impersonation",
                        "en": f"Payee name '{payee_name}' is not {brand}",
                        "hi": f"पाने वाले का नाम '{payee_name}' है, {brand} नहीं"})
    return out


def claimed_brands(lower_text: str) -> list[str]:
    return sorted({name for key, name in BRANDS.items()
                   if re.search(r"(?<![a-z])" + key + r"(?![a-z])", lower_text)})
