"""Weekly review queue for active learning: what lawyers should look at, and why.

Three sources, each tagged so the labels they produce can be used without bias:
- high: every high-tier ruling of the window (the list Suva acts on)
- uncertain: the most uncertain non-high rulings (self-consistency sd, rubric A/B disagreement, closeness to the cutoff)
- random_low: a seeded random sample of the low tier (default 2%), the only unbiased source for a miss-rate estimate
"""
from __future__ import annotations

import hashlib
import random

from .explain import confidence
from .store import Store, get_store
from .triage import effective_tier, thresholds


def build(start: str, end: str, store: Store | None = None, n_uncertain: int = 20, low_share: float = 0.02,
          seed: int | None = None) -> dict:
    st = store or get_store()
    th = thresholds(st)
    ids = {r["case_id"] for r in st.rulings_between(start, end, cols="case_id")}
    tri = [t for t in st.all("triage") if t["case_id"] in ids]
    try:
        rb = {r["case_id"]: r["score"] for r in st.all("rubric_b", cols="case_id, score")}
    except Exception:  # noqa: BLE001
        rb = {}
    done = {r["case_id"] for r in st.all("labels", cols="case_id")} if _has(st, "labels") else set()
    items = []
    high = [t for t in tri if effective_tier(t) == "high"]
    items += [{"case_id": t["case_id"], "source": "high", "score": t["score"]} for t in high]

    def uncertainty(t):
        f = t.get("features") or {}
        u = (f.get("sc_sd") or 0) / 20
        if t.get("llm_score") is not None and t["case_id"] in rb:
            u += abs(t["llm_score"] - rb[t["case_id"]]) / 100
        u += max(0.0, 1 - abs((t.get("score") or 0) - th["high"]) / 15)
        return round(u, 3)

    rest = [t for t in tri if effective_tier(t) != "high" and t.get("prefilter_pass")]
    rest.sort(key=lambda t: -uncertainty(t))
    items += [{"case_id": t["case_id"], "source": "uncertain", "score": t["score"], "uncertainty": uncertainty(t),
               "flags": confidence(t, th)["flags"]} for t in rest[:n_uncertain]]
    low = sorted(t["case_id"] for t in tri if effective_tier(t) == "low")
    rnd = random.Random(seed if seed is not None else int(hashlib.sha256(f"{start}|{end}".encode()).hexdigest()[:8], 16))
    k = max(1, round(low_share * len(low))) if low else 0
    sample = rnd.sample(low, k) if k else []
    items += [{"case_id": c, "source": "random_low", "sampling_rate": low_share} for c in sorted(sample)]
    for it in items:
        it["labelled"] = it["case_id"] in done
    counts = {s: sum(1 for i in items if i["source"] == s) for s in ("high", "uncertain", "random_low")}
    return {"window": [start, end], "counts": counts, "low_tier_size": len(low), "items": items}


def _has(st: Store, table: str) -> bool:
    with st.tx() as c:
        return bool(c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,)).fetchone())
