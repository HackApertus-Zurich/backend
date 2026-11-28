"""Honest evaluation: in-sample vs cross-quarter vs held-out, confidence intervals, ablation, error analysis.

Why this exists. The relevance prompt, the score weights (0.65 Apertus / 0.25 rules / 0.10 similarity) and the
'high' cutoff (64) were all chosen while looking at Suva's 60 labelled rulings of Q4 2025 + Q1 2026. A recall
measured on those same 60 is therefore optimistic. This module reports three numbers side by side:

1. in-sample      shipped configuration, measured on the 60 it was tuned on (optimistic)
2. cross-quarter  cutoff (and, for the blend, weights) fitted on one quarter, measured on the other
3. held-out Q3    shipped configuration, frozen, measured on Q3 2025, a quarter that no tuning step looked at.
                  Labels: the 23 Q3 2025 rulings that Suva summarised (file names of the example exports).

Every number comes with a 95% interval (Wilson for recall, bootstrap over rulings for F2), because 23-60
positives is a small sample. The ablation compares Apertus only, rules only, rules + similarity and the full
blend under the same protocol. No LLM call is made by `report`; `heldout --llm` scores Q3 with Apertus.

    python -m urteilsradar.honest_eval heldout --parquet <bger_2025-07_2026-06.parquet> [--llm]
    python -m urteilsradar.honest_eval report
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import random
from datetime import date
from pathlib import Path

from .config import settings
from .examples import positive_ids
from .store import Store, get_store, now
from .triage import DEFAULT_THRESHOLDS, DEFAULT_WEIGHTS, combine

Q3 = ("2025-07-01", "2025-09-30")
Q4 = ("2025-10-01", "2025-12-31")
Q1 = ("2026-01-01", "2026-03-31")
Q2 = ("2026-04-01", "2026-06-30")
PUBLISHED_Q2 = Path(__file__).with_name("data") / "bger_published_2026Q2.csv"

CONFIGS = {
    "full blend": DEFAULT_WEIGHTS,
    "Apertus only": {"llm": 1.0, "features": 0.0, "similarity": 0.0},
    "rules only": {"llm": 0.0, "features": 1.0, "similarity": 0.0},
    "rules + similarity": {"llm": 0.0, "features": 0.85, "similarity": 0.15},
}
CUTS = range(20, 96)


# ---------------------------------------------------------------- statistics
def fbeta(p: float, r: float, beta: float = 2.0) -> float:
    return 0.0 if p + r == 0 else (1 + beta**2) * p * r / (beta**2 * p + r)


def wilson(k: int, n: int, z: float = 1.96) -> list[float] | None:
    if n == 0:
        return None
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return [round(max(0.0, c - h), 3), round(min(1.0, c + h), 3)]


def prf(pred: set[str], gold: set[str]) -> dict:
    tp = len(pred & gold)
    p = tp / len(pred) if pred else 0.0
    r = tp / len(gold) if gold else 0.0
    return {"predicted": len(pred), "gold": len(gold), "tp": tp, "precision": round(p, 3), "recall": round(r, 3),
            "f2": round(fbeta(p, r), 3)}


def with_ci(pred: set[str], gold: set[str], universe: list[str], reps: int = 2000, seed: int = 7) -> dict:
    """Metrics plus 95% intervals: Wilson for recall, bootstrap over rulings (stratified by label) for F2."""
    m = prf(pred, gold)
    m["recall_ci"] = wilson(m["tp"], m["gold"])
    rng = random.Random(seed)
    pos = [c for c in universe if c in gold]
    neg = [c for c in universe if c not in gold]
    f2s = []
    for _ in range(reps):
        sp = [rng.choice(pos) for _ in pos]
        sn = [rng.choice(neg) for _ in neg]
        tp = sum(c in pred for c in sp)
        fp = sum(c in pred for c in sn)
        p = tp / (tp + fp) if tp + fp else 0.0
        r = tp / len(sp) if sp else 0.0
        f2s.append(fbeta(p, r))
    f2s.sort()
    m["f2_ci"] = [round(f2s[int(0.025 * reps)], 3), round(f2s[int(0.975 * reps) - 1], 3)]
    return m


def average_precision(ranked: list[str], gold: set[str]) -> float:
    hits, s = 0, 0.0
    for i, c in enumerate(ranked, 1):
        if c in gold:
            hits += 1
            s += hits / i
    return round(s / len(gold), 3) if gold else 0.0


# ---------------------------------------------------------------- data access
def _rows(store: Store, start: str, end: str) -> dict[str, dict]:
    ids = {r["case_id"]: r for r in store.all("rulings", "decision_date >= ? AND decision_date <= ?", (start, end),
                                                cols="case_id, decision_date, publication_date, legal_field, subject, language")}
    out = {}
    for t in store.all("triage"):
        if t["case_id"] in ids:
            out[t["case_id"]] = {**ids[t["case_id"]], **t}
    return out


def score(t: dict, w: dict) -> float:
    f = t.get("features") or {}
    fs, sim, ok = f.get("feature_score") or 0.0, f.get("sim_score") or 0.0, bool(t.get("prefilter_pass"))
    if not w["llm"]:  # model-free ablations: never route through the "no model answer" fallback of combine()
        return min(fs, 20.0) if not ok else w["features"] * fs + w["similarity"] * sim
    return combine(t.get("llm_score"), fs, sim, ok, w)


def predict(rows: dict, w: dict, cut: float) -> set[str]:
    return {c for c, t in rows.items() if score(t, w) >= cut}


def fit_cut(rows: dict, gold: set[str], w: dict) -> int:
    best, bc = -1.0, 64
    for c in CUTS:
        f2 = prf(predict(rows, w, c), gold)["f2"]
        if f2 > best:
            best, bc = f2, c
    return bc


def blend_grid() -> list[dict]:
    g = []
    for wl in (0.4, 0.5, 0.6, 0.65, 0.7, 0.8, 0.9):
        for ws in (0.0, 0.1, 0.2, 0.3):
            wf = round(1 - wl - ws, 2)
            if wf >= 0:
                g.append({"llm": wl, "features": wf, "similarity": ws})
    return g


def fit_blend(rows: dict, gold: set[str]) -> tuple[dict, int]:
    best, bw, bc = -1.0, DEFAULT_WEIGHTS, 64
    for w in blend_grid():
        for c in range(40, 91, 2):
            f2 = prf(predict(rows, w, c), gold)["f2"]
            if f2 > best:
                best, bw, bc = f2, w, c
    return bw, bc


def heldout_gold(store: Store) -> set[str]:
    return set(store.kv_get("heldout_q3_gold", []) or [])


# ---------------------------------------------------------------- held-out Q3 2025
def _title_parts(title: str) -> tuple[str, str]:
    subject = (title or "").strip().rstrip(",").strip()
    return subject.split(" (")[0].strip(), subject


def prepare_heldout(parquet: Path, store: Store | None = None, log=print) -> dict:
    """Load Q3 2025 rulings from the OpenCaseLaw parquet (bger.ch blocks cloud IPs; same texts) and the held-out labels.

    Labels = rulings with a Suva summary export whose decision date is in Q3 2025 and which are not on the
    Q4/Q1 relevance list. Their summaries are removed from the example pool, so neither the prompt, the rules,
    the similarity index nor the cutoff has seen anything from Q3 2025.
    """
    import pandas as pd  # only needed here

    store = store or get_store()
    df = pd.read_parquet(parquet)
    df = df[df["duplicate_of"].isna() & df["has_full_text"].fillna(True)]
    q3 = df[(df["decision_date"] >= Q3[0]) & (df["decision_date"] <= Q3[1])]
    have = {r["case_id"] for r in store.all("rulings", cols="case_id")}
    added = 0
    for r in q3.itertuples():
        if r.docket_number in have:
            continue
        lf, subj = _title_parts(r.title if isinstance(r.title, str) else "")
        store.upsert("rulings", {
            "case_id": r.docket_number, "decision_date": r.decision_date,
            "publication_date": r.publication_date if isinstance(r.publication_date, str) else "",
            "legal_field": lf, "subject": subj, "language": r.language, "url": r.source_url,
            "text": r.full_text, "source": "opencaselaw", "fetched_at": now(),
        })
        added += 1
    dd = dict(zip(df["docket_number"], df["decision_date"]))
    listed = positive_ids(store)
    gold = sorted(heldout_gold(store) | {e["case_id"] for e in store.all("examples")  # kv keeps them on a re-run
                  if e.get("source") == "suva" and e["case_id"] not in listed and Q3[0] <= (dd.get(e["case_id"]) or "") <= Q3[1]})
    with store.tx() as c:
        c.executemany("DELETE FROM examples WHERE case_id = ?", [(g,) for g in gold])
    store.kv_set("heldout_q3_gold", gold)
    log(f"Q3 2025: {len(q3)} rulings ({added} new), {len(gold)} held-out positives; their summaries removed from the example pool")
    return {"rulings": len(q3), "added": added, "gold": gold}


def check_source_shift(parquet: Path, store: Store | None = None, n: int = 600) -> dict:
    """Recompute the rule score from parquet records for Q4/Q1 rulings and compare with the crawled ones.

    Tells whether texts from the parquet (held-out) and from entscheidsuche.ch (tuning set) feed the rules alike.
    """
    import pandas as pd
    from .prefilter import feature_score, features, passes

    store = store or get_store()
    df = pd.read_parquet(parquet)
    df = df[df["duplicate_of"].isna()].set_index("docket_number")
    tri = {t["case_id"]: t for t in store.all("triage")}
    ids = [c for c in tri if c in df.index][:n]
    diffs, gate_same = [], 0
    for c in ids:
        r = df.loc[c]
        lf, subj = _title_parts(r["title"] if isinstance(r["title"], str) else "")
        rec = {"case_id": c, "legal_field": lf, "subject": subj, "text": r["full_text"]}
        f = features(rec, store)
        diffs.append(abs(feature_score(f) - ((tri[c].get("features") or {}).get("feature_score") or 0)))
        gate_same += int(passes(rec, f) == bool(tri[c].get("prefilter_pass")))
    diffs.sort()
    return {"n": len(ids), "rule_score_abs_diff_median": diffs[len(diffs) // 2] if diffs else None,
            "rule_score_abs_diff_p90": diffs[int(0.9 * len(diffs))] if diffs else None,
            "prefilter_agreement": round(gate_same / max(1, len(ids)), 3)}


def score_heldout(store: Store | None = None, use_llm: bool = False, log=print) -> int:
    from . import triage

    store = store or get_store()
    if use_llm:
        # only rulings that pass the gate go to Apertus, exactly as in production
        ids = [t["case_id"] for t in _rows(store, *Q3).values() if t.get("prefilter_pass") and t.get("llm_score") is None]
        return len(triage.run(case_ids=ids, store=store, use_llm=True, log=log))
    done = set(_rows(store, *Q3))  # keep earlier scores (incl. Apertus ones) on a re-run
    todo = [r["case_id"] for r in store.rulings_between(*Q3, cols="case_id") if r["case_id"] not in done]
    return len(triage.run(case_ids=todo, store=store, use_llm=False, log=lambda *_: None)) if todo else 0


# ---------------------------------------------------------------- report
def _miss_row(t: dict, w: dict, gold: set[str]) -> dict:
    f = t.get("features") or {}
    return {"case_id": t["case_id"], "label": "relevant" if t["case_id"] in gold else "not on list",
            "decision_date": t.get("decision_date"), "legal_field": t.get("legal_field"), "subject": (t.get("subject") or "")[:120],
            "score": round(score(t, w), 1), "apertus": None if t.get("llm_score") is None else round(t["llm_score"], 1),
            "rules": f.get("feature_score"), "similarity": f.get("sim_score"), "gate": int(bool(t.get("prefilter_pass"))),
            "suva_party": f.get("suva_party"), "procedural": f.get("procedural"), "reason": (t.get("reason") or "")[:300]}


def published_window(store: Store, w: dict, th: dict) -> dict:
    """Second reading of 'Q2 2026': rulings the court PUBLISHED from 1 Apr to 30 Jun 2026 (court's daily lists)."""
    pub = {}
    with open(PUBLISHED_Q2, encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            pub[r["docket"]] = r["publication_date"]
    tri = {t["case_id"]: t for t in store.all("triage") if t["case_id"] in pub}
    dec = _rows(store, *Q2)
    def tiers(rows):
        ranked = sorted(rows.values(), key=lambda t: -score(t, w))
        high = [t["case_id"] for t in ranked if score(t, w) >= th["high"]]
        mod = [t["case_id"] for t in ranked if th["moderate"] <= score(t, w) < th["high"]]
        return ranked, high, mod
    _, ph, pm = tiers(tri)
    _, dh, dm = tiers(dec)
    return {"published_rulings": len(pub), "published_scored": len(tri), "decided_rulings": len(dec),
            "published_high": ph, "published_moderate": pm, "decided_high": dh, "decided_moderate": dm,
            "high_in_both": len(set(ph) & set(dh)), "high_only_published": sorted(set(ph) - set(dh)),
            "high_only_decided": sorted(set(dh) - set(ph)), "publication_dates": {c: pub[c] for c in ph + pm}}


def report(store: Store | None = None, out_dir: Path | None = None) -> dict:
    store = store or get_store()
    out_dir = out_dir or settings.outputs_dir / "honest_eval"
    out_dir.mkdir(parents=True, exist_ok=True)
    gold_all = positive_ids(store)
    rq4, rq1, rq3 = _rows(store, *Q4), _rows(store, *Q1), _rows(store, *Q3)
    rin = {**rq4, **rq1}
    g4, g1, gin = gold_all & set(rq4), gold_all & set(rq1), gold_all & set(rin)
    g3 = heldout_gold(store) & set(rq3)
    summarised = {e["case_id"] for e in store.all("examples") if e.get("source") == "suva"}
    q3_llm = sum(1 for t in rq3.values() if t.get("llm_score") is not None)
    q3_gate = sum(1 for t in rq3.values() if t.get("prefilter_pass"))

    res: dict = {"date": date.today().isoformat(), "protocol": __doc__.split("\n\n")[1],
                 "windows": {"in_sample": [Q4[0], Q1[1]], "held_out": list(Q3)},
                 "sizes": {"q4_rulings": len(rq4), "q4_gold": len(g4), "q1_rulings": len(rq1), "q1_gold": len(g1),
                           "q3_rulings": len(rq3), "q3_gold": len(g3), "q3_gate_pass": q3_gate, "q3_apertus_scored": q3_llm},
                 "configs": {}}
    for name, w0 in CONFIGS.items():
        needs_llm = w0["llm"] > 0
        shipped = name == "full blend"
        w, cut = (w0, DEFAULT_THRESHOLDS["high"]) if shipped else (w0, fit_cut(rin, gin, w0))
        c = {"weights": w, "cutoff": cut, "cutoff_source": "shipped (tuned on Q4+Q1)" if shipped else "F2-best on Q4+Q1"}
        c["in_sample"] = with_ci(predict(rin, w, cut), gin, list(rin))
        # cross-quarter: refit on one quarter, test on the other, pool the two test halves
        if shipped:
            (w4, c4), (w1, c1) = fit_blend(rq4, g4), fit_blend(rq1, g1)
        else:
            w4, c4, w1, c1 = w0, fit_cut(rq4, g4, w0), w0, fit_cut(rq1, g1, w0)
        p_on_q1, p_on_q4 = predict(rq1, w4, c4), predict(rq4, w1, c1)
        c["cross_quarter"] = {
            "fit_q4_test_q1": {"weights": w4, "cutoff": c4, **prf(p_on_q1, g1)},
            "fit_q1_test_q4": {"weights": w1, "cutoff": c1, **prf(p_on_q4, g4)},
            "pooled": with_ci(p_on_q1 | p_on_q4, gin, list(rin)),
        }
        if shipped:
            # same, but keep the shipped weights and refit only the cutoff (isolates the cutoff's share of the optimism)
            k4, k1 = fit_cut(rq4, g4, w0), fit_cut(rq1, g1, w0)
            c["cross_quarter_fixed_weights"] = {"cutoff_fit_q4": k4, "cutoff_fit_q1": k1,
                                                "pooled": with_ci(predict(rq1, w0, k4) | predict(rq4, w0, k1), gin, list(rin))}
        ranked_in = sorted(rin, key=lambda x: -score(rin[x], w))
        c["threshold_free_in"] = {
            "recall_at_30_per_quarter": round((len(set(sorted(rq4, key=lambda x: -score(rq4[x], w))[:30]) & g4)
                                               + len(set(sorted(rq1, key=lambda x: -score(rq1[x], w))[:30]) & g1)) / len(gin), 3),
            "average_precision": average_precision(ranked_in, gin)}
        sub = gin & summarised  # bias check: are summarised rulings easier to find than the rest of the list?
        tp_sub = len(predict(rin, w, cut) & sub)
        c["in_sample_recall_summarised_only"] = {"gold": len(sub), "tp": tp_sub, "recall": round(tp_sub / len(sub), 3) if sub else None,
                                                 "recall_ci": wilson(tp_sub, len(sub))}
        if rq3 and g3 and (not needs_llm or q3_llm):
            p3 = predict(rq3, w, cut)
            m3 = with_ci(p3, g3, list(rq3))
            m3["note"] = "precision and F2 are lower bounds: only summarised Q3 rulings are labelled"
            ranked3 = sorted(rq3, key=lambda x: -score(rq3[x], w))
            m3["recall_at_30"] = round(len(set(ranked3[:30]) & g3) / len(g3), 3)
            m3["recall_at_60"] = round(len(set(ranked3[:60]) & g3) / len(g3), 3)
            m3["average_precision_lower_bound"] = average_precision(ranked3, g3)
            m3["missed"] = sorted(g3 - p3)
            c["held_out_q3"] = m3
        else:
            c["held_out_q3"] = None if not needs_llm else "pending: Q3 2025 not yet scored by Apertus"
        res["configs"][name] = c

    # cutoff choice (plan item 5): fit the F2-best cutoff on each quarter alone and average the fold optima.
    # Choosing the cutoff that is best on Q4+Q1 together would be in-sample again.
    w = DEFAULT_WEIGHTS
    k4, k1 = fit_cut(rq4, g4, w), fit_cut(rq1, g1, w)
    chosen = round((k4 + k1) / 2)
    res["cutoff_choice"] = {
        "method": "F2-best cutoff fitted on each quarter separately (shipped weights), averaged",
        "fit_q4": k4, "fit_q1": k1, "chosen": chosen, "shipped": DEFAULT_THRESHOLDS["high"],
        "f2_curve_q4": {c: prf(predict(rq4, w, c), g4)["f2"] for c in range(40, 81, 2)},
        "f2_curve_q1": {c: prf(predict(rq1, w, c), g1)["f2"] for c in range(40, 81, 2)},
    }

    # one comparable table per quarter (plan item 3): shipped blend, same definitions everywhere
    def per_q(rows, gold):
        ranked = sorted(rows, key=lambda x: -score(rows[x], w))
        m = prf(predict(rows, w, DEFAULT_THRESHOLDS["high"]), gold)
        m.update({f"recall_at_{k}": round(len(set(ranked[:k]) & gold) / len(gold), 3) if gold else None for k in (30, 60, 100)})
        m["average_precision"] = average_precision(ranked, gold)
        m["gate_recall"] = round(len({c for c in gold if rows[c].get("prefilter_pass")}) / len(gold), 3) if gold else None
        m["high_or_moderate_recall"] = round(len(predict(rows, w, DEFAULT_THRESHOLDS["moderate"]) & gold) / len(gold), 3) if gold else None
        return m
    res["per_quarter"] = {"2025Q4": per_q(rq4, g4), "2026Q1": per_q(rq1, g1)}
    if q3_llm:
        res["per_quarter"]["2025Q3_heldout"] = per_q(rq3, g3)

    # gate (pre-filter) recall: an upper bound on any configuration's recall
    res["gate"] = {"in_sample": prf({c for c, t in rin.items() if t.get("prefilter_pass")}, gin),
                   "held_out_q3": prf({c for c, t in rq3.items() if t.get("prefilter_pass")}, g3) if rq3 else None}

    # error analysis material (shipped blend, in-sample and held-out)
    w, cut = DEFAULT_WEIGHTS, DEFAULT_THRESHOLDS["high"]
    pin = predict(rin, w, cut)
    misses = [_miss_row(rin[c], w, gin) for c in sorted(gin - pin, key=lambda c: -score(rin[c], w))]
    fps = sorted((rin[c] for c in pin - gin), key=lambda t: -score(t, w))[:25]
    fp_rows = [_miss_row(t, w, gin) for t in fps]
    m3 = []
    if q3_llm:
        p3 = predict(rq3, w, cut)
        m3 = [_miss_row(rq3[c], w, g3) for c in sorted(g3 - p3, key=lambda c: -score(rq3[c], w))]
    res["errors"] = {"missed_in_sample": misses, "top_false_positives_in_sample": fp_rows, "missed_held_out_q3": m3}
    with open(out_dir / "errors.tsv", "w", encoding="utf-8", newline="") as fh:
        cols = ["set", "case_id", "label", "decision_date", "legal_field", "subject", "score", "apertus", "rules", "similarity",
                "gate", "suva_party", "procedural", "reason"]
        wtr = csv.DictWriter(fh, cols, delimiter="\t")
        wtr.writeheader()
        for s, rows in (("missed_in_sample", misses), ("false_positive_in_sample", fp_rows), ("missed_held_out_q3", m3)):
            for r in rows:
                wtr.writerow({"set": s, **r})

    # both readings of "Q2 2026"
    th = DEFAULT_THRESHOLDS
    pw = published_window(store, w, th)
    res["q2_windows"] = {k: v for k, v in pw.items() if k not in ("publication_dates",)}
    for label, hi, mo in (("decided", pw["decided_high"], pw["decided_moderate"]), ("published", pw["published_high"], pw["published_moderate"])):
        (out_dir / f"hits_{label}_2026Q2.txt").write_text(", ".join(hi) + "\n", encoding="utf-8")
        (out_dir / f"hits_{label}_2026Q2_with_moderate.txt").write_text(", ".join(hi + mo) + "\n", encoding="utf-8")

    (out_dir / "honest_eval.json").write_text(json.dumps(res, indent=1, ensure_ascii=False), encoding="utf-8")
    store.kv_set("last_honest_eval", {k: res[k] for k in ("date", "sizes")} | {"configs": {
        n: {k: v for k, v in c.items() if k in ("in_sample", "cross_quarter", "held_out_q3", "cutoff")} for n, c in res["configs"].items()}})
    return res


def table(res: dict) -> str:
    """Markdown table: one row per configuration, three evaluation settings."""
    def cell(m, key="recall"):
        if not isinstance(m, dict):
            return "pending"
        ci = m.get(f"{key}_ci")
        return f"{m[key]:.2f}" + (f" [{ci[0]:.2f}-{ci[1]:.2f}]" if ci else "")
    lines = ["| Configuration | In-sample recall | In-sample F2 | Cross-quarter recall | Cross-quarter F2 | Held-out Q3 recall | Q3 recall@30 |",
             "|---|---|---|---|---|---|---|"]
    for n, c in res["configs"].items():
        h = c["held_out_q3"]
        lines.append(f"| {n} | {cell(c['in_sample'])} | {cell(c['in_sample'], 'f2')} | {cell(c['cross_quarter']['pooled'])} | "
                     f"{cell(c['cross_quarter']['pooled'], 'f2')} | {cell(h)} | {h['recall_at_30'] if isinstance(h, dict) else 'pending'} |")
    return "\n".join(lines)


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m urteilsradar.honest_eval")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sp = sub.add_parser("heldout", help="load Q3 2025 + held-out labels and score them")
    sp.add_argument("--parquet", required=True, type=Path)
    sp.add_argument("--llm", action="store_true", help="also score the gated Q3 rulings with Apertus")
    sub.add_parser("report", help="write outputs/honest_eval/ (no LLM calls)")
    sp = sub.add_parser("shift", help="compare rule features from the parquet and the crawl on Q4/Q1")
    sp.add_argument("--parquet", required=True, type=Path)
    a = ap.parse_args(argv)
    if a.cmd == "heldout":
        prepare_heldout(a.parquet)
        print("rules:", score_heldout(use_llm=False))
        if a.llm:
            print("apertus:", score_heldout(use_llm=True))
    elif a.cmd == "shift":
        print(json.dumps(check_source_shift(a.parquet), indent=1))
    else:
        res = report()
        print(table(res))
        try:
            print(chart(res, settings.outputs_dir / "honest_eval" / "recall_by_setting.png"))
        except ImportError:
            print("(pip install matplotlib for the chart)")
        print(json.dumps({"gate": res["gate"], "sizes": res["sizes"]}, indent=1))


def chart(res: dict, path: Path) -> Path:
    """Recall per configuration in the three settings, with 95% intervals (PNG for the report and the deck)."""
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    names = list(res["configs"])
    settings_ = [("In-sample (tuned on these 58)", lambda c: c["in_sample"], "#257de0"),
                 ("Cross-quarter (fit Q4, test Q1 and back)", lambda c: c["cross_quarter"]["pooled"], "#f47230"),
                 ("Held-out Q3 2025 (23, never seen)", lambda c: c["held_out_q3"], "#00b894")]
    fig, ax = plt.subplots(figsize=(8, 3.6), dpi=200)
    bw = 0.26
    for j, (label, get, col) in enumerate(settings_):
        for i, n in enumerate(names):
            m = get(res["configs"][n])
            x = i + (j - 1) * (bw + 0.02)
            if not isinstance(m, dict):
                ax.text(x, 0.03, "pending", ha="center", va="bottom", fontsize=7, color="#6b6b6b", rotation=90)
                continue
            lo, hi = m["recall_ci"]
            ax.bar(x, m["recall"], bw, color=col, label=label if i == 0 or not ax.get_legend_handles_labels()[1].count(label) else None)
            ax.errorbar(x, m["recall"], yerr=[[m["recall"] - lo], [hi - m["recall"]]], color="#3a3a3a", lw=1, capsize=2)
            ax.text(x, hi + 0.015, f"{m['recall']:.2f}", ha="center", va="bottom", fontsize=7, color="#14202E")
    handles, labels = ax.get_legend_handles_labels()
    seen = {}
    for h, l in zip(handles, labels):
        seen.setdefault(l, h)
    ax.legend(seen.values(), seen.keys(), fontsize=7, frameon=False, loc="upper center", bbox_to_anchor=(0.5, 1.16), ncol=3)
    ax.set_xticks(range(len(names)), names, fontsize=8)
    ax.set_ylim(0, 1.08)
    ax.set_ylabel("Recall (95% interval)", fontsize=8)
    ax.tick_params(axis="y", labelsize=7)
    for s in ("top", "right"):
        ax.spines[s].set_visible(False)
    ax.grid(axis="y", color="#e4e9f0", lw=0.6)
    ax.set_axisbelow(True)
    fig.tight_layout()
    path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(path)
    return path


if __name__ == "__main__":
    main()
