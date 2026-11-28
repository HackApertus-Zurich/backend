"""Bonus: lawyers redefine relevance, customise summaries, and the system learns from every change."""
from __future__ import annotations

import json

from .store import Store, get_store, now


def save_summary(case_id: str, summary_de: str | None, summary_fr: str | None, approve: bool, store: Store | None = None,
                 user: str = "", comment: str = "") -> dict:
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
    store.log("summary_edit" if changed else "summary_approve", case_id,
              {"changed": changed, "approved": approve, "user": user, "comment": comment})
    return cur


def override_relevance(case_id: str, tier: str | None, note: str = "", store: Store | None = None, user: str = "") -> dict:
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
    # A re-tier with a reason is an explicit label: low = confirmed negative, high = confirmed positive.
    if tier in ("high", "low") and (note or "").strip():
        store.upsert("labels", {"case_id": case_id, "label": "pos" if tier == "high" else "neg", "source": "lawyer",
                                "reviewer": user, "reason": note.strip(), "created_at": now()})
    elif not tier:
        with store.tx() as c:
            c.execute("DELETE FROM labels WHERE case_id=? AND source='lawyer'", (case_id,))
    prev = (store.get("triage", case_id) or {}).get("tier")
    store.log("relevance_override", case_id, {"tier": tier, "note": note, "comment": note, "user": user, "model_tier": prev})
    return store.get("triage", case_id)


def labels(store: Store | None = None) -> list[dict]:
    """All labels: Suva's list (pos, source suva_list) plus lawyer-confirmed pos/neg from the UI.
    A lawyer label wins over the list for the same ruling (e.g. a listed ruling judged not relevant)."""
    store = store or get_store()
    out = {r["case_id"]: {"case_id": r["case_id"], "label": "pos", "source": "suva_list", "reviewer": "", "reason": r.get("quarter") or "",
                          "created_at": r.get("created")} for r in store.all("positives")}
    for r in store.all("labels"):
        out[r["case_id"]] = r
    return sorted(out.values(), key=lambda r: r["case_id"])


def review(case_id: str, user: str, verdict: str, comment: str = "", tier: str | None = None, store: Store | None = None) -> dict:
    """Second-lawyer review (four-eyes): an independent agree/disagree on tier and summary, with a comment."""
    store = store or get_store()
    if not (user or "").strip():
        raise ValueError("Reviewer name is missing")
    if verdict not in ("agree", "disagree"):
        raise ValueError("verdict must be agree or disagree")
    store.log("review", case_id, {"user": user.strip(), "verdict": verdict, "comment": comment, "tier": tier})
    return {"ok": True}


def history(store: Store | None = None, limit: int = 100, case_id: str | None = None) -> list[dict]:
    store = store or get_store()
    with store.tx() as c:
        if case_id:
            rows = c.execute("SELECT * FROM feedback_log WHERE case_id = ? ORDER BY id DESC LIMIT ?", (case_id, limit)).fetchall()
        else:
            rows = c.execute("SELECT * FROM feedback_log ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
    out = []
    for r in rows:
        d = dict(r)
        try:
            d["detail"] = json.loads(d.get("detail") or "{}")
        except ValueError:
            pass
        out.append(d)
    return out
