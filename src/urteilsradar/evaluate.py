"""Backtest on Q4 2025 + Q1 2026 (Suva's labelled list) and summary-quality checks."""
from __future__ import annotations

import json
from datetime import date
from pathlib import Path

from . import llm
from .config import settings
from .examples import positive_ids
from .retrieval import tokens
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
Bewerte 1-5 je Kriterium und antworte NUR als JSON:
{{"facts": n, "holding": n, "citations": n, "style": n, "terminology": n, "comment": "<1 Satz>"}}

REFERENZ:
{ref}

KI-ZUSAMMENFASSUNG:
{pred}"""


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
                          "citations_ok": report["ok"], "pred": pred, "ref": ref}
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
