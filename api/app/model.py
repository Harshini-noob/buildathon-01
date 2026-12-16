"""Similarity model: character n-gram TF-IDF + logistic regression, trained by scripts/train.py.

Character n-grams cope with Hinglish, spelling mistakes and mixed scripts without a
tokenizer. The file is small (a few MB) and predicts in well under 20 ms on one CPU core.
"""
from __future__ import annotations

import os
import threading

MODEL_PATH = os.path.join(os.path.dirname(__file__), "..", "models", "scam_clf.joblib")
_lock = threading.Lock()
_model = None
_loaded = False


class ScamModel:
    def __init__(self, bundle: dict):
        self.pipe = bundle["pipeline"]
        self.version = bundle.get("version", "?")
        self.meta = bundle.get("meta", {})

    def predict(self, text: str) -> dict:
        prob = float(self.pipe.predict_proba([text])[0][1])
        vec = self.pipe.named_steps["tfidf"]
        clf = self.pipe.named_steps["clf"]
        x = vec.transform([text])
        names = vec.get_feature_names_out()
        coefs = clf.coef_[0]
        contrib = sorted(((x[0, j] * coefs[j], names[j]) for j in x.nonzero()[1]), reverse=True)
        top = [n.strip() for c, n in contrib[:5] if c > 0 and n.strip()]
        return {"prob": round(prob, 3), "top_features": top, "version": self.version}


def get_model() -> ScamModel | None:
    global _model, _loaded
    if _loaded:
        return _model
    with _lock:
        if not _loaded:
            try:
                import joblib
                if os.path.exists(MODEL_PATH):
                    _model = ScamModel(joblib.load(MODEL_PATH))
            except Exception:
                _model = None
            _loaded = True
    return _model
