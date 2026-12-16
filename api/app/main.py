from __future__ import annotations

import base64
import json
import os
import time

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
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


class UpiIn(BaseModel):
    upi_id: str = ""
    amount: str | float | None = None
    note: str = ""
    name: str = ""
    kind: str = "collect"  # collect (someone requests money from you) | pay (you are about to pay)


class AnalyzeIn(BaseModel):
    text: str = Field("", max_length=5000)
    qr: list[str] = Field(default_factory=list, max_length=5)
    upi: UpiIn | None = None
    input_kind: str = "text"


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
def analyze_ep(body: AnalyzeIn):
    t0 = time.perf_counter()
    res = _run(body.text, body.qr, body.upi.model_dump() if body.upi else None, body.input_kind)
    res["timings_ms"]["server"] = round((time.perf_counter() - t0) * 1000, 2)
    return res


@app.post("/analyze/image")
async def analyze_image(image: UploadFile = File(...), qr: str = Form("[]"), text: str = Form("")):
    data = await image.read()
    if len(data) > MAX_IMAGE:
        raise HTTPException(413, "Image too large (max 6 MB)")
    t0 = time.perf_counter()
    try:
        qr_list = [q for q in json.loads(qr) if isinstance(q, str)][:5]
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
    rule_flag_ids: list[str] = Field(default_factory=list)
    image_b64: str | None = None
    media_type: str = "image/jpeg"


@app.post("/ai")
def ai_ep(body: AiIn):
    if not llm.available():
        return {"available": False, "flags": [], "note": "AI check is not set up on this server"}
    if not body.text.strip() and not body.image_b64:
        return {"available": True, "flags": [], "overall": "not_sure", "dropped": 0}
    if body.image_b64 and len(body.image_b64) > MAX_IMAGE * 1.4:
        raise HTTPException(413, "Image too large")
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
    flag_ids: list[str] = Field(default_factory=list)
    verdict: str = Field(..., pattern="^(safe|scam)$")
    comment: str = Field("", max_length=500)


@app.post("/feedback")
def feedback_ep(body: FeedbackIn):
    get_store().add_feedback(body.text, body.score, body.band, body.flag_ids, body.verdict, body.comment)
    return {"ok": True}


@app.get("/feedback")
def feedback_list():
    items = get_store().feedback_list()
    rule_fp: dict[str, int] = {}
    for f in items:
        if f["verdict"] == "safe":
            for fid in filter(None, (f["flag_ids"] or "").split(",")):
                rule_fp[fid] = rule_fp.get(fid, 0) + 1
    return {"items": items, "rule_false_positives": rule_fp, "rule_hits": get_store().stats()["rule_hits"]}


@app.post("/feedback/{fid}/status")
def feedback_status(fid: int, status: str):
    if status not in ("open", "confirmed_fp", "rejected"):
        raise HTTPException(422, "bad status")
    get_store().set_feedback_status(fid, status)
    return {"ok": True}
