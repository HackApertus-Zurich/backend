"""Backtest on Q4 2025 + Q1 2026 (Suva's labelled list) and summary-quality checks."""
from __future__ import annotations

import json
from datetime import date
from pathlib import Path

from . import llm
from .config import settings
from .examples import positive_ids
from .retrieval import tokens
from .textutil import citation_keys
from .store import Store, get_store
from .summarise import write
from .triage import effective_tier, thresholds


def fbeta(p: float, r: float, beta: float = 2.0) -> float:
    return 0.0 if p + r == 0 else (1 + beta**2) * p * r / (beta**2 * p + r)


def metrics(pred: set[str], gold: set[str]) -> dict:
    tp = len(pred & gold)
    p = tp / len(pred) if pred else 0.0
    r = tp / len(gold) if gold else 0.0
    return {"predicted": len(pred), "gold": len(gold), "tp": tp, "precision": round(p, 3), "recall": round(r, 3), "f2": round(fbeta(p, r), 3)}


def backtest(start: str = "2025-10-01", end: str = "2026-03-31", store: Store | None = None) -> dict:
    store = store or get_store()
    gold_all = positive_ids(store)
    rulings = {r["case_id"]: r for r in store.rulings_between(start, end)}
    tri = {t["case_id"]: t for t in store.all("triage") if t["case_id"] in rulings}
    gold = gold_all & set(rulings)
    not_crawled = sorted(c for c in gold_all if c not in rulings and "_" in c and not c.startswith("?"))
    prefilter = {c for c, t in tri.items() if t.get("prefilter_pass")}
    high = {c for c, t in tri.items() if effective_tier(t) == "high"}
    highmod = {c for c, t in tri.items() if effective_tier(t) in ("high", "moderate")}
    # sweep a single score cutoff to find the F2-optimal threshold
    scores = sorted(((t.get("score") or 0, c) for c, t in tri.items()), reverse=True)
    best = {"threshold": None, "f2": -1}
    for cut in range(20, 96, 1):
        pred = {c for s, c in scores if s >= cut}
        m = metrics(pred, gold)
        if m["f2"] > best["f2"]:
            best = {"threshold": cut, **m}
    ranked = [c for _, c in scores]
    result = {
        "window": [start, end],
        "rulings_in_window": len(rulings),
        "scored": len(tri),
        "gold_in_window": len(gold),
        "gold_not_in_crawl": not_crawled,
        "prefilter": metrics(prefilter, gold),
        "tier_high": metrics(high, gold),
        "tier_high_or_moderate": metrics(highmod, gold),
        "recall_at_30": metrics(set(ranked[:30]), gold),
        "recall_at_60": metrics(set(ranked[:60]), gold),
        "best_cutoff": best,
        "current_thresholds": thresholds(store),
        "missed_by_high": sorted(gold - high),
    }
    out = settings.outputs_dir
    out.mkdir(parents=True, exist_ok=True)
    (out / f"backtest_{start}_{end}.json").write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
    store.kv_set("last_backtest", result)
    return result


SCORE_COLUMNS = ["case_id", "decision_date", "publication_date", "chamber", "legal_field", "rule_score", "llm_score",
                 "llm_overall", "topic_fit", "guidance", "similarity", "score", "tier", "effective_tier", "passed_prefilter",
                 "passed_prefilter_narrow", "suva_positive", "suva_quarter",
                 "rb_score", "rb_uvg_kern", "rb_uebertragbar", "rb_praejudiz", "rb_praxis", "rb_nur_formell", "rb_category"]


def scores_csv(start: str, end: str, path: Path | None = None, store: Store | None = None) -> Path:
    """One row per ruling in the window with every score component, for the shared eval harness (scripts/eval_harness.py)."""
    import csv
    from . import caseids

    store = store or get_store()
    pos = {r["case_id"]: r.get("quarter") or "" for r in store.all("positives")}
    rulings = store.rulings_between(start, end, cols="case_id, decision_date, publication_date, legal_field")
    tri = {t["case_id"]: t for t in store.all("triage")}
    from . import rubric_b
    rubric_b.ensure_table(store)
    rb = {r["case_id"]: r for r in store.all("rubric_b")}
    path = Path(path) if path else settings.outputs_dir / f"backtest_scores_{start}_{end}.csv"
    path.parent.mkdir(parents=True, exist_ok=True)
    rows = []
    for r in rulings:
        t = tri.get(r["case_id"]) or {}
        f = t.get("features") or {}
        rows.append({
            "case_id": r["case_id"], "decision_date": r.get("decision_date"), "publication_date": r.get("publication_date"),
            "chamber": caseids.chamber(r["case_id"]), "legal_field": r.get("legal_field") or "",
            "rule_score": f.get("feature_score"), "llm_score": t.get("llm_score"), "llm_overall": f.get("llm_overall"),
            "topic_fit": f.get("topic_fit"), "guidance": f.get("guidance"), "similarity": f.get("sim_score"),
            "score": t.get("score"), "tier": t.get("tier"), "effective_tier": effective_tier(t) if t else "",
            "passed_prefilter": t.get("prefilter_pass"),
            "passed_prefilter_narrow": int(bool(f.get("gate_narrow"))) if "gate_narrow" in f else "", "suva_positive": int(r["case_id"] in pos),
            "suva_quarter": pos.get(r["case_id"], ""),
            **{("rb_" + k[2:] if k.startswith("r_") else "rb_" + k): (rb.get(r["case_id"]) or {}).get(k)
               for k in ("score", "r_uvg_kern", "r_uebertragbar", "r_praejudiz", "r_praxis", "r_nur_formell", "category")},
        })
    rows.sort(key=lambda x: -(x["score"] or 0))
    with path.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=SCORE_COLUMNS)
        w.writeheader()
        w.writerows(rows)
    return path


