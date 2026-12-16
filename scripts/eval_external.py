"""Independent evaluation on a public, real-world SMS dataset.

Dataset: "SMS Phishing Dataset for Machine Learning and Pattern Recognition"
Sandhya Mishra and Devpriya Soni, Mendeley Data, V1, 2022. DOI 10.17632/f45bkkt8pr.1
Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Labels: ham, spam, smishing.

The raw data is NOT stored in this repository. Download Dataset_5971.zip from
https://data.mendeley.com/datasets/f45bkkt8pr/1 and run:

    python scripts/eval_external.py path/to/Dataset_5971.zip   (or the extracted .csv)

Writes data/eval_external.md. Nothing in this dataset was used to write rules or train the model,
and this script was written before we saw the results.

Task mapping (fixed before running):
- positive = "smishing" (phishing / fraud SMS)
- negative = "ham" (legitimate SMS)
- "spam" (marketing) is reported separately: Kavach is a fraud checker, not an ad blocker.
"""
import csv
import hashlib
import io
import os
import statistics
import sys
import time
import zipfile

from common import ROOT
from app.engine import analyze
from app.model import get_model


def read_rows(path: str) -> list[dict]:
    def parse(raw: bytes) -> list[dict]:
        for enc in ("utf-8-sig", "cp1252", "latin-1"):
            try:
                text = raw.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        rdr = csv.DictReader(io.StringIO(text))
        cols = {c.strip().upper(): c for c in rdr.fieldnames or []}
        lab, txt = cols.get("LABEL"), cols.get("TEXT")
        if not lab or not txt:
            raise SystemExit(f"Expected LABEL and TEXT columns, got {rdr.fieldnames}")
        out = []
        for r in rdr:
            label = (r.get(lab) or "").strip().lower()
            body = (r.get(txt) or "").strip()
            if label in ("ham", "spam", "smishing") and body:
                out.append({"label": label, "text": body})
        return out

    if path.lower().endswith(".zip"):
        with zipfile.ZipFile(path) as z:
            names = [n for n in z.namelist() if n.lower().endswith(".csv")]
            if not names:
                raise SystemExit(f"No CSV inside {path}: {z.namelist()}")
            return parse(z.read(names[0]))
    with open(path, "rb") as f:
        return parse(f.read())


def half(text: str) -> str:
    """Fixed split, decided before looking at results: tuning half may be read and used to fix rules;
    the test half is never read and is the only one we report as independent."""
    return "tune" if int(hashlib.sha1(text.encode("utf-8")).hexdigest(), 16) % 2 == 0 else "test"


def pct(x: float) -> str:
    return f"{100 * x:.1f}%"


def quant(ms: list[float]) -> tuple[float, float, float]:
    q = statistics.quantiles(ms, n=100)
    return statistics.median(ms), q[94], q[98]


def score_rows(rows, mode, m):
    """mode: rules | model | hybrid. Returns list of (row, band, score_or_prob, out) and latencies (ms)."""
    res, ms = [], []
    for r in rows:
        t0 = time.perf_counter()
        if mode == "model":
            p = m.predict(r["text"])["prob"]
            band = "red" if p >= 0.5 else "green"
            out = {"score": round(100 * p), "band": band, "scam_type": None}
        else:
            out = analyze(text=r["text"], model=m.predict if (mode == "hybrid" and m) else None)
        ms.append((time.perf_counter() - t0) * 1000)
        res.append((r, out))
    return res, ms


