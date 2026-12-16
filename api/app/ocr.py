"""Screenshot OCR with RapidOCR (ONNX, CPU). Loaded lazily so the API starts fast."""
from __future__ import annotations

import io
import threading
import time

_engine = None
_lock = threading.Lock()


def _get():
    global _engine
    with _lock:
        if _engine is None:
            from rapidocr_onnxruntime import RapidOCR
            _engine = RapidOCR()
    return _engine


def available() -> bool:
    try:
        import rapidocr_onnxruntime  # noqa: F401
        return True
    except Exception:
        return False


def read_text(image_bytes: bytes) -> dict:
    """Returns {text, lines:[{text, conf}], ms, low_confidence}."""
    import numpy as np
    from PIL import Image

    t0 = time.perf_counter()
    img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    # Phone screenshots are tall; cap the long side to keep OCR under a second on a small CPU.
    img.thumbnail((1280, 1280))
    result, _ = _get()(np.array(img))
    lines = []
    for box, txt, conf in result or []:
        y = min(p[1] for p in box)
        x = min(p[0] for p in box)
        lines.append({"text": txt, "conf": round(float(conf), 3), "y": y, "x": x})
    # Reading order: top to bottom, then left to right on the same row.
    lines.sort(key=lambda l: (round(l["y"] / 12), l["x"]))
    text = "\n".join(l["text"] for l in lines)
    confs = [l["conf"] for l in lines]
    avg = sum(confs) / len(confs) if confs else 0.0
    return {"text": text, "lines": [{"text": l["text"], "conf": l["conf"]} for l in lines],
            "ms": round((time.perf_counter() - t0) * 1000, 1), "avg_conf": round(avg, 3),
            "low_confidence": (not lines) or avg < 0.8}