def _lcs(a: list[str], b: list[str]) -> int:
    if not a or not b:
        return 0
    prev = [0] * (len(b) + 1)
    for x in a:
        cur = [0]
        for j, y in enumerate(b, 1):
            cur.append(prev[j - 1] + 1 if x == y else max(prev[j], cur[-1]))
        prev = cur
    return prev[-1]


def rouge_l(pred: str, ref: str) -> float:
    a, b = tokens(pred), tokens(ref)
    l = _lcs(a, b)
    if not l:
        return 0.0
    p, r = l / len(a), l / len(b)
    return round(2 * p * r / (p + r), 3)


JUDGE = """Du bist Senior-Jurist der Suva. Vergleiche eine KI-Zusammenfassung mit der Referenz eines Suva-Juristen zum selben Urteil.
Bewerte jedes Kriterium von 1 (schlecht) bis 5 (sehr gut):
- facts: Ist der rechtlich relevante Sachverhalt korrekt und ausreichend wiedergegeben?
- holding: Stimmen Ergebnis und tragende Begründung mit der Referenz überein?
- citations: Werden die für das Ergebnis massgebenden Gesetzesartikel, Erwägungen und Leitentscheide (BGE) genannt? 1 = keine oder falsche, 3 = einzelne, 5 = alle zentralen. Fundstellen, die über die Referenz hinausgehen, sind kein Mangel.
- style: Entspricht Aufbau, Länge und Ton der Referenz?
- terminology: Werden die Fachbegriffe der Unfallversicherung korrekt verwendet?
Antworte NUR als JSON:
{{"facts": n, "holding": n, "citations": n, "style": n, "terminology": n, "comment": "<1 Satz>"}}

REFERENZ:
{ref}

KI-ZUSAMMENFASSUNG:
{pred}"""


def cite_stats(pred: str, ref: str) -> dict:
    """Deterministic citation metrics: how many references we give, and how many of Suva's own references we also give."""
    p, r = citation_keys(pred), citation_keys(ref)
    return {"n_cites": len(p), "ref_cites": len(r), "cite_recall": round(len(p & r) / len(r), 3) if r else None}


def eval_summaries(n: int = 5, store: Store | None = None, use_judge: bool = True, log=print) -> dict:
    """Leave-one-out: for rulings with a Suva summary and a crawled text, write ours and compare."""
    store = store or get_store()
    exs = [e for e in store.all("examples") if e.get("source") == "suva"]
    rows = []
    for e in exs:
        r = store.get("rulings", e["case_id"])
        if not r or not r.get("text"):
            continue
        item = {"case_id": e["case_id"]}
        for lang in ("de", "fr"):
            ref = e.get(f"text_{lang}") or ""
            if not ref:
                continue
            pred, report = write(r, lang, store, tier="high" if len(ref.split()) > 60 else "low")
            item[lang] = {"rouge_l": rouge_l(pred, ref), "len_ratio": round(len(pred.split()) / max(1, len(ref.split())), 2),
                          "citations_ok": report["ok"], "pred": pred, "ref": ref, **cite_stats(pred, ref)}
            if use_judge and not settings.llm_mock:
                j = llm.parse_json(llm.chat([{"role": "user", "content": JUDGE.format(ref=ref, pred=pred)}], temperature=0, max_tokens=300))
                item[lang]["judge"] = j if isinstance(j, dict) else None
        rows.append(item)
        log(f"  {e['case_id']}: " + ", ".join(f"{l} R-L {item[l]['rouge_l']}" for l in ("de", "fr") if l in item))
        if len(rows) >= n:
            break
    agg = {}
    for lang in ("de", "fr"):
        vals = [x[lang] for x in rows if lang in x]
        if vals:
            agg[lang] = {
                "n": len(vals),
                "rouge_l": round(sum(v["rouge_l"] for v in vals) / len(vals), 3),
                "len_ratio": round(sum(v["len_ratio"] for v in vals) / len(vals), 2),
                "citations_ok": round(sum(v["citations_ok"] for v in vals) / len(vals), 2),
                "n_cites": round(sum(v.get("n_cites", 0) for v in vals) / len(vals), 2),
                "cite_recall": (lambda xs: round(sum(xs) / len(xs), 3) if xs else None)([v["cite_recall"] for v in vals if v.get("cite_recall") is not None]),
            }
            judged = [v["judge"] for v in vals if v.get("judge")]
            if judged:
                agg[lang]["judge_avg"] = {k: round(sum(float(j.get(k, 0)) for j in judged) / len(judged), 2)
                                          for k in ("facts", "holding", "citations", "style", "terminology")}
    result = {"date": date.today().isoformat(), "aggregate": agg, "items": rows}
    out = settings.outputs_dir
    out.mkdir(parents=True, exist_ok=True)
    (out / "summary_eval.json").write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
    store.kv_set("last_summary_eval", {"date": result["date"], "aggregate": agg})
    return result


