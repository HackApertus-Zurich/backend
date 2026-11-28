"""Choose the 'high' cutoff by cross-quarter F2 (no LLM calls, weights unchanged).

    python scripts/choose_cutoff.py outputs/backtest_v4_scores.csv --q2 outputs/triage_2026-04-01_2026-06-30.csv

1. Leave-one-quarter-out: pick the F2-best threshold on Q4/2025, score it on Q1/2026, and the reverse.
   The two held-out F2 values are the honest estimate of what a tuned cutoff achieves on a new quarter.
2. Final threshold: maximise the mean of the per-quarter F2 over 40..80, subject to a recall floor on the
   Q3/2025 holdout (Suva's summarised rulings; default 0.90). Ties go to the lower threshold (F2 favours recall).
3. Report the Q2 list size at that threshold.
Writes outputs/cutoff_choice.json.
"""
from __future__ import annotations

import argparse
import csv
import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "src"))

from eval_harness import fbeta, load_positives, quarter_of  # noqa: E402
from urteilsradar import caseids  # noqa: E402

GRID = range(40, 81)


def f2_at(rows, t):
    pred = [y for s, y in rows if s >= t]
    n_pos = sum(y for _, y in rows)
    tp = sum(pred)
    p = tp / len(pred) if pred else 0.0
    r = tp / n_pos if n_pos else 0.0
    return fbeta(p, r), r, len(pred)


def best(rows):
    return max(GRID, key=lambda t: (round(f2_at(rows, t)[0], 6), -t))


def boot_ci(rows, t, n=1000, seed=20261128):
    rnd = random.Random(seed)
    v = sorted(f2_at([rows[rnd.randrange(len(rows))] for _ in rows], t)[0] for _ in range(n))
    return [round(v[25], 3), round(v[974], 3)]


def main(argv=None) -> int:
    p = argparse.ArgumentParser()
    p.add_argument("csv", type=Path)
    p.add_argument("--score-col", default="score")
    p.add_argument("--q2", type=Path, help="Q2 triage CSV (case_id, score) to count the list size")
    p.add_argument("--recall-floor", type=float, default=0.90)
    p.add_argument("--judgements", type=Path, default=ROOT / "judgements")
    p.add_argument("--out", type=Path, default=ROOT / "outputs" / "cutoff_choice.json")
    a = p.parse_args(argv)

    pos = load_positives(a.judgements)
    by_q: dict[str, list] = {}
    for r in csv.DictReader(a.csv.open(encoding="utf-8")):
        cid, q = caseids.normalize(r["case_id"]), quarter_of(r.get("decision_date") or "")
        if not cid or not q:
            continue
        lab = pos.get(cid, "absent")
        y = int(lab == q) if q != "Q3/2025" else int(cid in pos and lab is None)
        by_q.setdefault(q, []).append((float(r.get(a.score_col) or 0), y))
    q4, q1, q3 = by_q["Q4/2025"], by_q["Q1/2026"], by_q.get("Q3/2025", [])

    t4, t1 = best(q4), best(q1)
    loqo = {
        "fit_Q4_test_Q1": {"threshold": t4, "f2_heldout": round(f2_at(q1, t4)[0], 3), "ci95": boot_ci(q1, t4),
                           "recall_heldout": round(f2_at(q1, t4)[1], 3)},
        "fit_Q1_test_Q4": {"threshold": t1, "f2_heldout": round(f2_at(q4, t1)[0], 3), "ci95": boot_ci(q4, t1),
                           "recall_heldout": round(f2_at(q4, t1)[1], 3)},
    }
    loqo["mean_f2_heldout"] = round((loqo["fit_Q4_test_Q1"]["f2_heldout"] + loqo["fit_Q1_test_Q4"]["f2_heldout"]) / 2, 3)

    grid = []
    for t in GRID:
        f4, r4, n4 = f2_at(q4, t)
        f1, r1, n1 = f2_at(q1, t)
        r3 = f2_at(q3, t)[1] if q3 else None
        grid.append({"threshold": t, "f2_q4": round(f4, 3), "f2_q1": round(f1, 3), "mean_f2": round((f4 + f1) / 2, 3),
                     "recall_q4": round(r4, 3), "recall_q1": round(r1, 3), "recall_q3": None if r3 is None else round(r3, 3),
                     "list_q4": n4, "list_q1": n1})
    ok = [g for g in grid if g["recall_q3"] is None or g["recall_q3"] >= a.recall_floor]
    chosen = max(ok or grid, key=lambda g: (g["mean_f2"], -g["threshold"]))
    floor_binding = bool(ok) and max(grid, key=lambda g: (g["mean_f2"], -g["threshold"]))["threshold"] != chosen["threshold"]

    # if the floor cannot be met in 40..80: the highest threshold (down to 10) that meets it, and what it costs
    floor_info = None
    if q3:
        for t in range(80, 9, -1):
            if f2_at(q3, t)[1] >= a.recall_floor:
                f4, _, n4 = f2_at(q4, t); f1, _, n1 = f2_at(q1, t)
                floor_info = {"threshold": t, "recall_q3": round(f2_at(q3, t)[1], 3), "mean_f2": round((f4 + f1) / 2, 3),
                              "list_q4": n4, "list_q1": n1}
                break
    q2_size = None
    if a.q2 and a.q2.exists():
        q2_size = sum(1 for r in csv.DictReader(a.q2.open(encoding="utf-8")) if float(r.get("score") or 0) >= chosen["threshold"])
    res = {"source": str(a.csv.name), "score_col": a.score_col, "leave_one_quarter_out": loqo,
           "recall_floor_q3": a.recall_floor, "floor_satisfiable": bool(ok), "floor_binding": floor_binding,
           "highest_threshold_meeting_floor": floor_info,
           "chosen": chosen, "q2_list_size": q2_size, "grid": grid,
           "caveat": "Prompt topic list was distilled from all 60 Q4+Q1 picks, so Q4/Q1 numbers stay optimistic; Q3 is the clean check."}
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_text(json.dumps(res, indent=1), encoding="utf-8")
    print(json.dumps({k: v for k, v in res.items() if k != "grid"}, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
