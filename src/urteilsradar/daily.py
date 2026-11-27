"""Daily update: fetch newly published rulings, score them, summarise the relevant ones, remember what is new.

The window is counted by PUBLICATION date, not decision date: the court publishes a ruling on average about three
weeks after the decision, so "rulings decided yesterday" would miss almost everything. By default each run looks at
rulings published since the last successful run (with one day of overlap), so a day the server was off is caught up
automatically; alternatively a fixed number of days. Rulings already stored are never fetched or scored again.

All settings can be changed in the app (Relevance & style > Daily update) and are stored in the database (kv
"daily_settings"); the environment variables only give the defaults. A small scheduler thread inside the web server
runs the update at the configured time (Zurich); `python -m urteilsradar daily` does the same from cron.
"""
from __future__ import annotations

import os
import re
import threading
import time
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from . import summarise, triage
from .config import settings
from .store import Store, get_store, now

TZ = ZoneInfo("Europe/Zurich")
MAX_DECISION_AGE_DAYS = 365  # a ruling published today was decided at most this long ago (decision-date window)
TIERS = ("high", "moderate")


def _env_on(name: str, default: str) -> bool:
    return os.environ.get(name, default).lower() not in ("0", "false", "no", "off")


def defaults() -> dict:
    days = os.environ.get("DAILY_LOOKBACK_DAYS")
    return {"enabled": _env_on("DAILY_UPDATE", "1"), "at": os.environ.get("DAILY_UPDATE_AT", "06:30"),
            "lookback_mode": "days" if days else "since_last", "lookback_days": int(days or 1),
            "summarise_tiers": ["high"], "new_for_days": 7}


def config(store: Store | None = None) -> dict:
    store = store or get_store()
    return {**defaults(), **(store.kv_get("daily_settings", {}) or {})}


def validate(cfg: dict) -> dict:
    """Clean a settings dict from the UI; raises ValueError on bad input."""
    out = {}
    if "enabled" in cfg:
        out["enabled"] = bool(cfg["enabled"])
    if "at" in cfg:
        if not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", str(cfg["at"])):
            raise ValueError("Time must be HH:MM")
        out["at"] = cfg["at"]
    if "lookback_mode" in cfg:
        if cfg["lookback_mode"] not in ("since_last", "days"):
            raise ValueError("lookback_mode must be since_last or days")
        out["lookback_mode"] = cfg["lookback_mode"]
    if "lookback_days" in cfg:
        n = int(cfg["lookback_days"])
        if not 1 <= n <= 365:
            raise ValueError("Look back must be 1 to 365 days")
        out["lookback_days"] = n
    if "summarise_tiers" in cfg:
        out["summarise_tiers"] = [t for t in TIERS if t in (cfg["summarise_tiers"] or [])]
    if "new_for_days" in cfg:
        n = int(cfg["new_for_days"])
        if not 1 <= n <= 60:
            raise ValueError("NEW marker must last 1 to 60 days")
        out["new_for_days"] = n
    return out


def save_config(changes: dict, user: str = "", store: Store | None = None) -> dict:
    store = store or get_store()
    clean = validate(changes)
    old = config(store)
    new = {**(store.kv_get("daily_settings", {}) or {}), **clean}
    store.kv_set("daily_settings", new)
    diff = {k: v for k, v in clean.items() if old.get(k) != v}
    if diff:
        store.log("daily_settings", None, {"user": (user or "").strip() or "unknown", "changed": diff})
    return config(store)


def enabled(store: Store | None = None) -> bool:
    return config(store)["enabled"]


def at(store: Store | None = None) -> str:
    return config(store)["at"]


def next_run(after: datetime | None = None, at_time: str | None = None) -> datetime:
    after = after or datetime.now(TZ)
    h, m = (int(x) for x in (at_time or at()).split(":"))
    t = after.replace(hour=h, minute=m, second=0, microsecond=0)
    return t if t > after else t + timedelta(days=1)


def _last_ok_day(store: Store) -> date | None:
    for r in reversed(store.kv_get("daily_runs", []) or []):
        if not r.get("error") and r.get("started"):
            ts = datetime.fromisoformat(r["started"].replace("Z", "+00:00"))
            if ts.tzinfo is None:
                ts = ts.replace(tzinfo=timezone.utc)
            return ts.astimezone(TZ).date()
    return None