def tune(start: str = "2025-10-01", end: str = "2026-03-31", split: str = "2026-01-01", store: Store | None = None,
         apply: bool = False) -> dict:
    """Grid-search score weights and the 'high' cutoff for F2 on the backtest window, without new LLM calls.

    Validates across quarters: fit on the first part (before `split`), test on the second, and the reverse.
    """
    from .triage import DEFAULT_WEIGHTS, combine, rescore

    store = store or get_store()
    gold_all = positive_ids(store)
    rulings = {r["case_id"]: r for r in store.rulings_between(start, end)}
    rows = [t for t in store.all("triage") if t["case_id"] in rulings]

    def parts(t):
        f = t.get("features") or {}
        return t.get("llm_score"), f.get("feature_score") or 0.0, f.get("sim_score") or 0.0, bool(t.get("prefilter_pass"))

    def evaluate_on(subset, w, cut):
        gold = gold_all & {t["case_id"] for t in subset}
        pred = {t["case_id"] for t in subset if combine(*parts(t), w) >= cut}
        return metrics(pred, gold)

    grid = []
    for wl in (0.4, 0.5, 0.6, 0.65, 0.7, 0.8, 0.9):
        for ws in (0.0, 0.1, 0.2, 0.3):
            wf = round(1 - wl - ws, 2)
            if wf < 0:
                continue
            grid.append({"llm": wl, "features": wf, "similarity": ws})
    cuts = range(40, 91, 2)

    def best(subset):
        b = None
        for w in grid:
            for c in cuts:
                m = evaluate_on(subset, w, c)
                if b is None or m["f2"] > b["f2"]:
                    b = {**m, "weights": w, "cutoff": c}
        return b

    q_a = [t for t in rows if (rulings[t["case_id"]].get("decision_date") or "") < split]
    q_b = [t for t in rows if (rulings[t["case_id"]].get("decision_date") or "") >= split]
    overall = best(rows)
    fit_a, fit_b = best(q_a), best(q_b)
    result = {
        "overall": overall,
        "default_weights": {"weights": DEFAULT_WEIGHTS, **evaluate_on(rows, DEFAULT_WEIGHTS, 64)},
        "fit_first_test_second": {"fit": fit_a, "test": evaluate_on(q_b, fit_a["weights"], fit_a["cutoff"])} if q_a and q_b else None,
        "fit_second_test_first": {"fit": fit_b, "test": evaluate_on(q_a, fit_b["weights"], fit_b["cutoff"])} if q_a and q_b else None,
    }
    if apply:
        store.kv_set("weights", overall["weights"])
        store.kv_set("thresholds", {"high": float(overall["cutoff"]), "moderate": float(min(45, overall["cutoff"] - 10))})
        result["rescored"] = rescore(store)
    out = settings.outputs_dir
    out.mkdir(parents=True, exist_ok=True)
    (out / f"tune_{start}_{end}.json").write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
    return result


def rejudge(path: Path | None = None, log=print) -> dict:
    """Judge already generated summaries (e.g. the v3 run) with the current rubric, so prompt and rubric effects stay separable."""
    path = Path(path or settings.outputs_dir / "summary_eval.json")
    d = json.loads(path.read_text(encoding="utf-8"))
    agg = {}
    for lang in ("de", "fr"):
        js, st = [], []
        for it in d["items"]:
            x = it.get(lang)
            if not x:
                continue
            j = llm.parse_json(llm.chat([{"role": "user", "content": JUDGE.format(ref=x["ref"], pred=x["pred"])}], temperature=0, max_tokens=300))
            js.append(j if isinstance(j, dict) else {})
            st.append(cite_stats(x["pred"], x["ref"]))
            log(f"  {it['case_id']} {lang}: citations {js[-1].get('citations')}")
        agg[lang] = {k: round(sum(float(j.get(k, 0) or 0) for j in js) / max(1, len(js)), 2) for k in ("facts", "holding", "citations", "style", "terminology")}
        agg[lang]["n_cites"] = round(sum(x["n_cites"] for x in st) / max(1, len(st)), 2)
        rs = [x["cite_recall"] for x in st if x["cite_recall"] is not None]
        agg[lang]["cite_recall"] = round(sum(rs) / len(rs), 3) if rs else None
    out = {"source": str(path.name), "source_date": d.get("date"), "date": date.today().isoformat(), "aggregate": agg}
    (settings.outputs_dir / "summary_eval_rejudged.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    return out
