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
    # model tier, not the lawyer's override: the sample must not move when lawyers label it
    low = sorted(t["case_id"] for t in tri if (t.get("tier") or "low") == "low")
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


def miss_rate(start: str, end: str, store: Store | None = None, low_share: float = 0.02) -> dict:
    """Estimated number of relevant rulings in the low tier (missed), from lawyer labels on the random low sample.

    estimate = (positives in labelled sample / labelled sample size) x low-tier size, with a Wilson 95% interval.
    Only the 'random_low' items count: labels from the high or uncertain sources are not a random sample.
    """
    import math

    st = store or get_store()
    q = build(start, end, st, low_share=low_share)
    sample = [i["case_id"] for i in q["items"] if i["source"] == "random_low"]
    lab = {r["case_id"]: r["label"] for r in st.all("labels")} if _has(st, "labels") else {}
    done = [c for c in sample if c in lab]
    n, k = len(done), sum(1 for c in done if lab[c] == "pos")
    if not n:
        return {"window": [start, end], "sample": len(sample), "labelled": 0, "estimate": None,
                "note": "label the random low-tier sample in the queue first"}
    z = 1.96
    p = k / n
    centre = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    N = q["low_tier_size"]
    return {"window": [start, end], "sample": len(sample), "labelled": n, "positives": k, "low_tier_size": N,
            "estimate": round(p * N, 1), "ci95": [round(max(0, centre - half) * N, 1), round((centre + half) * N, 1)]}
