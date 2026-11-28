"""How much would the Q2 list change if it also covered rulings *published* Apr-Jun 2026 but decided earlier?

    python scripts/window_union.py [--cutoff 64] [--suva-q1-closed 2026-05-08]

Reads the store (rulings with publication dates from the court's daily lists, plus triage scores).
Q2 labels do not exist yet, so F2 under the two labelling readings is an *expected* value: it assumes the
high tier keeps the precision and recall it had on the Q1/2026 backtest. Writes outputs/window_union.json.

Readings:
  (A) Suva files a ruling under the quarter of its decision date (what the Q4/Q1 list shows: 11 rulings
      decided in March but published in April are filed under Q1).
  (B) Suva files by publication date (what the challenge slide says).
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from urteilsradar.store import get_store  # noqa: E402
from urteilsradar.triage import effective_tier, thresholds  # noqa: E402

Q2 = ("2026-04-01", "2026-06-30")
Q1 = ("2026-01-01", "2026-03-31")


def fbeta(p, r, b=2.0):
    return 0.0 if p + r == 0 else (1 + b * b) * p * r / (b * b * p + r)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--cutoff", type=float, default=None, help="default: the app's 'high' threshold")
    ap.add_argument("--suva-q1-closed", default="2026-05-08", help="creation date of Suva's last Q1 BGer entry")
    a = ap.parse_args(argv)
    st = get_store()
    cut = a.cutoff if a.cutoff is not None else thresholds(st)["high"]
    pos = {r["case_id"]: r["quarter"] for r in st.all("positives")}
    tri = {t["case_id"]: t for t in st.all("triage")}
    rul = st.all("rulings", cols="case_id, decision_date, publication_date, source")

    def hi(c):
        t = tri.get(c) or {}
        return (t.get("score") or 0) >= cut if a.cutoff is not None else effective_tier(t) == "high"

    def mod(c):
        return effective_tier(tri.get(c) or {}) == "moderate"

    in_pub = [r for r in rul if r["source"] == "opencaselaw" and Q2[0] <= (r["publication_date"] or "") <= Q2[1]]
    dec_q2 = [r for r in rul if Q2[0] <= r["decision_date"] <= Q2[1]]
    extra = [r for r in in_pub if r["decision_date"] < Q2[0]]
    late = [r for r in extra if r["publication_date"] > a.suva_q1_closed]
    gated = [r for r in extra if (tri.get(r["case_id"]) or {}).get("prefilter_pass")]
    ex_hi = [r["case_id"] for r in extra if hi(r["case_id"])]
    ex_mod = [r["case_id"] for r in extra if mod(r["case_id"])]
    on_q1 = sorted(c for c in ex_hi if pos.get(c) == "2026 Q1")
    on_q1_any = sorted(r["case_id"] for r in extra if pos.get(r["case_id"]) == "2026 Q1")
    late_hi = sorted(r["case_id"] for r in late if hi(r["case_id"]) and pos.get(r["case_id"]) != "2026 Q1")

    # Q1 backtest: precision / recall of the high tier (by decision date)
    q1_rul = [r["case_id"] for r in rul if Q1[0] <= r["decision_date"] <= Q1[1]]
    q1_gold = {c for c in q1_rul if pos.get(c) == "2026 Q1"}
    q1_hi = {c for c in q1_rul if hi(c)}
    p_hat = len(q1_hi & q1_gold) / len(q1_hi) if q1_hi else 0
    r_hat = len(q1_hi & q1_gold) / len(q1_gold) if q1_gold else 0

    list_a = [r["case_id"] for r in dec_q2 if hi(r["case_id"])]
    pub_ids = {r["case_id"] for r in in_pub}
    a_in_pub = [c for c in list_a if c in pub_ids]
    n_a, n_e = len(list_a), len(ex_hi)

    # (A) decision-date labels: extras can never be Q2 positives
    tp_a = p_hat * n_a
    gold_A = tp_a / r_hat if r_hat else 0
    f2_A_list_a = fbeta(tp_a / n_a if n_a else 0, r_hat)
    f2_A_list_b = fbeta(tp_a / (n_a + n_e) if n_a + n_e else 0, r_hat)
    # (B) publication-date labels: Q2-decided rulings published after June count as FP; extras can be TP,
    # except those Suva already filed under Q1 (treated as non-positives for Q2).
    tp_b_a = p_hat * len(a_in_pub)
    tp_b_e = p_hat * (n_e - len(on_q1))
    gold_B = (tp_b_a + tp_b_e) / r_hat if r_hat else 0
    f2_B_list_a = fbeta(tp_b_a / n_a if n_a else 0, tp_b_a / gold_B if gold_B else 0)
    f2_B_list_b = fbeta((tp_b_a + tp_b_e) / (n_a + n_e) if n_a + n_e else 0, (tp_b_a + tp_b_e) / gold_B if gold_B else 0)
    # Narrow hedge: decision list + high-tier extras published after Suva closed its Q1 list
    n_h = len(late_hi)
    f2_A_hedge = fbeta(tp_a / (n_a + n_h) if n_a + n_h else 0, r_hat)
    tp_b_h = p_hat * n_h
    f2_B_hedge = fbeta((tp_b_a + tp_b_h) / (n_a + n_h) if n_a + n_h else 0, (tp_b_a + tp_b_h) / gold_B if gold_B else 0)

    res = {
        "cutoff": cut if a.cutoff is not None else f"tier high (>= {cut})",
        "published_apr_jun": len(in_pub),
        "decided_q2": len(dec_q2),
        "decided_q2_and_published_apr_jun": sum(1 for r in dec_q2 if r["case_id"] in pub_ids),
        "extra_published_apr_jun_decided_before": len(extra),
        "extra_pass_gate": len(gated),
        "extra_high": n_e, "extra_moderate": len(ex_mod),
        "extra_high_already_on_suva_q1_list": on_q1, "extra_any_tier_on_suva_q1_list": on_q1_any,
        "extra_published_after_suva_q1_closed": len(late),
        "post_close_slice_high_not_on_q1_list": late_hi,
        "list_sizes": {"a_decision": n_a, "b_union": n_a + n_e, "hedge_decision_plus_post_close": n_a + n_h},
        "assumed_from_q1_backtest": {"precision_high": round(p_hat, 3), "recall_high": round(r_hat, 3)},
        "expected_f2": {
            "labels_by_decision_date": {"a_decision": round(f2_A_list_a, 3), "b_union": round(f2_A_list_b, 3),
                                        "hedge": round(f2_A_hedge, 3)},
            "labels_by_publication_date": {"a_decision": round(f2_B_list_a, 3), "b_union": round(f2_B_list_b, 3),
                                           "hedge": round(f2_B_hedge, 3)},
        },
        "note": "Expected values under the stated precision/recall assumption; Q2 labels do not exist yet. "
                "Suva's Q4/Q1 list supports labels by decision date (11 March-decided, April-published rulings filed under Q1).",
    }
    out = ROOT / "outputs" / "window_union.json"
    out.write_text(json.dumps(res, indent=1, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(res, indent=1, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
