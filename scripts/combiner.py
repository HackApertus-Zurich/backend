"""PU-aware learned combiner over the score components, evaluated leave-one-quarter-out (no LLM calls).

    python scripts/combiner.py outputs/backtest_v4_scores.csv [--features base|rubric_b|all]

Model: L2-regularised logistic regression on standardised features of the gated rulings, with Elkan-Noto
class-prior correction (labelled positives are a sample of all positives: p(y=1|x) = p(s=1|x) / c, with
c = mean p(s=1|x) over held-out labelled positives of the training quarter). Ranking is unaffected by c; the
correction makes the probabilities usable for an expected-F2 cutoff.

Protocol: train on Q4/2025, test on Q1/2026, and the reverse. On each test quarter compare with the fixed-weight
score (0.65 / 0.25 / 0.10): F2 at a cutoff chosen on the training quarter, recall, AP, recall@30, with the
same bootstrap as scripts/eval_harness.py. Coefficients are printed (sign checks = monotonicity sanity).
Writes outputs/combiner_loqo.json. Numpy only (dev dependency, not used at runtime).
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from eval_harness import bootstrap, fbeta, point_metrics, quarter_of  # noqa: E402

FEATURES = {
    "base": ["llm_overall", "topic_fit", "guidance", "rule_score", "similarity"],
    "rubric_b": ["rb_uvg_kern", "rb_uebertragbar", "rb_praejudiz", "rb_praxis", "rb_nur_formell"],
}
FEATURES["all"] = FEATURES["base"] + FEATURES["rubric_b"] + ["is_8c", "ab_disagreement"]


def load(path: Path, cols: list[str]):
    rows = []
    for r in csv.DictReader(path.open(encoding="utf-8")):
        q = quarter_of(r.get("decision_date") or "")
        if q not in ("Q4/2025", "Q1/2026") or str(r.get("passed_prefilter")) not in ("1", "True"):
            continue
        r["is_8c"] = 1.0 if r.get("chamber") == "8C" else 0.0
        try:
            r["ab_disagreement"] = abs(float(r.get("llm_score") or 0) - float(r.get("rb_score") or 0))
        except ValueError:
            r["ab_disagreement"] = 0.0
        x = []
        for c in cols:
            v = r.get(c)
            try:
                x.append(float(v) if v not in (None, "") else np.nan)
            except ValueError:
                x.append(np.nan)
        rows.append((q, x, int(r.get("suva_positive") in ("1", 1)), float(r.get("score") or 0), r["case_id"]))
    return rows


def fit_logreg(X, y, l2=1.0, iters=3000, lr=0.1):
    w = np.zeros(X.shape[1]); b = 0.0
    pos_w = (len(y) - y.sum()) / max(1, y.sum())  # balance classes
    sw = np.where(y == 1, pos_w, 1.0)
    for _ in range(iters):
        p = 1 / (1 + np.exp(-(X @ w + b)))
        g = (p - y) * sw
        w -= lr * (X.T @ g / len(y) + l2 * w / len(y))
        b -= lr * g.mean()
    return w, b


def predict(X, w, b):
    return 1 / (1 + np.exp(-(X @ w + b)))


def best_cut(scores, y):
    best = (-1, None)
    for t in np.unique(scores):
        pred = scores >= t
        tp = (pred & (y == 1)).sum()
        p = tp / pred.sum() if pred.sum() else 0
        r = tp / y.sum() if y.sum() else 0
        f = fbeta(p, r)
        if f > best[0]:
            best = (f, t)
    return best[1]


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("csv", type=Path)
    ap.add_argument("--features", default="base", choices=list(FEATURES))
    ap.add_argument("--l2", type=float, default=1.0)
    a = ap.parse_args(argv)
    cols = FEATURES[a.features]
    data = load(a.csv, cols)
    out = {"features": cols, "l2": a.l2, "folds": {}}
    for train_q, test_q in (("Q4/2025", "Q1/2026"), ("Q1/2026", "Q4/2025")):
        tr = [d for d in data if d[0] == train_q]; te = [d for d in data if d[0] == test_q]
        Xtr = np.array([d[1] for d in tr], float); ytr = np.array([d[2] for d in tr])
        Xte = np.array([d[1] for d in te], float); yte = np.array([d[2] for d in te])
        med = np.nanmedian(Xtr, axis=0); med = np.where(np.isnan(med), 0, med)
        Xtr = np.where(np.isnan(Xtr), med, Xtr); Xte = np.where(np.isnan(Xte), med, Xte)
        mu, sd = Xtr.mean(0), Xtr.std(0) + 1e-9
        Xtr, Xte = (Xtr - mu) / sd, (Xte - mu) / sd
        # Elkan-Noto c from a 5-fold split of the training quarter
        rng = np.random.default_rng(7); folds = rng.integers(0, 5, len(ytr)); cs = []
        for k in range(5):
            w, b = fit_logreg(Xtr[folds != k], ytr[folds != k], a.l2)
            pk = predict(Xtr[folds == k], w, b)
            if (ytr[folds == k] == 1).any():
                cs.append(pk[ytr[folds == k] == 1].mean())
        c = float(np.mean(cs)) if cs else 1.0
        w, b = fit_logreg(Xtr, ytr, a.l2)
        ptr, pte = predict(Xtr, w, b) / c, predict(Xte, w, b) / c
        cut_l = best_cut(ptr, ytr)
        base_tr = np.array([d[3] for d in tr]); base_te = np.array([d[3] for d in te])
        cut_b = best_cut(base_tr, ytr)
        res = {}
        for name, s_te, cut in (("learned", pte, cut_l), ("fixed_weights", base_te, cut_b)):
            rows = list(zip(s_te.tolist(), yte.tolist()))
            m = point_metrics(rows, float(cut))
            m["ci95"] = bootstrap(rows, float(cut), 1000)
            m["cutoff_from_train"] = round(float(cut), 4)
            res[name] = {k: (round(v, 3) if isinstance(v, float) else v) for k, v in m.items()}
        res["coefficients"] = dict(zip(cols, np.round(w, 3).tolist()))
        res["elkan_noto_c"] = round(c, 3)
        res["note"] = "test quarter metrics over gated rulings only; non-gated rulings are capped at 20 and never predicted"
        out["folds"][f"train_{train_q}_test_{test_q}"] = res
        print(f"\n{train_q} -> {test_q}  (c={c:.3f})")
        for name in ("learned", "fixed_weights"):
            m = res[name]
            print(f"  {name:14s} F2 {m['f2']:.3f} {m['ci95'].get('f2')}  recall {m['recall']:.3f}  AP {m['ap']:.3f}  r@30 {m['recall@30']:.3f}  n={m['predicted']}")
        print("  coef", res["coefficients"])
    (ROOT / "outputs" / f"combiner_loqo_{a.features}.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
