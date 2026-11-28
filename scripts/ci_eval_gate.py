"""CI evaluation gate: fail when a change lowers held-out quality beyond the noise.

    python scripts/ci_eval_gate.py --scores outputs/backtest_v4_scores.csv --q3 outputs/q3_holdout_scores.csv \
        --baseline outputs/eval_gate_baseline.json [--write-baseline]

Uses only committed score CSVs (the LLM cache produces them; no model calls in CI). Two metrics:
- Q3/2025 held-out recall at the app's high cutoff
- leave-one-quarter-out F2 (mean of fit-Q4-test-Q1 and fit-Q1-test-Q4)
A metric fails when it falls below the baseline's lower 95% bootstrap bound.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "src"))

import csv  # noqa: E402

from choose_cutoff import best, boot_ci, f2_at  # noqa: E402
from eval_harness import bootstrap, load_positives, quarter_of  # noqa: E402


def metrics(scores: Path, q3: Path, cutoff: float) -> dict:
    pos = load_positives(ROOT / "judgements")
    by = {}
    for path in (scores, q3):
        for r in csv.DictReader(path.open(encoding="utf-8")):
            q = quarter_of(r.get("decision_date") or "")
            if q in ("Q3/2025", "Q4/2025", "Q1/2026"):
                y = int(pos.get(r["case_id"], "x") is None) if q == "Q3/2025" else int(pos.get(r["case_id"]) == q)
                by.setdefault(q, {})[r["case_id"]] = (float(r.get("score") or 0), y)
    q3r, q4, q1 = (list(by[q].values()) for q in ("Q3/2025", "Q4/2025", "Q1/2026"))
    rec = f2_at(q3r, cutoff)[1]
    t4, t1 = best(q4), best(q1)
    loqo = (f2_at(q1, t4)[0] + f2_at(q4, t1)[0]) / 2
    ci_loqo = [(a + b) / 2 for a, b in zip(boot_ci(q1, t4), boot_ci(q4, t1))]
    return {"q3_recall": round(rec, 3), "q3_recall_ci": bootstrap(q3r, cutoff, 1000).get("recall"),
            "loqo_f2": round(loqo, 3), "loqo_f2_ci": [round(x, 3) for x in ci_loqo], "cutoff": cutoff}


def main(argv=None) -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--scores", type=Path, required=True)
    p.add_argument("--q3", type=Path, required=True)
    p.add_argument("--baseline", type=Path, default=ROOT / "outputs" / "eval_gate_baseline.json")
    p.add_argument("--cutoff", type=float, default=None)
    p.add_argument("--write-baseline", action="store_true")
    a = p.parse_args(argv)
    from urteilsradar.triage import DEFAULT_THRESHOLDS

    m = metrics(a.scores, a.q3, a.cutoff if a.cutoff is not None else DEFAULT_THRESHOLDS["high"])
    print(json.dumps(m))
    if a.write_baseline:
        a.baseline.write_text(json.dumps(m, indent=1), encoding="utf-8")
        return 0
    base = json.loads(a.baseline.read_text(encoding="utf-8"))
    fails = []
    if m["q3_recall"] < base["q3_recall_ci"][0]:
        fails.append(f"Q3 recall {m['q3_recall']} below baseline CI {base['q3_recall_ci']}")
    if m["loqo_f2"] < base["loqo_f2_ci"][0]:
        fails.append(f"LOQO F2 {m['loqo_f2']} below baseline CI {base['loqo_f2_ci']}")
    for f in fails:
        print("::error::" + f)
    return 1 if fails else 0


if __name__ == "__main__":
    raise SystemExit(main())
