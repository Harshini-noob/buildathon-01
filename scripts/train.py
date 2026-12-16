"""Train the similarity model on the train split. Run: python scripts/train.py"""
import os
import time

import joblib
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline

from common import ROOT, load, split

rows = [r for r in load() if split(r["text"]) == "train"]
X = [r["text"] for r in rows]
y = [r["label"] for r in rows]

pipe = Pipeline([
    ("tfidf", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), lowercase=True, min_df=1, sublinear_tf=True, max_features=40000)),
    ("clf", LogisticRegression(C=4.0, class_weight="balanced", max_iter=2000)),
])
t0 = time.perf_counter()
pipe.fit(X, y)
out = os.path.join(ROOT, "api", "models", "scam_clf.joblib")
os.makedirs(os.path.dirname(out), exist_ok=True)
joblib.dump({"pipeline": pipe, "version": time.strftime("%Y%m%d-%H%M"), "meta": {"n_train": len(X), "pos": sum(y)}}, out, compress=3)
print(f"trained on {len(X)} messages ({sum(y)} scam) in {time.perf_counter() - t0:.2f}s -> {out} ({os.path.getsize(out) // 1024} KB)")
