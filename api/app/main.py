from __future__ import annotations

import json
import os
import re
import time
from collections import defaultdict, deque
from typing import Annotated

from fastapi import FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from . import llm, ocr
from .engine import analyze
from .model import get_model
from .store import get_store, normalise_identifier

app = FastAPI(title="Kavach API", version="1.0")
origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["*"], allow_headers=["*"])

MAX_IMAGE = 6 * 1024 * 1024
IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}
REVIEW_TOKEN = os.getenv("REVIEW_TOKEN", "")

# Simple per-IP sliding-window limits (in memory; one free instance). Protects the free AI quota and OCR CPU.
_hits: dict[tuple[str, str], deque] = defaultdict(deque)
LIMITS = {"ai": (15, 60), "image": (20, 60), "analyze": (120, 60)}


def _limit(request: Request, bucket: str) -> None:
    n, window = LIMITS[bucket]
    ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "?")).split(",")[0].strip()
    q, now = _hits[(bucket, ip)], time.monotonic()
    while q and now - q[0] > window:
        q.popleft()
    if len(q) >= n:
        raise HTTPException(429, "Too many checks from this device. Please wait a minute.")
    q.append(now)


def _mask_digits(t: str) -> str:
    """Hide account / card / phone digits in stored feedback before showing it on the review screen."""
    return re.sub(r"\d{4,}", lambda m: "X" * (len(m.group()) - 2) + m.group()[-2:], t or "")

Short = Annotated[str, Field(max_length=2000)]


class UpiIn(BaseModel):
    upi_id: str = Field("", max_length=120)
    amount: str | float | None = Field(None)
    note: str = Field("", max_length=300)
    name: str = Field("", max_length=120)
    kind: str = Field("collect", pattern="^(collect|pay)$")  # collect (someone requests money from you) | pay (you are about to pay)


class AnalyzeIn(BaseModel):
    text: str = Field("", max_length=5000)
    qr: list[Short] = Field(default_factory=list, max_length=5)
    upi: UpiIn | None = None
    input_kind: str = Field("text", max_length=20)


def _community(ids: list[str]) -> dict:
    return get_store().lookup(ids)


def _run(text: str, qr: list[str], upi: dict | None, kind: str) -> dict:
    m = get_model()
    res = analyze(text=text, qr_payloads=qr, upi=upi, community=_community, model=m.predict if m else None)
    try:
        # The call guard re-checks the growing transcript every few seconds; it logs once, as "call".
        if kind != "call_live":
            get_store().log_check(res, kind)
    except Exception:
        pass
    return res


@app.get("/health")
def health():
    m = get_model()
    return {"ok": True, "ocr": ocr.available(), "ai": llm.available(), "ai_model": llm.model_name(), "model": bool(m),
            "db": "postgres" if get_store().pg else "sqlite"}


@app.post("/analyze")
def analyze_ep(body: AnalyzeIn, request: Request):
    _limit(request, "analyze")
    t0 = time.perf_counter()
    res = _run(body.text, body.qr, body.upi.model_dump() if body.upi else None, body.input_kind)
    res["timings_ms"]["server"] = round((time.perf_counter() - t0) * 1000, 2)
    return res


@app.post("/analyze/image")
async def analyze_image(request: Request, image: UploadFile = File(...), qr: str = Form("[]", max_length=10000),
                        text: str = Form("", max_length=5000)):
    _limit(request, "image")
    data = await image.read(MAX_IMAGE + 1)
    if len(data) > MAX_IMAGE:
        raise HTTPException(413, "Image too large (max 6 MB)")
    t0 = time.perf_counter()
    try:
        qr_list = [q[:2000] for q in json.loads(qr) if isinstance(q, str)][:5]
    except json.JSONDecodeError:
        qr_list = []
    o = {"text": "", "lines": [], "ms": 0, "low_confidence": True, "error": None}
    if ocr.available():
        try:
            o = {**ocr.read_text(data), "error": None}
        except Exception as e:  # unreadable image: still check the QR, say OCR failed
            o["error"] = f"Could not read text from this image ({type(e).__name__})"
    else:
        o["error"] = "Text reading is not available on this server"
    full = "\n".join(t for t in (text.strip(), o["text"]) if t)
    res = _run(full, qr_list, None, "image")
    res["timings_ms"]["ocr"] = o["ms"]
    res["timings_ms"]["server"] = round((time.perf_counter() - t0) * 1000, 2)
    res["ocr"] = {k: o.get(k) for k in ("text", "lines", "ms", "low_confidence", "error", "avg_conf")}
    return res


