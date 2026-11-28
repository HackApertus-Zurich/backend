"""Stage 3: relevance score (0-100), tier (high / moderate / low) and a reason with quotes for every ruling."""
from __future__ import annotations

import json
import os
import re

from . import llm, prompts, retrieval
from .config import settings
from .prefilter import feature_score, features, passes
from .store import Store, get_store, now
from .textutil import split_ruling, truncate_middle

DEFAULT_THRESHOLDS = {"high": 64.0, "moderate": 45.0}  # high=64: F2-optimal cutoff in the Q4 2025/Q1 2026 backtest
DEFAULT_WEIGHTS = {"llm": 0.65, "features": 0.25, "similarity": 0.10}


def thresholds(store: Store | None = None) -> dict:
    return {**DEFAULT_THRESHOLDS, **((store or get_store()).kv_get("thresholds", {}) or {})}


def weights(store: Store | None = None) -> dict:
    return {**DEFAULT_WEIGHTS, **((store or get_store()).kv_get("weights", {}) or {})}


def tier_for(score: float, th: dict) -> str:
    return "high" if score >= th["high"] else "moderate" if score >= th["moderate"] else "low"


def _excerpt(ruling: dict, limit: int) -> str:
    parts = split_ruling(ruling.get("text") or "")
    # Header + facts give the issue, the reasons hold the law, the ruling gives the outcome.
    body = "\n\n".join(
        [parts["header"][:1500], truncate_middle(parts["facts"], limit // 4), truncate_middle(parts["reasons"], limit // 2), parts["ruling"][:1500]]
    )
    return truncate_middle(body, limit)


def _mock(ruling: dict, f: dict):
    def run(_messages):
        fs = feature_score(f)
        return {
            "score": round(fs),
            "tier": tier_for(fs, DEFAULT_THRESHOLDS),
            "topics": f["top_keywords"][:4],
            "reason_de": f"Offline-Schätzung (kein Modell): Stichworte {', '.join(f['top_keywords'][:4]) or 'keine'}.",
            "reason_fr": f"Estimation hors ligne (sans modèle) : mots-clés {', '.join(f['top_keywords'][:4]) or 'aucun'}.",
            "quotes": [],
            "suva_party": f["suva_party"],
        }

    return run


def llm_judge(ruling: dict, f: dict, store: Store | None = None) -> dict:
    store = store or get_store()
    meta = {k: ruling.get(k) for k in ("case_id", "decision_date", "publication_date", "legal_field", "subject")}
    # Lawyer-taught examples: relevance overrides become few-shot hints
    learned = store.kv_get("relevance_notes", []) or []
    system = prompts.load("triage_system.md", store)
    if learned:
        system += "\n\nHinweise aus Korrekturen der Suva-Juristen:\n" + "\n".join(f"- {n}" for n in learned[-15:])
    user = prompts.load("triage_user.md", store).format(
        meta=json.dumps(meta, ensure_ascii=False), text=_excerpt(ruling, min(settings.llm_max_context_chars, 24000))
    )
    msgs = [{"role": "system", "content": system}, {"role": "user", "content": user}]
    data = None
    for attempt in range(2):
        raw = llm.chat(
            msgs if attempt == 0 else msgs + [{"role": "user", "content": "Antworte jetzt NUR mit dem JSON-Objekt, ohne weiteren Text."}],
            model=settings.triage_model,
            temperature=0.0,
            max_tokens=900,
            mock=_mock(ruling, f),
        )
        data = llm.parse_json(raw)
        if isinstance(data, dict) and data.get("score") is not None:
            break
    if not isinstance(data, dict):
        data = {}
    try:
        data["score"] = float(data["score"]) if data.get("score") is not None else None
    except (TypeError, ValueError):
        data["score"] = None  # unparsable: fall back to features instead of scoring 0
    for k in ("topic_fit", "guidance"):
        try:
            data[k] = float(data[k]) if data.get(k) is not None else None
        except (TypeError, ValueError):
            data[k] = None
    # keep only quotes that really appear in the ruling
    text_norm = re.sub(r"\s+", " ", ruling.get("text") or "")
    good = []
    for q in data.get("quotes") or []:
        p = re.sub(r"\s+", " ", (q or {}).get("passage", "")).strip(" .\"'«»„“")
        if len(p) > 15 and p[:60] in text_norm:
            good.append({"passage": p, "consideration": str(q.get("consideration", ""))})
    data["quotes"] = good
    return data


def combine(llm_score, fs: float, sim: float, ok: bool, w: dict) -> float:
    if not ok:
        return min(fs, 20.0)
    if llm_score is None:
        return 0.85 * fs + 0.15 * sim
    return w["llm"] * llm_score + w["features"] * fs + w["similarity"] * sim


def rescore(store: Store | None = None) -> int:
    """Recompute final scores and tiers from stored components (after new weights/thresholds; no LLM calls)."""
    store = store or get_store()
    w, th = weights(store), thresholds(store)
    n = 0
    for row in store.all("triage"):
        f = row.get("features") or {}
        final = combine(row.get("llm_score"), f.get("feature_score") or 0.0, f.get("sim_score") or 0.0, bool(row.get("prefilter_pass")), w)
        store.upsert("triage", {"case_id": row["case_id"], "score": round(final, 1), "tier": tier_for(final, th)})
        n += 1
    return n


def score_ruling(ruling: dict, store: Store | None = None, use_llm: bool = True) -> dict:
    store = store or get_store()
    f = features(ruling, store)
    ok = passes(ruling, f)
    f["gate_narrow"] = passes(ruling, f, wide=False)  # gate before the IV widening, to compare with backtest v3
    fs = feature_score(f)
    idx = retrieval.index(store)
    sim_raw = idx.max_similarity((ruling.get("subject") or "") + " " + (ruling.get("text") or "")[:6000], exclude=ruling["case_id"])
    sim = min(100.0, sim_raw * 4)  # BM25 scores of a close match land around 20-30
    f["similarity"] = round(sim_raw, 2)
    w = weights(store)
    judged = llm_judge(ruling, f, store) if (ok and use_llm) else {}
    llm_score = judged.get("score") if judged else None
    if llm_score is not None and judged.get("topic_fit") is not None and judged.get("guidance") is not None:
        # spread the scores: overall judgement, fit to Suva's work and guidance value, equally weighted
        llm_score = (llm_score + judged["topic_fit"] + judged["guidance"]) / 3
    final = combine(llm_score, fs, sim, ok, w)
    th = thresholds(store)
    reason = judged.get("reason_de") or (
        "Vorfilter: kein Bezug zur Unfallversicherung erkannt." if not ok else f"Merkmale: {', '.join(f['top_keywords'][:5])}."
    )
    row = {
        "case_id": ruling["case_id"],
        "score": round(final, 1),
        "tier": tier_for(final, th),
        "reason": reason,
        "quotes": judged.get("quotes", []),
        "topics": judged.get("topics") or f["top_keywords"][:4],
        "features": {**f, "feature_score": round(fs, 1), "sim_score": round(sim, 1), "reason_fr": judged.get("reason_fr", ""),
                     "llm_overall": judged.get("score"), "topic_fit": judged.get("topic_fit"), "guidance": judged.get("guidance")},
        "llm_score": llm_score,
        "prefilter_pass": int(ok),
        "model": settings.triage_model if judged else "rules",
        "updated_at": now(),
    }
    prev = store.get("triage", ruling["case_id"]) or {}
    if prev.get("override_tier"):
        row["override_tier"] = prev["override_tier"]
        row["override_note"] = prev.get("override_note")
    store.upsert("triage", row)
    return row


def run(case_ids: list[str] | None = None, start: str | None = None, end: str | None = None, store: Store | None = None,
        use_llm: bool = True, log=print) -> list[dict]:
    store = store or get_store()
    if case_ids:
        rulings = [r for r in (store.get("rulings", c) for c in case_ids) if r]
    elif start and end:
        rulings = store.rulings_between(start, end)
    else:
        rulings = store.all("rulings")
    from concurrent.futures import ThreadPoolExecutor

    rulings = [r for r in rulings if r.get("text")]
    retrieval.index(store)  # build the example index once before the threads start

    def one(r):
        try:
            return r, score_ruling(r, store, use_llm=use_llm), None
        except Exception as e:  # keep going; one bad ruling must not stop the batch
            return r, None, e

    out = []
    workers = max(1, int(os.environ.get("TRIAGE_WORKERS", "8")))
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for i, (r, row, err) in enumerate(pool.map(one, rulings), 1):
            if err is not None:
                if type(err).__name__ == "LLMConfigError":
                    raise err  # wrong key/model/URL: stop the batch instead of failing every ruling
                log(f"  [{i}/{len(rulings)}] {r['case_id']}: ERROR {err}")
                continue
            out.append(row)
            log(f"  [{i}/{len(rulings)}] {r['case_id']}: {row['score']:.0f} {row['tier']}")
    return out


def effective_tier(row: dict) -> str:
    return row.get("override_tier") or row.get("tier") or "low"


def rescore_tiers(store: Store | None = None) -> int:
    """Recompute tiers after the thresholds changed (no LLM calls)."""
    store = store or get_store()
    th = thresholds(store)
    n = 0
    for row in store.all("triage"):
        t = tier_for(row["score"] or 0, th)
        if t != row["tier"]:
            store.upsert("triage", {"case_id": row["case_id"], "tier": t})
            n += 1
    return n
