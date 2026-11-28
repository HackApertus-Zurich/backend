"""Explainability: score breakdown, confidence, edge cases, live weight preview and KPIs.

Everything here is computed from stored triage components, so it needs no model calls.
"""
from __future__ import annotations

import json
from collections import Counter

from .config import REPO_ROOT
from .evaluate import metrics
from .examples import positive_ids
from .prefilter import CORE_CHAMBERS
from .store import Store, get_store
from .triage import DEFAULT_THRESHOLDS, DEFAULT_WEIGHTS, combine, effective_tier, thresholds, weights

BACKTEST = ("2025-10-01", "2026-03-31")


def rule_items(f: dict) -> list[dict]:
    """The rule-based feature score, item by item (mirrors prefilter.feature_score)."""
    items = [
        ("Suva is a party", 30 if f.get("suva_party") else 0),
        ("Legal field: accident insurance", 20 if f.get("field_hit") else 0),
        ("Invalidity insurance (invalidity, expert reports)", 10 if f.get("iv_field") else 0),
        ("Chamber 8C (accident insurance)", 10 if f.get("chamber") in CORE_CHAMBERS else 0),
        (f"UVG/UVV articles cited ({f.get('uvg_articles', 0)}×4, max 25)", min(25, (f.get("uvg_articles") or 0) * 4)),
        (f"Legal terms (weight {f.get('keyword_score', 0)}, max 25)", round(min(25, (f.get("keyword_score") or 0) * 0.6), 1)),
        ("Procedural only (inadmissible etc.)", -25 if f.get("procedural") else 0),
        ("Off-topic terms (max −20)", -round(min(20, (f.get("negative_score") or 0) * 2), 1)),
    ]
    return [{"label": label, "points": pts} for label, pts in items if pts]


def confidence(t: dict, th: dict | None = None) -> dict:
    """How sure is the tier? High when model and rules agree and the score is far from a tier cutoff.

    agreement = 1 - |model - rules| / 100   (0..1; 0.4 if the model gave no usable answer)
    margin    = distance to the nearest cutoff, saturating at 12 points (0..1)
    confidence = 100 * (0.5 * agreement + 0.5 * margin)
    """
    th = th or DEFAULT_THRESHOLDS
    f = t.get("features") or {}
    score = t.get("score") or 0.0
    llm, fs = t.get("llm_score"), f.get("feature_score") or 0.0
    agreement = 0.4 if llm is None else 1 - abs(llm - fs) / 100
    dist = min(abs(score - th["high"]), abs(score - th["moderate"]))
    margin = min(1.0, dist / 12)
    value = round(100 * (0.5 * agreement + 0.5 * margin))
    flags = []
    if dist < 3:
        flags.append(f"close to a cutoff ({dist:.1f} points)")
    if llm is not None and abs(llm - fs) >= 50:
        flags.append(f"model ({llm:.0f}) and rules ({fs:.0f}) disagree")
    if llm is None and t.get("prefilter_pass"):
        flags.append("no usable model answer (rules + similarity)")
    if not t.get("prefilter_pass") and (f.get("suva_party") or f.get("uvg_articles")):
        flags.append("pre-filter rejected despite Suva/UVG signals")
    import os
    sd_edge = float(os.environ.get("SC_EDGE_SD", "0") or 0)  # off by default: the sd did not predict errors (outputs/self_consistency.json)
    if sd_edge and (f.get("sc_sd") or 0) >= sd_edge:
        flags.append(f"unstable model judgement (sd {f['sc_sd']:.0f} over {f.get('sc_k')} runs)")
    if t.get("override_tier") and t.get("override_tier") != t.get("tier"):
        flags.append("re-tiered by a lawyer")
    label = "high" if value >= 70 else "medium" if value >= 45 else "low"
    return {"value": value, "label": label, "agreement": round(agreement, 2), "margin": round(dist, 1), "flags": flags,
            "edge": bool(flags) or value < 40}