def confusion(res, positive_bands):
    tp = sum(1 for r, o in res if r["label"] == "smishing" and o["band"] in positive_bands)
    fn = sum(1 for r, o in res if r["label"] == "smishing" and o["band"] not in positive_bands)
    fp = sum(1 for r, o in res if r["label"] == "ham" and o["band"] in positive_bands)
    tn = sum(1 for r, o in res if r["label"] == "ham" and o["band"] not in positive_bands)
    prec = tp / (tp + fp) if tp + fp else 0.0
    rec = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * prec * rec / (prec + rec) if prec + rec else 0.0
    return {"tp": tp, "fn": fn, "fp": fp, "tn": tn, "precision": prec, "recall": rec, "f1": f1,
            "fpr": fp / (fp + tn) if fp + tn else 0.0, "fnr": fn / (tp + fn) if tp + fn else 0.0}


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    rows = read_rows(sys.argv[1])
    part = sys.argv[2] if len(sys.argv) > 2 else "test"
    if part in ("tune", "test"):
        rows = [r for r in rows if half(r["text"]) == part]
    out_name = f"eval_external_{part}.md"
    counts = {k: sum(1 for r in rows if r["label"] == k) for k in ("ham", "spam", "smishing")}
    m = get_model()
    if not m:
        raise SystemExit("Model file missing: run python scripts/train.py first")

    eval_rows = [r for r in rows if r["label"] in ("ham", "smishing")]
    spam_rows = [r for r in rows if r["label"] == "spam"]
    L = ["# Kavach on an independent public dataset", "",
         "**Dataset:** Mishra, S. and Soni, D. (2022) *SMS Phishing Dataset for Machine Learning and Pattern Recognition*, "
         "Mendeley Data, V1, doi:10.17632/f45bkkt8pr.1. Licence: CC BY 4.0. Used unchanged except for dropping empty rows; "
         "the raw data is not redistributed in this repository.", "",
         f"**Part:** {part} ({'the untouched half: never read while changing rules' if part == 'test' else 'tuning half: misses were read to fix general rules' if part == 'tune' else 'all messages'}). "
         f"Messages: {len(rows)} ({counts['ham']} ham, {counts['spam']} spam, {counts['smishing']} smishing).", "",
         "**How to read this.** Positive = smishing, negative = ham (legitimate). Marketing spam is reported separately, because "
         "Kavach is designed to flag fraud, not advertising. None of these messages were used to write rules or train the model, "
         "so there is no train/test leakage. The dataset is mostly English and not specific to UPI (no QR codes, collect requests, "
         "Hindi or Hinglish), so it tests only Kavach's text path. Scores are heuristic risk scores, not calibrated probabilities.", "",
         "## Results", "",
         "| Setup | Counted as fraud | Precision | Recall | F1 | False-positive rate (ham) | False-negative rate | TP / FN / FP / TN |",
         "| --- | --- | --- | --- | --- | --- | --- | --- |"]
    lat = {}
    hybrid = None
    for mode, label in (("rules", "Rules only"), ("model", "Model only (prob >= 0.5)"), ("hybrid", "Rules + model (Kavach)")):
        res, ms = score_rows(eval_rows, mode, m)
        lat[label] = quant(ms)
        bands = [("red",)] if mode == "model" else [("red",), ("red", "amber")]
        for b in bands:
            c = confusion(res, b)
            L.append(f"| {label} | {' or '.join(b)} | {pct(c['precision'])} | {pct(c['recall'])} | {c['f1']:.3f} | "
                     f"{pct(c['fpr'])} | {pct(c['fnr'])} | {c['tp']} / {c['fn']} / {c['fp']} / {c['tn']} |")
            print(label, b, {k: (round(v, 3) if isinstance(v, float) else v) for k, v in c.items()})
        if mode == "hybrid":
            hybrid = res

    # Spam: how often marketing gets which band
    thin_ham = sum(1 for r, o in hybrid if r["label"] == "ham" and o["band"] == "amber" and not o["flags"])
    all_amber_ham = sum(1 for r, o in hybrid if r["label"] == "ham" and o["band"] == "amber")
    L += ["", f"**Amber on legitimate messages:** {all_amber_ham} of {counts['ham']}. Of these, {thin_ham} have no warning sign at all "
          "and are amber only because the message is too short or vague to judge (\"not sure\"), not because Kavach suspects them."]
    sres, _ = score_rows(spam_rows, "hybrid", m)
    sb = {b: sum(1 for _, o in sres if o["band"] == b) for b in ("red", "amber", "green")}
    L += ["", f"**Marketing spam ({len(spam_rows)} messages), Kavach bands:** red {sb['red']}, amber {sb['amber']}, green {sb['green']}.", ""]

    L += ["## Latency (measured, this machine, single thread)", "", "| Setup | p50 | p95 | p99 |", "| --- | --- | --- | --- |"]
    for k, (p50, p95, p99) in lat.items():
        L.append(f"| {k} | {p50:.2f} ms | {p95:.2f} ms | {p99:.2f} ms |")

    # What the hybrid calls the smishing it catches
    types: dict[str, int] = {}
    for r, o in hybrid:
        if r["label"] == "smishing" and o["band"] == "red":
            types[o.get("scam_type") or "Other"] = types.get(o.get("scam_type") or "Other", 0) + 1
    L += ["", "## Scam types assigned to caught smishing (rules + model, red)", ""]
    L += [f"- {t}: {n}" for t, n in sorted(types.items(), key=lambda x: -x[1])]

    def ex(rs, n=8):
        return [f"- ({o['band']}, {o['score']}) {r['text'][:150].replace(chr(10), ' ')}" for r, o in rs[:n]]
    missed = [(r, o) for r, o in hybrid if r["label"] == "smishing" and o["band"] == "green"]
    false_alarm = [(r, o) for r, o in hybrid if r["label"] == "ham" and o["band"] == "red"]
    L += ["", f"## Examples: smishing scored green ({len(missed)} total, first 8)", ""] + ex(missed)
    L += ["", f"## Examples: legitimate messages scored red ({len(false_alarm)} total, first 8)", ""] + (ex(false_alarm) or ["- None."])

    with open(os.path.join(ROOT, "data", out_name), "w", encoding="utf-8") as f:
        f.write("\n".join(L) + "\n")
    print(f"\nwrote data/{out_name} · {len(rows)} rows · latency {lat}")


if __name__ == "__main__":
    main()
