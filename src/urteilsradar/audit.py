"""Per-ruling audit record: everything needed to explain or reproduce how a ruling was scored and summarised."""
from __future__ import annotations

import hashlib
import json

from . import prompts
from .config import REPO_ROOT, settings
from .store import Store, get_store, now

# Written automatically, not by a reviewer: store.py triggers and summarise.py (activity=...)
SYSTEM_ACTIVITY_KINDS = frozenset({"ruling_added", "ruling_updated", "ruling_scored", "summary_generated"})


def _sha(text: str | None) -> str | None:
    return hashlib.sha256(text.encode("utf-8")).hexdigest() if text else None


def prompt_versions(store: Store) -> dict:
    """Content hash per prompt file (override in the UI or file on disk) plus the latest changelog entry."""
    out = {name: {"sha256": _sha(prompts.load(name, store)), "overridden_in_ui": bool(store.kv_get(f"prompt:{name}"))}
           for name in prompts.EDITABLE}
    try:
        log = json.loads((REPO_ROOT / "docs" / "prompt_changelog.json").read_text(encoding="utf-8"))
        rel = [e for e in log if str(e.get("area", "")).lower().startswith("relev")]
        out["changelog_latest_relevance"] = (rel or log)[-1].get("version") if log else None
    except (OSError, json.JSONDecodeError):
        out["changelog_latest_relevance"] = None
    return out


def record(case_id: str, store: Store | None = None) -> dict | None:
    from .triage import effective_tier, thresholds, weights

    st = store or get_store()
    r = st.get("rulings", case_id)
    if not r:
        return None
    t = st.get("triage", case_id) or {}
    s = st.get("summaries", case_id) or {}
    f = t.get("features") or {}
    # feedback_log also holds automatic activity events (store triggers, summary runs); only people's actions count here
    actions = [{"ts": e["ts"], "kind": e["kind"], "detail": e["detail"]}
               for e in st.all("feedback_log", "case_id=?", (case_id,))
               if e["kind"] not in SYSTEM_ACTIVITY_KINDS]
    for a in actions:
        try:
            a["detail"] = json.loads(a["detail"])
        except (TypeError, json.JSONDecodeError):
            pass
    return {
        "case_id": case_id,
        "generated_at": now(),
        "data": {"source": r.get("source"), "url": r.get("url"), "fetched_at": r.get("fetched_at"),
                 "decision_date": r.get("decision_date"), "publication_date": r.get("publication_date"),
                 "text_sha256": _sha(r.get("text")), "text_chars": len(r.get("text") or ""), "window_by": settings.window_by},
        "gate": {"passed": bool(t.get("prefilter_pass")), "passed_before_iv_widening": f.get("gate_narrow"),
                 "chamber": f.get("chamber"), "suva_party": f.get("suva_party"), "uvg_articles": f.get("uvg_articles"),
                 "field_hit": f.get("field_hit"), "iv_field": f.get("iv_field"), "keyword_score": f.get("keyword_score"),
                 "top_keywords": f.get("top_keywords")},
        "scoring": {"model": t.get("model"), "llm_overall": f.get("llm_overall"), "topic_fit": f.get("topic_fit"),
                    "guidance": f.get("guidance"), "llm_score": t.get("llm_score"), "rule_score": f.get("feature_score"),
                    "similarity_score": f.get("sim_score"), "weights": weights(st), "thresholds": thresholds(st),
                    "score": t.get("score"), "tier": t.get("tier"), "effective_tier": effective_tier(t) if t else None,
                    "override_tier": t.get("override_tier"), "override_note": t.get("override_note"),
                    "reason_de": t.get("reason"), "reason_fr": f.get("reason_fr"), "quotes_verified": t.get("quotes"),
                    "scored_at": t.get("updated_at")},
        "summary": {"status": s.get("status"), "model": s.get("model"), "verified": s.get("verified"),
                    "checks": s.get("checks"), "sha256_de": _sha(s.get("summary_de")), "sha256_fr": _sha(s.get("summary_fr")),
                    "updated_at": s.get("updated_at")} if s else None,
        "prompts": prompt_versions(st),
        "runtime": {"llm_name": settings.llm_name, "triage_model": settings.triage_model,
                    "llm_host": settings.llm_base_url.split("/")[2] if "://" in settings.llm_base_url else None},
        "reviewer_actions": actions,
    }