def breakdown(t: dict, store: Store | None = None) -> dict:
    store = store or get_store()
    w, th = weights(store), thresholds(store)
    f = t.get("features") or {}
    llm, fs, sim = t.get("llm_score"), f.get("feature_score") or 0.0, f.get("sim_score") or 0.0
    ok = bool(t.get("prefilter_pass"))
    if not ok:
        parts = [{"key": "rules", "label": "Rules (pre-filter not passed, max 20)", "weight": 1.0, "value": fs, "points": min(fs, 20.0)}]
    elif llm is None:
        parts = [{"key": "rules", "label": "Rules", "weight": 0.85, "value": fs, "points": 0.85 * fs},
                 {"key": "sim", "label": "Similarity to Suva examples", "weight": 0.15, "value": sim, "points": 0.15 * sim}]
    else:
        parts = [{"key": "model", "label": "Apertus judgement", "weight": w["llm"], "value": llm, "points": w["llm"] * llm,
                  "sub": {"Overall relevance": f.get("llm_overall"), "Fit with Suva practice": f.get("topic_fit"),
                          "Guidance value": f.get("guidance")}},
                 {"key": "rules", "label": "Rules", "weight": w["features"], "value": fs, "points": w["features"] * fs},
                 {"key": "sim", "label": "Similarity to Suva examples", "weight": w["similarity"], "value": sim, "points": w["similarity"] * sim}]
    for p in parts:
        p["points"] = round(p["points"], 1)
    return {
        "score": t.get("score"), "tier": effective_tier(t), "model_tier": t.get("tier"),
        "thresholds": th, "weights": w, "prefilter_pass": ok, "parts": parts, "rules": rule_items(f),
        "confidence": confidence(t, th),
    }


def preview(w: dict, th: dict, store: Store | None = None) -> dict:
    """Metrics for candidate weights/cutoffs on the backtest window and tier counts for Q2, without saving anything."""
    store = store or get_store()
    w = {**DEFAULT_WEIGHTS, **(w or {})}
    th = {**DEFAULT_THRESHOLDS, **(th or {})}
    gold_all = positive_ids(store)

    def score(t):
        f = t.get("features") or {}
        return combine(t.get("llm_score"), f.get("feature_score") or 0.0, f.get("sim_score") or 0.0, bool(t.get("prefilter_pass")), w)

    out = {"weights": w, "thresholds": th}
    for name, (a, b) in {"backtest": BACKTEST, "q2": ("2026-04-01", "2026-06-30")}.items():
        ids = {r["case_id"] for r in store.rulings_between(a, b, cols="case_id")}
        rows = [t for t in store.all("triage", cols="case_id, llm_score, features, prefilter_pass") if t["case_id"] in ids]
        sc = {t["case_id"]: score(t) for t in rows}
        high = {c for c, s in sc.items() if s >= th["high"]}
        mod = {c for c, s in sc.items() if th["moderate"] <= s < th["high"]}
        entry = {"rulings": len(rows), "high": len(high), "moderate": len(mod), "low": len(rows) - len(high) - len(mod)}
        if name == "backtest":
            gold = gold_all & ids
            entry["tier_high"] = metrics(high, gold)
            entry["tier_high_or_moderate"] = metrics(high | mod, gold)
        out[name] = entry
    return out


def reviews(store: Store | None = None, case_id: str | None = None) -> dict[str, dict]:
    """Per ruling: who approved / reviewed it. Two different people agreeing = double-checked (four-eyes)."""
    store = store or get_store()
    sql = "SELECT ts, kind, case_id, detail FROM feedback_log WHERE kind IN ('summary_approve','summary_edit','review','relevance_override')"
    params: tuple = ()
    if case_id:
        sql += " AND case_id = ?"
        params = (case_id,)
    with store.tx() as c:
        rows = c.execute(sql, params).fetchall()
    out: dict[str, dict] = {}
    for ts, kind, cid, detail in rows:
        d = json.loads(detail or "{}")
        user = (d.get("user") or "").strip()
        e = out.setdefault(cid, {"approved_by": [], "agree": [], "disagree": [], "last": None})
        if kind == "summary_approve" or (kind == "summary_edit" and d.get("approved")):
            if user and user not in e["approved_by"]:
                e["approved_by"].append(user)
        if kind == "review":
            bucket = "agree" if d.get("verdict") == "agree" else "disagree"
            if user and user not in e[bucket]:
                e[bucket].append(user)
        e["last"] = ts
    for e in out.values():
        people = set(e["approved_by"]) | set(e["agree"])
        e["verified"] = len(people) >= 1
        e["double_checked"] = len(people) >= 2 and not e["disagree"]
        e["disputed"] = bool(e["disagree"])
    return out


