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
    def upsert(self, table: str, row: dict[str, Any], key: str = "case_id") -> None:
        row = {k: (json.dumps(v, ensure_ascii=False) if isinstance(v, (list, dict)) else v) for k, v in row.items()}
        cols = ", ".join(row)
        qs = ", ".join("?" for _ in row)
        upd = ", ".join(f"{c}=excluded.{c}" for c in row if c != key)
        sql = f"INSERT INTO {table} ({cols}) VALUES ({qs}) ON CONFLICT({key}) DO UPDATE SET {upd}"
        with self.tx() as c:
            c.execute(sql, list(row.values()))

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


def restore_seed_db() -> bool:
    """First start: unpack the bundled data snapshot (rulings Q4 2025 to Q2 2026, scores, summaries,
    model-call cache) so the app shows real results without crawling or a model key. SEED_DB=0 skips it."""
    import gzip
    import os
    import shutil

    target = settings.db_path
    if target.exists() or os.environ.get("SEED_DB", "1").strip() in ("0", "false", "no") or not SEED_DB.exists():
        return False
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_suffix(".sqlite.part")
    with gzip.open(SEED_DB, "rb") as src, open(tmp, "wb") as dst:
        shutil.copyfileobj(src, dst, 1 << 20)
    tmp.replace(target)
    print(f"restored data snapshot {SEED_DB.name} -> {target}", flush=True)
    return True


def get_store() -> Store:
    global _store
    if _store is None:
        restore_seed_db()
        _store = Store()
    return _store
