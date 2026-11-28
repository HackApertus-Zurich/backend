"""SQLite store shared by every stage. One file, no server: works on-prem and air-gapped."""
from __future__ import annotations

import json
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

from .config import settings

SCHEMA = """
CREATE TABLE IF NOT EXISTS rulings (
    case_id TEXT PRIMARY KEY,          -- e.g. 8C_691/2024
    decision_date TEXT,                -- ISO date
    publication_date TEXT,             -- ISO date (day it appeared on bger.ch)
    legal_field TEXT,
    subject TEXT,
    language TEXT,                     -- de | fr | it
    url TEXT,
    text TEXT,
    source TEXT,                       -- crawl | upload | manual
    fetched_at TEXT
);
CREATE TABLE IF NOT EXISTS triage (
    case_id TEXT PRIMARY KEY,
    score REAL,                        -- 0..100, final combined score
    tier TEXT,                         -- high | moderate | low
    reason TEXT,
    quotes TEXT,                       -- JSON list of {passage, consideration}
    topics TEXT,                       -- JSON list
    features TEXT,                     -- JSON dict
    llm_score REAL,
    prefilter_pass INTEGER,
    override_tier TEXT,                -- set by a lawyer
    override_note TEXT,
    model TEXT,
    updated_at TEXT
);
CREATE TABLE IF NOT EXISTS summaries (
    case_id TEXT PRIMARY KEY,
    summary_de TEXT,
    summary_fr TEXT,
    cited TEXT,                        -- JSON list of cited considerations / articles
    checks TEXT,                       -- JSON verification report
    verified INTEGER,
    status TEXT DEFAULT 'draft',       -- draft | approved
    model TEXT,
    updated_at TEXT
);
CREATE TABLE IF NOT EXISTS examples (
    case_id TEXT PRIMARY KEY,
    title TEXT,
    origin_lang TEXT,
    text_de TEXT,
    text_fr TEXT,
    author TEXT,
    url TEXT,
    source TEXT                        -- suva | feedback
);
CREATE TABLE IF NOT EXISTS positives (
    case_id TEXT PRIMARY KEY,
    quarter TEXT,
    created TEXT,
    raw_title TEXT
);
CREATE TABLE IF NOT EXISTS labels (
    case_id TEXT PRIMARY KEY,
    label TEXT,                        -- pos | neg (confirmed by a lawyer; Suva's list is read from positives)
    source TEXT,                       -- lawyer
    reviewer TEXT,
    reason TEXT,
    created_at TEXT
);
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS llm_cache (key TEXT PRIMARY KEY, response TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS feedback_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT, kind TEXT, case_id TEXT, detail TEXT
);

CREATE TRIGGER IF NOT EXISTS activity_ruling_added AFTER INSERT ON rulings
BEGIN
    INSERT INTO feedback_log (ts, kind, case_id, detail)
    VALUES (COALESCE(NEW.fetched_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
            'ruling_added', NEW.case_id, '{}');
END;
CREATE TRIGGER IF NOT EXISTS activity_preserve_old_arrival BEFORE UPDATE OF fetched_at ON rulings
WHEN OLD.fetched_at IS NOT NULL AND OLD.fetched_at IS NOT NEW.fetched_at
  AND NOT EXISTS (
      SELECT 1 FROM feedback_log WHERE kind = 'ruling_added' AND case_id = OLD.case_id
  )
BEGIN
    INSERT INTO feedback_log (ts, kind, case_id, detail)
    VALUES (OLD.fetched_at, 'ruling_added', OLD.case_id, '{}');
END;
CREATE TRIGGER IF NOT EXISTS activity_ruling_updated AFTER UPDATE ON rulings
WHEN OLD.text IS NOT NEW.text OR OLD.subject IS NOT NEW.subject
  OR OLD.decision_date IS NOT NEW.decision_date OR OLD.publication_date IS NOT NEW.publication_date
  OR OLD.legal_field IS NOT NEW.legal_field OR OLD.url IS NOT NEW.url
  OR OLD.language IS NOT NEW.language
BEGIN
    INSERT INTO feedback_log (ts, kind, case_id, detail)
    VALUES (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'ruling_updated', NEW.case_id, '{}');
END;
CREATE TRIGGER IF NOT EXISTS activity_triage_added AFTER INSERT ON triage
BEGIN
    INSERT INTO feedback_log (ts, kind, case_id, detail)
    VALUES (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'ruling_scored', NEW.case_id, '{}');
END;
CREATE TRIGGER IF NOT EXISTS activity_triage_updated AFTER UPDATE ON triage
WHEN OLD.score IS NOT NEW.score OR OLD.tier IS NOT NEW.tier OR OLD.reason IS NOT NEW.reason
  OR OLD.features IS NOT NEW.features
BEGIN
    INSERT INTO feedback_log (ts, kind, case_id, detail)
    VALUES (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'ruling_scored', NEW.case_id, '{}');
END;
CREATE INDEX IF NOT EXISTS activity_log_kind_case ON feedback_log (kind, case_id);
"""