def published_since(cfg: dict, store: Store, today: date) -> date:
    """First publication day the run looks at."""
    if cfg["lookback_mode"] == "days":
        return today - timedelta(days=cfg["lookback_days"])
    last = _last_ok_day(store)
    # one day of overlap: a ruling indexed late on the day of the last run is not lost; stored ones are skipped anyway
    return (last - timedelta(days=1)) if last else today - timedelta(days=1)


def _crawl(start: str, end: str, store: Store, log, published_since: str | None = None) -> None:
    if settings.crawl_source == "entscheidsuche":
        from . import entscheidsuche
        entscheidsuche.crawl(start, end, store=store, log=log, published_since=published_since)
    else:
        from . import crawler
        crawler.crawl(start, end, store=store, log=log)


def update(store: Store | None = None, today: date | None = None, summarise_tiers=None, log=print,
           trigger: str = "scheduled", user: str = "", lookback_days: int | None = None) -> dict:
    store = store or get_store()
    cfg = config(store)
    if lookback_days:
        cfg = {**cfg, "lookback_mode": "days", "lookback_days": int(lookback_days)}
    tiers = tuple(summarise_tiers if summarise_tiers is not None else cfg["summarise_tiers"])
    today = today or datetime.now(TZ).date()
    since = published_since(cfg, store, today)
    # decision-date window wide enough for anything published since `since`; the publication filter does the rest
    start = (since - timedelta(days=MAX_DECISION_AGE_DAYS if settings.crawl_source == "entscheidsuche" else 60)).isoformat()
    end = today.isoformat()
    run = {"started": now(), "trigger": trigger, "user": user or None, "since": since.isoformat(), "window": [start, end],
           "lookback": "since last run" if cfg["lookback_mode"] == "since_last" else f"last {cfg['lookback_days']} days",
           "new": [], "high": [], "moderate": [], "summarised": [], "error": None}
    log(f"Daily update: rulings published since {since} ({run['lookback']})")
    try:
        before = {r["case_id"] for r in store.all("rulings", cols="case_id")}
        _crawl(start, end, store, log, published_since=since.isoformat())
        new = [r["case_id"] for r in store.all("rulings", cols="case_id, text")
               if r["case_id"] not in before and r.get("text")]
        run["new"] = sorted(new)
        log(f"  {len(new)} new rulings")
        if new:
            triage.run(case_ids=new, store=store, use_llm=True, log=log)
            tier_of = {t["case_id"]: triage.effective_tier(t) for t in (store.get("triage", c) for c in new) if t}
            run["high"] = sorted(c for c, t in tier_of.items() if t == "high")
            run["moderate"] = sorted(c for c, t in tier_of.items() if t == "moderate")
            todo = [c for c, t in tier_of.items() if t in tiers]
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
    """Rulings that arrived through a daily update in the last new_for_days days."""
    store = store or get_store()
    cutoff = (datetime.now(timezone.utc) - timedelta(days=config(store)["new_for_days"])).isoformat(timespec="seconds")
    out: set[str] = set()
    for r in store.kv_get("daily_runs", []) or []:
        if (r.get("finished") or "") >= cutoff:
            out |= set(r.get("new") or [])
    return out


def info(store: Store | None = None) -> dict:
    store = store or get_store()
    cfg = config(store)
    runs = store.kv_get("daily_runs", []) or []
    today = datetime.now(TZ).date()
    return {"settings": cfg, "enabled": cfg["enabled"], "at": cfg["at"], "timezone": "Europe/Zurich",
            "lookback_days": cfg["lookback_days"], "lookback_mode": cfg["lookback_mode"],
            "next_since": published_since(cfg, store, today).isoformat(),
            "next_run": next_run(at_time=cfg["at"]).isoformat() if cfg["enabled"] else None,
            "last_run": runs[-1] if runs else None, "runs": runs[-10:][::-1], "new_count": len(new_ids(store))}


def start_scheduler(launch, store: Store | None = None) -> None:
    """launch(fn) runs fn as a background job (the API's job runner, so the UI shows its log).

    Settings are re-read every 30 seconds, so switching the update off or changing the time in the app takes effect
    without a restart. A run fires when the clock passes the configured time."""

    def loop():
        last = datetime.now(TZ)
        while True:
            time.sleep(30)
            cur = datetime.now(TZ)
            try:
                cfg = config(store)
                if cfg["enabled"] and next_run(last, cfg["at"]) <= cur:
                    launch(update)
            except Exception:  # noqa: BLE001  e.g. a manual run is still going
                pass
            last = cur

    threading.Thread(target=loop, daemon=True, name="daily-update").start()
