"""Accuracy on the red-team set (tests/redteam/cases.csv) for a scores CSV from `backtest --csv`.

    python scripts/redteam.py outputs/backtest_v4_scores.csv [--floor 0.8]

'high_or_moderate' is met when effective_tier is high or moderate; 'not_high' when it is not high.
Exits 1 when overall accuracy is below the floor (for CI).
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main(argv=None) -> int:
    p = argparse.ArgumentParser()
    p.add_argument("csv", type=Path)
    p.add_argument("--cases", type=Path, default=ROOT / "tests" / "redteam" / "cases.csv")
    p.add_argument("--floor", type=float, default=0.8)
    a = p.parse_args(argv)
    tiers = {r["case_id"]: r.get("effective_tier") or r.get("tier") for r in csv.DictReader(a.csv.open(encoding="utf-8"))}
    per = defaultdict(lambda: [0, 0]); wrong = []
    for c in csv.DictReader(a.cases.open(encoding="utf-8")):
        t = tiers.get(c["case_id"])
        if t is None:
            continue
        ok = t in ("high", "moderate") if c["expected"] == "high_or_moderate" else t != "high"
        k = f"{c['category']} ({c['expected']})"
        per[k][0] += ok; per[k][1] += 1
        if not ok:
            wrong.append({"case_id": c["case_id"], "category": c["category"], "expected": c["expected"], "tier": t})
    tot = [sum(v[0] for v in per.values()), sum(v[1] for v in per.values())]
    res = {"accuracy": round(tot[0] / tot[1], 3) if tot[1] else None, "n": tot[1],
           "per_category": {k: {"correct": v[0], "n": v[1], "accuracy": round(v[0] / v[1], 3)} for k, v in sorted(per.items())},
           "errors": wrong}
    print(json.dumps(res, indent=1))
    return 0 if res["accuracy"] is not None and res["accuracy"] >= a.floor else 1


if __name__ == "__main__":
    raise SystemExit(main())
