"""Self-consistency for borderline rulings: k extra Apertus runs at temperature 0.7, mean + spread.

Borderline = final score within ±10 points of the 'high' cutoff, or the two rubrics (A: app prompt, B: rubric_b)
disagree by ≥ 30 points. Each run differs by temperature and a run tag in the request (so the cache keeps each
run apart and a rerun is free). The spread (sd of the k model scores) is stored in triage.features as sc_sd,
with sc_mean and sc_k. explain.confidence can flag rulings with a large sd as edge cases (SC_EDGE_SD); it is off by
default because on the labelled quarters the sd did not separate wrong from right tiers (outputs/self_consistency.json).
"""
from __future__ import annotations

import os
import statistics

from . import llm, prompts
from .config import settings
from .store import Store, get_store
from .triage import _excerpt, thresholds

K = 5
TEMP = 0.7
SD_EDGE = 10.0


def borderline(store: Store | None = None, start: str | None = None, end: str | None = None, band: float = 10.0) -> list[str]:
    st = store or get_store()
    hi = thresholds(st)["high"]
    ids = {r["case_id"] for r in st.rulings_between(start, end, cols="case_id")} if start and end else None
    rb = {}
    try:
        rb = {r["case_id"]: r["score"] for r in st.all("rubric_b", cols="case_id, score")}
    except Exception:  # noqa: BLE001  table may not exist yet
        pass
    out = []
    for t in st.all("triage", "prefilter_pass=1", cols="case_id, score, llm_score"):
        if ids is not None and t["case_id"] not in ids:
            continue
        near = abs((t["score"] or 0) - hi) <= band
        dis = t["llm_score"] is not None and t["case_id"] in rb and abs(t["llm_score"] - rb[t["case_id"]]) >= 30
        if near or dis:
            out.append(t["case_id"])
    return sorted(out)


def sample(ruling: dict, store: Store, k: int = K) -> list[float]:
    import json

    meta = {k2: ruling.get(k2) for k2 in ("case_id", "decision_date", "publication_date", "legal_field", "subject")}
    system = prompts.load("triage_system.md", store)
    user = prompts.load("triage_user.md", store).format(meta=json.dumps(meta, ensure_ascii=False),
                                                        text=_excerpt(ruling, min(settings.llm_max_context_chars, 24000)))
    scores = []
    for i in range(k):
        raw = llm.chat([{"role": "system", "content": system}, {"role": "user", "content": user + f"\n\n(Durchgang {i + 1})"}],
                       model=settings.triage_model, temperature=TEMP, max_tokens=900, mock=lambda _m: '{"score": 50}')
        d = llm.parse_json(raw)
        try:
            parts = [float(d[x]) for x in ("score", "topic_fit", "guidance") if isinstance(d, dict) and d.get(x) is not None]
        except (TypeError, ValueError):
            parts = []
        if parts:
            scores.append(sum(parts) / len(parts))
    return scores


def run(case_ids: list[str], store: Store | None = None, k: int = K, log=print) -> int:
    from concurrent.futures import ThreadPoolExecutor

    st = store or get_store()

    def one(cid):
        r = st.get("rulings", cid)
        return cid, (sample(r, st, k) if r and r.get("text") else [])

    n = 0
    with ThreadPoolExecutor(max_workers=max(1, int(os.environ.get("TRIAGE_WORKERS", "8")) // 2)) as pool:
        for cid, sc in pool.map(one, case_ids):
            if len(sc) < 2:
                continue
            t = st.get("triage", cid) or {}
            f = dict(t.get("features") or {})
            f.update({"sc_mean": round(statistics.mean(sc), 1), "sc_sd": round(statistics.stdev(sc), 1), "sc_k": len(sc)})
            st.upsert("triage", {"case_id": cid, "features": f})
            n += 1
            log(f"  {cid}: mean {f['sc_mean']} sd {f['sc_sd']} (k={len(sc)})")
    return n
