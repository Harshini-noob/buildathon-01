"""Measure the detector on the labelled set. Run: python scripts/eval.py

"Caught" = red verdict. "Flagged" = red or amber. Reports rules only and rules + model,
on the held-out test split (the model never saw it) and on the whole set.
Writes data/eval_report.md for the README and the PPT.
"""
import os
import statistics
import time

from common import ROOT, load, split
from app.engine import analyze
from app.model import get_model


def run(rows, use_model):
    m = get_model() if use_model else None
    res, ms = [], []
    for r in rows:
        t0 = time.perf_counter()
        out = analyze(text=r["text"], model=m.predict if m else None)
        ms.append((time.perf_counter() - t0) * 1000)
        res.append((r, out))
    return res, ms


def metrics(res):
    tp = sum(1 for r, o in res if r["label"] == 1 and o["band"] == "red")
    fn = sum(1 for r, o in res if r["label"] == 1 and o["band"] != "red")
    fp = sum(1 for r, o in res if r["label"] == 0 and o["band"] == "red")
    tn = sum(1 for r, o in res if r["label"] == 0 and o["band"] != "red")
    flagged_scam = sum(1 for r, o in res if r["label"] == 1 and o["band"] != "green")
    amber_legit = sum(1 for r, o in res if r["label"] == 0 and o["band"] == "amber")
    n_scam, n_legit = tp + fn, fp + tn
    return {
        "n": len(res), "scam": n_scam, "legit": n_legit,
        "precision": tp / (tp + fp) if tp + fp else 0, "recall": tp / n_scam if n_scam else 0,
        "flag_rate": flagged_scam / n_scam if n_scam else 0,
        "fpr": fp / n_legit if n_legit else 0, "amber_legit": amber_legit / n_legit if n_legit else 0,
    }


def pct(x):
    return f"{100 * x:.0f}%"


rows = load()
test = [r for r in rows if split(r["text"]) == "test"]
lines = ["# Kavach evaluation", "",
         f"Labelled set: {len(rows)} messages ({sum(r['label'] for r in rows)} scam, {sum(1 - r['label'] for r in rows)} legitimate). "
         f"Held-out test split: {len(test)} messages.", "",
         "The set was written by the team from publicly reported scam patterns and real-format bank, OTP and merchant SMS. "
         "It is small and not independent of the rule authors, so treat these numbers as a sanity check, not a benchmark.", "",
         "| Setup | Messages | Precision (red) | Recall (red) | Scams flagged red or amber | Legit wrongly red | Legit shown amber | p50 / p95 engine time |",
         "| --- | --- | --- | --- | --- | --- | --- | --- |"]
misses = []
for name, subset, use_model in [("Rules only, all", rows, False), ("Rules + model, test split", test, True), ("Rules only, test split", test, False)]:
    res, ms = run(subset, use_model)
    m = metrics(res)
    q = statistics.quantiles(ms, n=20)
    lines.append(f"| {name} | {m['n']} | {pct(m['precision'])} | {pct(m['recall'])} | {pct(m['flag_rate'])} | {pct(m['fpr'])} | {pct(m['amber_legit'])} | {statistics.median(ms):.1f} / {q[18]:.1f} ms |")
    print(name, {k: round(v, 3) if isinstance(v, float) else v for k, v in m.items()}, f"p95 {q[18]:.1f}ms")
    if name == "Rules + model, test split":
        misses = [(r, o) for r, o in res if (r["label"] == 1) != (o["band"] == "red")]

lines += ["", "## Mistakes on the test split (rules + model)", ""]
for r, o in misses:
    kind = "missed scam" if r["label"] == 1 else "false alarm"
    lines.append(f"- **{kind}** ({o['band']}, {o['score']}): {r['text'][:140]}")
if not misses:
    lines.append("- None on this split.")
with open(os.path.join(ROOT, "data", "eval_report.md"), "w", encoding="utf-8") as f:
    f.write("\n".join(lines) + "\n")
print("\n".join(lines[-len(misses) - 1:]))
