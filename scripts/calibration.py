"""Calibrate the relevance score into a probability (isotonic / PAV), fitted on one quarter, checked on the other.

    python scripts/calibration.py outputs/backtest_v4_scores.csv

Reports Brier score against two baselines (constant base rate; raw score / 100) and a 10-bin reliability table,
for Q4 -> Q1 and Q1 -> Q4. Writes outputs/calibration.json and outputs/calibration.svg (reliability plot).
PU caveat: 'probability that Suva lists the ruling', not 'probability that it is relevant'.
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from eval_harness import load_positives, quarter_of  # noqa: E402


def pav(xs, ys):
    """Isotonic regression (pool adjacent violators). Returns sorted breakpoints [(x_max, p)]."""
    pts = sorted(zip(xs, ys))
    blocks = []  # [sum_y, n, x_max]
    for x, y in pts:
        blocks.append([y, 1, x])
        while len(blocks) > 1 and blocks[-2][0] / blocks[-2][1] > blocks[-1][0] / blocks[-1][1]:
            s, n, xm = blocks.pop()
            blocks[-1][0] += s; blocks[-1][1] += n; blocks[-1][2] = xm
    return [(b[2], b[0] / b[1]) for b in blocks]


def apply(steps, x):
    for xm, p in steps:
        if x <= xm:
            return p
    return steps[-1][1]


def brier(ps, ys):
    return sum((p - y) ** 2 for p, y in zip(ps, ys)) / len(ys)


def reliability(ps, ys, bins=10):
    out = []
    for b in range(bins):
        lo, hi = b / bins, (b + 1) / bins
        idx = [i for i, p in enumerate(ps) if lo <= p < hi or (b == bins - 1 and p == 1.0)]
        if idx:
            out.append({"bin": f"{lo:.1f}-{hi:.1f}", "n": len(idx), "mean_pred": round(sum(ps[i] for i in idx) / len(idx), 3),
                        "observed": round(sum(ys[i] for i in idx) / len(idx), 3)})
    return out


def svg(folds) -> str:
    W, P = 320, 40
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W + 2 * P} {W + 2 * P}" font-family="sans-serif" font-size="11">',
             f'<rect x="{P}" y="{P}" width="{W}" height="{W}" fill="none" stroke="#999"/>',
             f'<line x1="{P}" y1="{P + W}" x2="{P + W}" y2="{P}" stroke="#bbb" stroke-dasharray="4"/>',
             f'<text x="{P + W / 2}" y="{W + 2 * P - 8}" text-anchor="middle">predicted probability</text>',
             f'<text x="12" y="{P + W / 2}" transform="rotate(-90 12 {P + W / 2})" text-anchor="middle">observed share listed</text>']
    for (name, f), col in zip(folds.items(), ("#2B6F8E", "#C8553D")):
        pts = [(P + r["mean_pred"] * W, P + W - r["observed"] * W, r["n"]) for r in f["reliability_isotonic"]]
        parts.append('<polyline fill="none" stroke="%s" stroke-width="2" points="%s"/>' % (col, " ".join(f"{x:.0f},{y:.0f}" for x, y, _ in pts)))
        parts += [f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{2 + min(6, n ** 0.5 / 4):.1f}" fill="{col}"/>' for x, y, n in pts]
        parts.append(f'<text x="{P + 8}" y="{P + 16 + 14 * list(folds).index(name)}" fill="{col}">{name}</text>')
    return "\n".join(parts + ["</svg>"])


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("csv", type=Path)
    ap.add_argument("--score-col", default="score")
    a = ap.parse_args(argv)
    pos = load_positives(ROOT / "judgements")
    data = {}
    for r in csv.DictReader(a.csv.open(encoding="utf-8")):
        q = quarter_of(r.get("decision_date") or "")
        if q in ("Q4/2025", "Q1/2026"):
            data.setdefault(q, []).append((float(r.get(a.score_col) or 0), int(pos.get(r["case_id"]) == q)))
    folds = {}
    for tr, te in (("Q4/2025", "Q1/2026"), ("Q1/2026", "Q4/2025")):
        steps = pav([s for s, _ in data[tr]], [y for _, y in data[tr]])
        xs = [s for s, _ in data[te]]; ys = [y for _, y in data[te]]
        p_iso = [apply(steps, x) for x in xs]
        base = sum(y for _, y in data[tr]) / len(data[tr])
        folds[f"{tr}->{te}"] = {
            "brier_isotonic": round(brier(p_iso, ys), 5),
            "brier_base_rate": round(brier([base] * len(ys), ys), 5),
            "brier_raw_score": round(brier([x / 100 for x in xs], ys), 5),
            "reliability_isotonic": reliability(p_iso, ys),
            "steps": [(round(x, 1), round(p, 3)) for x, p in steps if p > 0],
        }
    res = {"score_col": a.score_col, "folds": folds,
           "caveat": "Positive-unlabelled labels: these are probabilities that Suva lists a ruling; true relevance is higher."}
    (ROOT / "outputs" / "calibration.json").write_text(json.dumps(res, indent=1), encoding="utf-8")
    (ROOT / "outputs" / "calibration.svg").write_text(svg(folds), encoding="utf-8")
    for k, f in folds.items():
        print(k, {x: f[x] for x in ("brier_isotonic", "brier_base_rate", "brier_raw_score")})
        print("  ", f["reliability_isotonic"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
