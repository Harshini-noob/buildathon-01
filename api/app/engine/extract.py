"""Pull structured facts out of raw text: UPI IDs, upi:// links, amounts, URLs, phones."""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from urllib.parse import parse_qs, unquote, urlparse

UPI_ID_RE = re.compile(r"\b([a-z0-9][a-z0-9.\-_]{1,63})@([a-z][a-z0-9]{1,24})\b", re.I)
UPI_LINK_RE = re.compile(r"upi://(pay|mandate|collect)\?[^\s<>\"']+", re.I)
URL_RE = re.compile(r"\b((?:https?://|www\.)[^\s<>\"']+|\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?/[^\s<>\"']*|(?:https?://|www\.)[^\s<>\"']+|(?:[a-z0-9-]+\.)+(?:com|in|net|org|xyz|top|click|info|online|site|live|buzz|icu|link|ly|gy|gl|me|co|io|app|apk)(?:/[^\s<>\"']*)?)", re.I)
AMOUNT_RE = re.compile(r"(?:₹|rs\.?|inr|rupees?|rupaye|रुपये|रु\.?)\s?([0-9][0-9,]*(?:\.[0-9]{1,2})?)|([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s?(?:₹|rs\.?|inr|rupees?|rupaye|रुपये|/-)", re.I)
PHONE_RE = re.compile(r"(?<!\d)(?:\+?91[\s-]?)?([6-9]\d{9})(?!\d)")
EMAIL_LIKE = re.compile(r"@(gmail|yahoo|outlook|hotmail|rediffmail)\.com", re.I)

DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")


@dataclass
class UpiPayment:
    """A decoded upi://pay instruction. Paying it always moves money OUT of the payer."""
    raw: str
    kind: str  # pay | collect | mandate
    pa: str = ""  # payee address (VPA)
    pn: str = ""  # payee name
    am: float | None = None
    tn: str = ""  # note
    mc: str = ""  # merchant category code
    cu: str = "INR"

    def to_dict(self) -> dict:
        return {"raw": self.raw, "kind": self.kind, "pa": self.pa, "pn": self.pn,
                "am": self.am, "tn": self.tn, "mc": self.mc, "cu": self.cu}


@dataclass
class Span:
    text: str
    start: int
    end: int


@dataclass
class Extracted:
    text: str
    lower: str
    upi_ids: list[Span] = field(default_factory=list)
    upi_links: list[UpiPayment] = field(default_factory=list)
    urls: list[Span] = field(default_factory=list)
    amounts: list[tuple[float, Span]] = field(default_factory=list)
    phones: list[Span] = field(default_factory=list)


def _to_amount(s: str) -> float | None:
    try:
        return float(s.replace(",", ""))
    except ValueError:
        return None


def parse_upi_link(raw: str) -> UpiPayment | None:
    try:
        u = urlparse(raw.strip())
    except ValueError:
        return None
    if u.scheme.lower() != "upi":
        return None
    q = {k.lower(): unquote(v[0]) for k, v in parse_qs(u.query, keep_blank_values=True).items() if v}
    kind = (u.netloc or u.path.strip("/") or "pay").lower()
    return UpiPayment(raw=raw.strip(), kind=kind, pa=q.get("pa", "").lower(), pn=q.get("pn", ""),
                      am=_to_amount(q["am"]) if q.get("am") else None, tn=q.get("tn", ""),
                      mc=q.get("mc", ""), cu=q.get("cu", "INR") or "INR")


def extract(text: str) -> Extracted:
    text = (text or "").translate(DEVANAGARI_DIGITS)
    low = text.lower()
    ex = Extracted(text=text, lower=low)

    link_spans: list[tuple[int, int]] = []
    for m in UPI_LINK_RE.finditer(text):
        p = parse_upi_link(m.group(0))
        if p:
            ex.upi_links.append(p)
            link_spans.append(m.span())

    for m in UPI_ID_RE.finditer(text):
        if any(a <= m.start() < b for a, b in link_spans):
            continue
        if EMAIL_LIKE.match(text, m.start(2) - 1):
            continue
        ex.upi_ids.append(Span(m.group(0).lower(), m.start(), m.end()))

    for m in URL_RE.finditer(text):
        if any(a <= m.start() < b for a, b in link_spans):
            continue
        if "@" in text[max(0, m.start() - 1):m.start() + 1]:
            continue  # part of a UPI id / email
        ex.urls.append(Span(m.group(0), m.start(), m.end()))

    for m in AMOUNT_RE.finditer(text):
        val = _to_amount(m.group(1) or m.group(2))
        if val is not None and val > 0:
            ex.amounts.append((val, Span(m.group(0), m.start(), m.end())))

    for m in PHONE_RE.finditer(text):
        ex.phones.append(Span(m.group(0), m.start(), m.end()))
    return ex


def url_host(url: str) -> str:
    u = url if "://" in url else "http://" + url
    try:
        return (urlparse(u).hostname or "").lower()
    except ValueError:
        return ""
