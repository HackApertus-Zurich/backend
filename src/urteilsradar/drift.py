"""Drift monitoring: weekly share of high-tier rulings per chamber against its trailing 8-week band,
plus a source-format check (share of rulings whose text the parser cannot split into facts / reasons / ruling).

An alert fires when this week's share leaves mean ± k·sd of the previous 8 weeks (k = 3, with a floor on sd so
tiny chambers do not alarm on one ruling), or when the unparsable share jumps above 20%.
"""
from __future__ import annotations

import statistics
from collections import defaultdict
from datetime import date

from . import caseids
from .store import Store, get_store, now
from .triage import effective_tier

WEEKS = 8
K = 3.0
SD_FLOOR = 0.05
MIN_RULINGS = 5
FORMAT_ALERT = 0.20


def week_of(d: str) -> str:
    y, w, _ = date.fromisoformat(d[:10]).isocalendar()
    return f"{y}-W{w:02d}"


def weekly_shares(rows: list[dict]) -> dict[str, dict[str, tuple[int, int]]]:
    """chamber -> week -> (high, total). rows: case_id, date, tier."""
    out: dict[str, dict[str, list]] = defaultdict(lambda: defaultdict(lambda: [0, 0]))
    for r in rows:
        if not r.get("date"):
            continue
        cell = out[caseids.chamber(r["case_id"])][week_of(r["date"])]
        cell[0] += r["tier"] == "high"
        cell[1] += 1
    return {c: {w: tuple(v) for w, v in ws.items()} for c, ws in out.items()}


def detect(shares: dict, week: str) -> list[dict]:
    alerts = []
    for ch, ws in shares.items():
        hist = [ws[w] for w in sorted(ws) if w < week][-WEEKS:]
        hist = [h / n for h, n in hist if n >= MIN_RULINGS]
        cur = ws.get(week)
        if len(hist) < 4 or not cur or cur[1] < MIN_RULINGS:
            continue
        mu, sd = statistics.mean(hist), max(SD_FLOOR, statistics.pstdev(hist))
        share = cur[0] / cur[1]
        if abs(share - mu) > K * sd:
            alerts.append({"chamber": ch, "week": week, "share_high": round(share, 3), "band": [round(mu - K * sd, 3), round(mu + K * sd, 3)],
                           "n": cur[1], "kind": "tier_share"})
    return alerts


def run(store: Store | None = None, week: str | None = None, by: str = "publication_date") -> dict:
    from .textutil import split_ruling

    st = store or get_store()
    tri = {t["case_id"]: t for t in st.all("triage", cols="case_id, tier, override_tier")}
    rul = st.all("rulings", cols=f"case_id, {by} AS date, text")
    rows = [{"case_id": r["case_id"], "date": r["date"], "tier": effective_tier(tri.get(r["case_id"]) or {})} for r in rul if r["case_id"] in tri]
    shares = weekly_shares(rows)
    weeks = sorted({w for ws in shares.values() for w in ws})
    week = week or (weeks[-1] if weeks else None)
    alerts = detect(shares, week) if week else []
    cur = [r for r in rul if r["date"] and week_of(r["date"]) == week]
    bad = sum(1 for r in cur if not split_ruling(r.get("text") or "")["reasons"].strip())
    fmt = round(bad / len(cur), 3) if cur else None
    if fmt is not None and fmt > FORMAT_ALERT:
        alerts.append({"week": week, "kind": "source_format", "unparsable_share": fmt, "n": len(cur)})
    res = {"checked_at": now(), "week": week, "by": by, "alerts": alerts, "unparsable_share": fmt}
    st.kv_set("drift_check", res)
    return res