def changelog() -> list[dict]:
    p = REPO_ROOT / "docs" / "prompt_changelog.json"
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else []


def kpis(start: str, end: str, store: Store | None = None) -> dict:
    store = store or get_store()
    th = thresholds(store)
    ids = {r["case_id"]: r for r in store.rulings_between(start, end, cols="case_id, source, decision_date")}
    tri = [t for t in store.all("triage") if t["case_id"] in ids]
    tiers = Counter(effective_tier(t) for t in tri)
    conf = [confidence(t, th) for t in tri]
    rel = [c for t, c in zip(tri, conf) if effective_tier(t) in ("high", "moderate")]
    summ = [s for s in store.all("summaries", cols="case_id, status, verified") if s["case_id"] in ids]
    rv = reviews(store)
    sources = Counter((r.get("source") or "unknown") for r in ids.values())
    months = Counter((r.get("decision_date") or "")[:7] for r in ids.values())
    gold = positive_ids(store)
    all_ids = {r["case_id"] for r in store.all("rulings", cols="case_id")}
    with store.tx() as c:
        total_rulings = c.execute("SELECT COUNT(*), MIN(decision_date), MAX(decision_date) FROM rulings").fetchone()
        overrides = c.execute("SELECT COUNT(*) FROM triage WHERE override_tier IS NOT NULL AND override_tier != ''").fetchone()[0]
        log_n = c.execute("SELECT COUNT(*) FROM feedback_log").fetchone()[0]
    se = store.kv_get("last_summary_eval", {}) or {}
    cur = REPO_ROOT / "outputs" / "summary_eval_current.json"  # the evaluated, shipped prompt versions (see docs/prompt_changelog.json)
    if cur.exists():
        se = json.loads(cur.read_text(encoding="utf-8"))
    return {
        "window": [start, end],
        "rulings": len(ids), "scored": len(tri), "tiers": dict(tiers),
        "summaries": len(summ), "summaries_verified_checks": sum(1 for s in summ if s.get("verified")),
        "approved": sum(1 for s in summ if s.get("status") == "approved"),
        "lawyer_verified": sum(1 for c in ids if rv.get(c, {}).get("verified")),
        "double_checked": sum(1 for c in ids if rv.get(c, {}).get("double_checked")),
        "disputed": sum(1 for c in ids if rv.get(c, {}).get("disputed")),
        "overrides_total": overrides, "log_entries": log_n,
        "confidence": {"avg_relevant": round(sum(c["value"] for c in rel) / len(rel)) if rel else None,
                       "edge_cases_relevant": sum(1 for c in rel if c["edge"]),
                       "edge_cases_all": sum(1 for c in conf if c["edge"])},
        "coverage": {"total_rulings": total_rulings[0], "decided_from": total_rulings[1], "decided_to": total_rulings[2],
                     "sources": dict(sources), "per_month": dict(sorted(months.items())),
                     "suva_listed": len(gold), "suva_listed_found": len(gold & all_ids),
                     "suva_listed_missing": sorted(gold - all_ids),
                     "court_lists": store.kv_get("coverage_check")},
        "summary_eval": se.get("aggregate"), "summary_eval_date": se.get("date"),
        "summary_eval_version": se.get("version"), "summary_eval_rubric": se.get("rubric"),
        "backtest": store.kv_get("last_backtest"),
        "changelog": changelog(),
    }
