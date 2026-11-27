"""Daily update: fetch newly published rulings, score them, summarise the relevant ones, remember what is new.

The court publishes rulings every working day, on average about three weeks after the decision. Each run looks at
rulings decided in the last LOOKBACK_DAYS days, so late publications are picked up, and only processes the ones
not stored yet. A small scheduler thread inside the web server runs it once a day (DAILY_UPDATE_AT, Zurich time);
`python -m urteilsradar daily` does the same from cron.
"""
from __future__ import annotations

import os
import threading
import time
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from . import summarise, triage
from .config import settings
from .store import Store, get_store, now

TZ = ZoneInfo("Europe/Zurich")
LOOKBACK_DAYS = int(os.environ.get("DAILY_LOOKBACK_DAYS", "60"))
NEW_FOR_DAYS = 7  # a ruling stays marked "new" for a week


def enabled() -> bool:
    return os.environ.get("DAILY_UPDATE", "1").lower() not in ("0", "false", "no", "off")


def at() -> str:
    return os.environ.get("DAILY_UPDATE_AT", "06:30")


def next_run(after: datetime | None = None) -> datetime:
    after = after or datetime.now(TZ)
    h, m = (int(x) for x in at().split(":"))
    t = after.replace(hour=h, minute=m, second=0, microsecond=0)
    return t if t > after else t + timedelta(days=1)


def _crawl(start: str, end: str, store: Store, log) -> None:
    if settings.crawl_source == "entscheidsuche":
        from . import entscheidsuche
        entscheidsuche.crawl(start, end, store=store, log=log)
    else:
        from . import crawler
        crawler.crawl(start, end, store=store, log=log)


def update(store: Store | None = None, today: date | None = None, summarise_tiers=("high",), log=print) -> dict:
    store = store or get_store()
    today = today or datetime.now(TZ).date()
    start, end = (today - timedelta(days=LOOKBACK_DAYS)).isoformat(), today.isoformat()
    run = {"started": now(), "window": [start, end], "new": [], "high": [], "moderate": [], "summarised": [], "error": None}
    log(f"Daily update: rulings decided {start} .. {end}")
    try:
        before = {r["case_id"] for r in store.all("rulings", cols="case_id")}
        _crawl(start, end, store, log)
        new = [r["case_id"] for r in store.rulings_between(start, end, cols="case_id, text")
               if r["case_id"] not in before and r.get("text")]
        run["new"] = sorted(new)
        log(f"  {len(new)} new rulings")
        if new:
            triage.run(case_ids=new, store=store, use_llm=True, log=log)
            tiers = {t["case_id"]: triage.effective_tier(t) for t in (store.get("triage", c) for c in new) if t}
            run["high"] = sorted(c for c, t in tiers.items() if t == "high")
            run["moderate"] = sorted(c for c, t in tiers.items() if t == "moderate")
            todo = [c for c, t in tiers.items() if t in summarise_tiers]
            if todo:
                done = summarise.run(todo, store=store, log=log)
                run["summarised"] = sorted(d["case_id"] for d in done)
        log(f"  {len(run['high'])} highly relevant, {len(run['moderate'])} moderate, {len(run['summarised'])} summarised")
        chk = integrity(store)
        run["integrity_ok"] = chk["ok"]
        log("  duplicate check: " + ("ok, every ruling stored once" if chk["ok"] else f"PROBLEM {chk}"))
    except Exception as e:  # noqa: BLE001  a failed day must not kill the scheduler
        run["error"] = str(e)
        log(f"ERROR: {e}")
    run["finished"] = now()
    runs = (store.kv_get("daily_runs", []) or [])[-29:] + [run]
    store.kv_set("daily_runs", runs)
    return run


def integrity(store: Store | None = None) -> dict:
    """Duplicate check: one row per canonical case number in every table, nothing orphaned, no ruling stored twice."""
    import re
    from collections import defaultdict
    from .caseids import normalize
    store = store or get_store()
    ids = [r["case_id"] for r in store.all("rulings", cols="case_id")]
    groups = defaultdict(list)
    for c in ids:
        groups[normalize(c) or c].append(c)
    dup_ids = [v for v in groups.values() if len(v) > 1]
    noncanonical = [c for c in ids if normalize(c) != c]
    with store.tx() as con:
        texts = con.execute("SELECT substr(text, 1, 3000), COUNT(*), GROUP_CONCAT(case_id) FROM rulings "
                            "WHERE text IS NOT NULL AND length(text) > 500 GROUP BY 1 HAVING COUNT(*) > 1").fetchall()
        orphans = {t: con.execute(f"SELECT COUNT(*) FROM {t} WHERE case_id NOT IN (SELECT case_id FROM rulings)").fetchone()[0]
                   for t in ("triage", "summaries")}
    return {"rulings": len(ids), "duplicate_case_numbers": dup_ids, "noncanonical": noncanonical[:20],
            "same_text": [r[2].split(",") for r in texts], "orphans": orphans,
            "ok": not dup_ids and not noncanonical and not texts and not any(orphans.values())}


def new_ids(store: Store | None = None) -> set[str]:
    """Rulings that arrived through a daily update in the last NEW_FOR_DAYS days."""
    store = store or get_store()
    cutoff = (datetime.now(timezone.utc) - timedelta(days=NEW_FOR_DAYS)).isoformat(timespec="seconds")
    out: set[str] = set()
    for r in store.kv_get("daily_runs", []) or []:
        if (r.get("finished") or "") >= cutoff:
            out |= set(r.get("new") or [])
    return out


def info(store: Store | None = None) -> dict:
    store = store or get_store()
    runs = store.kv_get("daily_runs", []) or []
    return {"enabled": enabled(), "at": at(), "timezone": "Europe/Zurich", "lookback_days": LOOKBACK_DAYS,
            "next_run": next_run().isoformat() if enabled() else None,
            "last_run": runs[-1] if runs else None, "runs": runs[-10:][::-1], "new_count": len(new_ids(store))}


def start_scheduler(launch) -> None:
    """launch(fn) runs fn as a background job (the API's job runner, so the UI shows its log)."""
    if not enabled():
        return

    def loop():
        while True:
            wait = (next_run() - datetime.now(TZ)).total_seconds()
            time.sleep(max(1.0, wait))
            try:
                launch(update)
            except Exception:  # noqa: BLE001  e.g. a manual run is still going
                pass
            time.sleep(61)

    threading.Thread(target=loop, daemon=True, name="daily-update").start()