class AiIn(BaseModel):
    text: str = Field("", max_length=5000)
    rule_flag_ids: list[Annotated[str, Field(max_length=40)]] = Field(default_factory=list, max_length=40)
    image_b64: str | None = None
    media_type: str = "image/jpeg"


@app.post("/ai")
def ai_ep(body: AiIn, request: Request):
    if body.media_type not in IMAGE_TYPES:
        raise HTTPException(422, "Unsupported image type")
    if not llm.available():
        return {"available": False, "flags": [], "note": "AI check is not set up on this server"}
    if not body.text.strip() and not body.image_b64:
        return {"available": True, "flags": [], "overall": "not_sure", "dropped": 0}
    if body.image_b64 and len(body.image_b64) > MAX_IMAGE * 1.4:
        raise HTTPException(413, "Image too large")
    _limit(request, "ai")
    t0 = time.perf_counter()
    try:
        out = llm.analyse(body.text, body.rule_flag_ids, body.image_b64, body.media_type)
    except llm.errors() as e:
        return {"available": False, "flags": [], "note": f"AI check unavailable right now ({type(e).__name__})"}
    out["available"] = True
    out["ms"] = round((time.perf_counter() - t0) * 1000)
    out["model"] = llm.model_name()
    return out


class ReportIn(BaseModel):
    identifier: str = Field(..., max_length=120)
    scam_type: str = Field("", max_length=60)
    note: str = Field("", max_length=300)
    device: str = Field(..., min_length=8, max_length=80)


@app.post("/report")
def report_ep(body: ReportIn):
    norm = normalise_identifier(body.identifier)
    if not norm:
        raise HTTPException(422, "Enter a UPI ID like name@bank or a 10-digit mobile number")
    ident, kind = norm
    res = get_store().add_report(ident, kind, body.scam_type, body.note, body.device)
    if not res.get("ok"):
        raise HTTPException(429, res.get("error", "Too many reports"))
    return {"identifier": ident, "kind": kind, **res}


@app.get("/lookup")
def lookup_ep(id: str):
    norm = normalise_identifier(id)
    if not norm:
        raise HTTPException(422, "Not a UPI ID or mobile number")
    return {"identifier": norm[0], **get_store().lookup([norm[0]]).get(norm[0], {"reporters": 0})}


@app.get("/stats")
def stats_ep():
    return get_store().stats()


class FeedbackIn(BaseModel):
    text: str = Field("", max_length=2000)
    score: int = 0
    band: str = ""
    flag_ids: list[Annotated[str, Field(max_length=40)]] = Field(default_factory=list, max_length=40)
    verdict: str = Field(..., pattern="^(safe|scam)$")
    comment: str = Field("", max_length=500)


@app.post("/feedback")
def feedback_ep(body: FeedbackIn):
    get_store().add_feedback(body.text, body.score, body.band, body.flag_ids, body.verdict, body.comment)
    return {"ok": True}


@app.get("/feedback")
def feedback_list():
    items = get_store().feedback_list()
    for f in items:
        f["text"] = _mask_digits(f["text"])
        f["comment"] = _mask_digits(f["comment"])
    rule_fp: dict[str, int] = {}
    for f in items:
        if f["verdict"] == "safe":
            for fid in filter(None, (f["flag_ids"] or "").split(",")):
                rule_fp[fid] = rule_fp.get(fid, 0) + 1
    return {"items": items, "rule_false_positives": rule_fp, "rule_hits": get_store().stats()["rule_hits"]}


@app.post("/feedback/{fid}/status")
def feedback_status(fid: int, status: str, x_review_token: str = Header("")):
    if REVIEW_TOKEN and x_review_token != REVIEW_TOKEN:
        raise HTTPException(401, "Review token needed")
    if status not in ("open", "confirmed_fp", "rejected"):
        raise HTTPException(422, "bad status")
    get_store().set_feedback_status(fid, status)
    return {"ok": True}