_lock = threading.RLock()


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class Store:
    def __init__(self, path: Path | None = None):
        self.path = Path(path or settings.db_path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(self.path, check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        mode = settings.sqlite_journal_mode
        if mode not in ("WAL", "DELETE", "TRUNCATE", "PERSIST", "MEMORY"):
            raise ValueError(f"SQLITE_JOURNAL_MODE={mode!r} is not a valid journal mode")
        self.conn.execute(f"PRAGMA journal_mode={mode}")
        self.conn.executescript(SCHEMA)

    @contextmanager
    def tx(self):
        with _lock:
            try:
                yield self.conn
                self.conn.commit()
            except Exception:
                self.conn.rollback()
                raise

    # ---- generic helpers -------------------------------------------------
    def upsert(self, table: str, row: dict[str, Any], key: str = "case_id", *, activity: str | None = None) -> None:
        row = {k: (json.dumps(v, ensure_ascii=False) if isinstance(v, (list, dict)) else v) for k, v in row.items()}
        cols = ", ".join(row)
        qs = ", ".join("?" for _ in row)
        upd = ", ".join(f"{c}=excluded.{c}" for c in row if c != key)
        sql = f"INSERT INTO {table} ({cols}) VALUES ({qs}) ON CONFLICT({key}) DO UPDATE SET {upd}"
        with self.tx() as c:
            c.execute(sql, list(row.values()))
            if activity:
                c.execute(
                    "INSERT INTO feedback_log (ts, kind, case_id, detail) VALUES (?, ?, ?, '{}')",
                    (now(), activity, row[key]),
                )

    def get(self, table: str, case_id: str) -> dict | None:
        with _lock:
            r = self.conn.execute(f"SELECT * FROM {table} WHERE case_id=?", (case_id,)).fetchone()
        return _decode(dict(r)) if r else None

    def all(self, table: str, where: str = "", params: Iterable = (), cols: str = "*") -> list[dict]:
        sql = f"SELECT {cols} FROM {table}" + (f" WHERE {where}" if where else "")
        with _lock:
            rows = self.conn.execute(sql, tuple(params)).fetchall()
        return [_decode(dict(r)) for r in rows]

    def kv_get(self, key: str, default: Any = None) -> Any:
        with _lock:
            r = self.conn.execute("SELECT value FROM kv WHERE key=?", (key,)).fetchone()
        return json.loads(r[0]) if r else default

    def kv_set(self, key: str, value: Any) -> None:
        with self.tx() as c:
            c.execute(
                "INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                (key, json.dumps(value, ensure_ascii=False)),
            )

    def log(self, kind: str, case_id: str | None, detail: Any) -> None:
        with self.tx() as c:
            c.execute(
                "INSERT INTO feedback_log (ts, kind, case_id, detail) VALUES (?, ?, ?, ?)",
                (now(), kind, case_id, json.dumps(detail, ensure_ascii=False)),
            )

    def rulings_between(self, start: str, end: str, cols: str = "*") -> list[dict]:
        col = settings.window_by if settings.window_by in ("decision_date", "publication_date") else "decision_date"
        return self.all("rulings", f"{col} >= ? AND {col} <= ?", (start, end), cols=cols)


JSON_COLS = {"quotes", "topics", "features", "cited", "checks"}


def _decode(row: dict) -> dict:
    for k in JSON_COLS & row.keys():
        if row[k]:
            try:
                row[k] = json.loads(row[k])
            except (TypeError, json.JSONDecodeError):
                pass
    return row


_store: Store | None = None


SEED_DB = Path(__file__).resolve().parents[2] / "data" / "seed" / "urteilsradar.sqlite.gz"


def _env_on(name: str, default: str = "0") -> bool:
    import os
    return os.environ.get(name, default).strip().lower() in ("1", "true", "yes", "on")


def _seed_sha() -> str:
    import hashlib
    h = hashlib.sha256()
    with open(SEED_DB, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def _marker(target: Path) -> Path:
    """Next to the database: the sha256 of the data snapshot it was restored from."""
    return target.with_name(target.name + ".seed-sha256")


def _read_marker(target: Path) -> str:
    m = _marker(target)
    return m.read_text(encoding="utf-8").strip() if m.exists() else ""


def restore_seed_db() -> bool:
    """First start: unpack the bundled data snapshot (rulings Q4 2025 to Q2 2026, scores, summaries,
    model-call cache) so the app shows real results without crawling or a model key. SEED_DB=0 skips it.

    SEED_AUTO_REPLACE=1 (set by the Azure deploy): when the bundled snapshot differs from the one the
    database was restored from (a teammate pushed a new data/seed/), the current database is kept as
    urteilsradar.sqlite.bak-<UTC time> and the new snapshot is unpacked in its place."""
    import gzip
    import os
    import shutil

    target = settings.db_path
    if not SEED_DB.exists() or not _env_on("SEED_DB", "1"):
        return False
    sha = _seed_sha()
    if target.exists():
        if not _env_on("SEED_AUTO_REPLACE") or _read_marker(target) == sha:
            return False
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        bak = target.with_name(f"{target.name}.bak-{stamp}")
        os.replace(target, bak)
        for suffix in ("-journal", "-wal", "-shm"):
            Path(str(target) + suffix).unlink(missing_ok=True)
        print(f"new data snapshot {sha[:12]}: previous database kept as {bak.name}", flush=True)
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_suffix(".sqlite.part")
    with gzip.open(SEED_DB, "rb") as src, open(tmp, "wb") as dst:
        shutil.copyfileobj(src, dst, 1 << 20)
    tmp.replace(target)
    _marker(target).write_text(sha + "\n", encoding="utf-8")
    print(f"restored data snapshot {SEED_DB.name} ({sha[:12]}) -> {target}", flush=True)
    return True


# ---- working copy on local disk -------------------------------------------------------------------
# SQLite on a network share (Azure Files) is very slow for full-table reads: one /api/kpi call took
# 50-80 s on the 120 MB snapshot and held the store lock, so every other request queued behind it.
# LOCAL_DB_DIR=/some/local/dir: copy the database there on start, work on the copy, and write it back
# to DATA_DIR every DB_SYNC_SECONDS (default 60) when something changed, and on exit.

def _working_copy(target: Path) -> Path:
    import os
    import shutil

    local_dir = os.environ.get("LOCAL_DB_DIR", "").strip()
    if not local_dir:
        return target
    local = Path(local_dir) / target.name
    local.parent.mkdir(parents=True, exist_ok=True)
    for suffix in ("", "-journal", "-wal", "-shm"):
        Path(str(local) + suffix).unlink(missing_ok=True)
    if target.exists():
        tmp = local.with_name(local.name + ".part")
        shutil.copyfile(target, tmp)
        tmp.replace(local)
    print(f"database working copy: {target} -> {local}", flush=True)
    return local


def sync_to_share(store: Store, force: bool = False) -> bool:
    """Write the local working copy back to DATA_DIR (atomic replace). Skipped when another container has
    since restored a different snapshot there (redeploy overlap), so old data never overwrites new."""
    import os
    import shutil

    target = settings.db_path
    if store.path == target:
        return False
    if _read_marker(target) != store.seed_marker:
        print("database sync skipped: a different data snapshot was restored meanwhile", flush=True)
        return False
    snap = store.path.with_name(store.path.name + ".sync")
    with _lock:
        changes = store.conn.total_changes
        if changes == store.synced_changes and not force:
            return False
        dst = sqlite3.connect(snap)
        try:
            store.conn.backup(dst)
        finally:
            dst.close()
        store.synced_changes = changes
    part = target.with_name(target.name + ".part")
    shutil.copyfile(snap, part)
    os.replace(part, target)
    snap.unlink(missing_ok=True)
    return True


def _start_sync(store: Store) -> None:
    import atexit
    import os
    import time

    every = max(10, int(os.environ.get("DB_SYNC_SECONDS", "60") or 60))

    def safe_sync():
        try:
            sync_to_share(store)
        except Exception as e:  # noqa: BLE001  keep serving; the next round retries
            print(f"database sync failed: {e}", flush=True)

    def loop():
        while True:
            time.sleep(every)
            safe_sync()

    threading.Thread(target=loop, daemon=True, name="db-sync").start()
    atexit.register(safe_sync)


def get_store() -> Store:
    global _store
    if _store is None:
        restore_seed_db()
        target = settings.db_path
        path = _working_copy(target)
        _store = Store(path)
        _store.seed_marker = _read_marker(target)
        _store.synced_changes = _store.conn.total_changes
        if path != target:
            _start_sync(_store)
    return _store
