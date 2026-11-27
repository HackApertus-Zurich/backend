"""Bonus: lawyers redefine relevance, customise summaries, and the system learns from every change."""
from __future__ import annotations

from .store import Store, get_store, now


def save_summary(case_id: str, summary_de: str | None, summary_fr: str | None, approve: bool, store: Store | None = None) -> dict:
    store = store or get_store()
    prev = store.get("summaries", case_id) or {"case_id": case_id}
    row = {"case_id": case_id, "updated_at": now()}
    changed = {}
    if summary_de is not None and summary_de != prev.get("summary_de"):
        row["summary_de"] = summary_de
        changed["de"] = True
    if summary_fr is not None and summary_fr != prev.get("summary_fr"):
        row["summary_fr"] = summary_fr
        changed["fr"] = True
    if approve:
        row["status"] = "approved"
    store.upsert("summaries", row)
    cur = store.get("summaries", case_id)
    if approve:
        # Approved summaries become style examples for future rulings ("learn from changes")
        ruling = store.get("rulings", case_id) or {}
        store.upsert("examples", {
            "case_id": case_id,
            "title": f"{case_id} (von Suva bestätigt)",
            "origin_lang": ruling.get("language") or "de",
            "text_de": cur.get("summary_de") or "",
            "text_fr": cur.get("summary_fr") or "",
            "author": "Suva (Feedback)",
            "url": ruling.get("url") or "",
            "source": "feedback",
        })
    store.log("summary_edit" if changed else "summary_approve", case_id, {"changed": changed, "approved": approve})
    return cur


def override_relevance(case_id: str, tier: str | None, note: str = "", store: Store | None = None) -> dict:
    store = store or get_store()
    if tier not in (None, "", "high", "moderate", "low"):
        raise ValueError("tier must be high, moderate or low")
    store.upsert("triage", {"case_id": case_id, "override_tier": tier or None, "override_note": note})
    if tier and note:
        tri = store.get("triage", case_id) or {}
        topics = ", ".join((tri.get("topics") or [])[:3])
        notes = store.kv_get("relevance_notes", []) or []
        notes.append(f"{case_id} ({topics}) ist für die Suva '{tier}': {note}")
        store.kv_set("relevance_notes", notes[-50:])
    store.log("relevance_override", case_id, {"tier": tier, "note": note})
    return store.get("triage", case_id)


def history(store: Store | None = None, limit: int = 100) -> list[dict]:
    store = store or get_store()
    rows = store.conn.execute("SELECT * FROM feedback_log ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
    return [dict(r) for r in rows]
