"""FastAPI backend + static frontend. Start with: python -m urteilsradar serve"""
from __future__ import annotations

import threading
from pathlib import Path

from fastapi.middleware.gzip import GZipMiddleware
from fastapi import FastAPI, HTTPException, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import crawler, daily, evaluate, examples, explain, export, feedback, llm, prompts, summarise, triage
from .config import REPO_ROOT, settings
from .store import get_store

app = FastAPI(title="Urteilsradar", version="0.1.0")
app.add_middleware(GZipMiddleware, minimum_size=1000)
_jobs: dict[str, dict] = {}


@app.on_event("startup")
def _startup():
    s = get_store()
    if not s.all("examples"):
        examples.load_examples(s)
        examples.load_positives(s)
    daily.start_scheduler(lambda fn: _bg("daily", fn))


def _bg(name: str, fn, *args, **kw):
    if _jobs.get(name, {}).get("running"):
        raise HTTPException(409, f"{name} is already running")
    log: list[str] = []
    _jobs[name] = {"running": True, "log": log}

    def go():
        try:
            fn(*args, log=log.append, **kw)
        except Exception as e:  # noqa: BLE001
            log.append(f"ERROR: {e}")
        finally:
            _jobs[name]["running"] = False

    threading.Thread(target=go, daemon=True).start()
    return {"started": name}


# ---------- read ----------
@app.get("/api/status")
def status():
    s = get_store()
    c = lambda t: s.conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
    return {
        "model": settings.llm_name, "triage_model": settings.triage_model, "mock": settings.llm_mock,
        "rulings": c("rulings"), "scored": c("triage"), "summaries": c("summaries"), "examples": c("examples"),
        "jobs": {k: {"running": v["running"], "log": v["log"][-12:]} for k, v in _jobs.items()},
        "backtest": s.kv_get("last_backtest"), "summary_eval": s.kv_get("last_summary_eval"),
    }


@app.get("/api/health")
def health():
    return llm.health()


@app.get("/api/rulings")
def rulings(start: str | None = None, end: str | None = None):
    s = get_store()
    summ = {x["case_id"]: x for x in s.all("summaries", cols="case_id, status, verified")}
    positives = examples.positive_ids(s)
    th = triage.thresholds(s)
    rv = explain.reviews(s)
    fresh = daily.new_ids(s)
    out = []
    for r in export.ranked(s, start, end, light=True):
        sm = summ.get(r["case_id"]) or {}
        out.append({
            "case_id": r["case_id"], "decision_date": r.get("decision_date"), "publication_date": r.get("publication_date"),
            "legal_field": r.get("legal_field"), "subject": r.get("subject"), "language": r.get("language"), "url": r.get("url"),
            "score": r.get("score"), "tier": r["effective_tier"], "model_tier": r.get("tier"), "override": bool(r.get("override_tier")),
            "reason": r.get("reason"), "topics": r.get("topics") or [], "suva_party": (r.get("features") or {}).get("suva_party"),
            "summary_status": sm.get("status") if sm else None, "verified": sm.get("verified") if sm else None,
            "is_known_positive": r["case_id"] in positives,
            "confidence": (conf := explain.confidence(r, th))["value"], "edge": conf["edge"],
            "verified_by": len(set((rv.get(r["case_id"]) or {}).get("approved_by", [])) | set((rv.get(r["case_id"]) or {}).get("agree", []))),
            "disputed": bool((rv.get(r["case_id"]) or {}).get("disputed")),
            "is_new": r["case_id"] in fresh,
        })
    return out


@app.get("/api/rulings/{chamber}/{rest:path}")
def ruling(chamber: str, rest: str):
    cid = f"{chamber}/{rest}"
    s = get_store()
    r = s.get("rulings", cid)
    if not r:
        raise HTTPException(404, f"{cid} not found")
    return {"ruling": r, "triage": s.get("triage", cid), "summary": s.get("summaries", cid),
            "suva_example": s.get("examples", cid)}


@app.get("/api/audit/{chamber}/{rest:path}")
def audit_record(chamber: str, rest: str):
    """Download the audit record of one ruling (data hash, gate, scores, prompt + model versions, reviewer actions)."""
    from fastapi.responses import JSONResponse

    from . import audit

    cid = f"{chamber}/{rest}"
    rec = audit.record(cid, get_store())
    if not rec:
        raise HTTPException(404, f"{cid} not found")
    fname = "audit_" + cid.replace("/", "_") + ".json"
    return JSONResponse(rec, headers={"Content-Disposition": f'attachment; filename="{fname}"'})


# ---------- actions ----------
class AddRuling(BaseModel):
    case_id: str | None = None
    decision_date: str | None = None
    url: str | None = None
    text: str | None = None
    summarise: bool = True


@app.post("/api/rulings")
def add_ruling(body: AddRuling):
    s = get_store()
    try:
        if body.text:
            r = crawler.import_text(body.text, body.case_id, s, source="manual")
        else:
            r = crawler.fetch_one(body.case_id or "", body.decision_date, body.url, s)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(400, str(e))
    t = triage.score_ruling(s.get("rulings", r["case_id"]), s)
    sm = summarise.summarise(r["case_id"], s) if body.summarise else None
    return {"case_id": r["case_id"], "triage": t, "summary": sm}


@app.post("/api/rulings/upload")
async def upload(file: UploadFile, case_id: str | None = None):
    raw = (await file.read()).decode("utf-8", errors="replace")
    text = crawler.extract_text(raw) if file.filename.lower().endswith((".html", ".htm")) else raw
    s = get_store()
    r = crawler.import_text(text, case_id, s, source="upload")
    t = triage.score_ruling(s.get("rulings", r["case_id"]), s)
    return {"case_id": r["case_id"], "triage": t}


class SummariseReq(BaseModel):
    instruction: str = ""
    langs: list[str] = ["de", "fr"]


@app.post("/api/summarise/{chamber}/{rest:path}")
def do_summarise(chamber: str, rest: str, body: SummariseReq):
    try:
        return summarise.summarise(f"{chamber}/{rest}", get_store(), tuple(body.langs), body.instruction)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(400, str(e))


class SaveSummary(BaseModel):
    summary_de: str | None = None
    summary_fr: str | None = None
    approve: bool = False
    user: str = ""
    comment: str = ""


@app.put("/api/summary/{chamber}/{rest:path}")
def save_summary(chamber: str, rest: str, body: SaveSummary):
    return feedback.save_summary(f"{chamber}/{rest}", body.summary_de, body.summary_fr, body.approve, user=body.user, comment=body.comment)


class Override(BaseModel):
    tier: str | None = None
    note: str = ""
    user: str = ""


@app.put("/api/triage/{chamber}/{rest:path}")
def override(chamber: str, rest: str, body: Override):
    try:
        return feedback.override_relevance(f"{chamber}/{rest}", body.tier, body.note, user=body.user)
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.get("/api/queue")
def review_queue(start: str = "2026-04-01", end: str = "2026-06-30", n_uncertain: int = 20, low_share: float = 0.02):
    """Active-learning queue: high tier + most uncertain + seeded random sample of the low tier, with counts per source."""
    from . import queue

    return queue.build(start, end, get_store(), n_uncertain=n_uncertain, low_share=low_share)


@app.get("/api/miss-rate")
def miss_rate(start: str = "2026-04-01", end: str = "2026-06-30"):
    """Estimated relevant rulings left in the low tier, from labels on the random low-tier sample."""
    from . import queue

    return queue.miss_rate(start, end, get_store())


@app.get("/api/labels")
def get_labels():
    """Positive and confirmed-negative labels (Suva list + lawyer decisions) with counts per label and source."""
    from collections import Counter

    rows = feedback.labels(get_store())
    return {"counts": {f"{k[0]}/{k[1]}": n for k, n in Counter((r["label"], r["source"]) for r in rows).items()}, "labels": rows}


class Review(BaseModel):
    user: str
    verdict: str
    comment: str = ""
    tier: str | None = None


@app.post("/api/review/{chamber}/{rest:path}")
def do_review(chamber: str, rest: str, body: Review):
    try:
        return feedback.review(f"{chamber}/{rest}", body.user, body.verdict, body.comment, body.tier)
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.get("/api/explain/{chamber}/{rest:path}")
def do_explain(chamber: str, rest: str):
    cid = f"{chamber}/{rest}"
    s = get_store()
    t = s.get("triage", cid)
    if not t:
        raise HTTPException(404, f"{cid} not scored")
    return {**explain.breakdown(t, s), "review": explain.reviews(s, cid).get(cid), "history": feedback.history(s, 100, cid)}


class Preview(BaseModel):
    weights: dict | None = None
    thresholds: dict | None = None


@app.post("/api/preview")
def do_preview(b: Preview):
    return explain.preview(b.weights or {}, b.thresholds or {})


@app.get("/api/kpi")
def do_kpi(start: str = "2026-04-01", end: str = "2026-06-30"):
    return explain.kpis(start, end)


class Window(BaseModel):
    start: str = "2026-04-01"
    end: str = "2026-06-30"
    top: int = 30
    use_llm: bool = True


@app.post("/api/jobs/crawl")
def job_crawl(w: Window):
    return _bg("crawl", daily._crawl, w.start, w.end, get_store())


class DailyRun(BaseModel):
    user: str | None = None
    lookback_days: int | None = None


@app.post("/api/jobs/daily")
def job_daily(b: DailyRun | None = None):
    b = b or DailyRun()
    return _bg("daily", daily.update, trigger="manual", user=(b.user or "").strip(), lookback_days=b.lookback_days)


class DailySettings(BaseModel):
    enabled: bool | None = None
    at: str | None = None
    lookback_mode: str | None = None
    lookback_days: int | None = None
    summarise_tiers: list[str] | None = None
    new_for_days: int | None = None
    user: str | None = None


@app.put("/api/daily/settings")
def put_daily_settings(b: DailySettings):
    body = {k: v for k, v in b.model_dump().items() if v is not None and k != "user"}
    try:
        cfg = daily.save_config(body, b.user or "", get_store())
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {"ok": True, "settings": cfg, **daily.info(get_store())}


@app.get("/api/daily")
def daily_info():
    return daily.info(get_store())


@app.post("/api/jobs/triage")
def job_triage(w: Window):
    return _bg("triage", triage.run, start=w.start, end=w.end, use_llm=w.use_llm)


@app.post("/api/jobs/summarise")
def job_summarise(w: Window):
    ids = [r["case_id"] for r in export.ranked(get_store(), w.start, w.end, light=True) if r["effective_tier"] == "high"][: w.top]
    return _bg("summarise", summarise.run, ids)


@app.post("/api/jobs/backtest")
def job_backtest(w: Window):
    def go(log):
        triage.run(start=w.start, end=w.end, use_llm=w.use_llm, log=log)
        r = evaluate.backtest(w.start, w.end)
        log(f"recall {r['tier_high']['recall']}  F2 {r['tier_high']['f2']}  best cutoff {r['best_cutoff']}")
    return _bg("backtest", go)


@app.get("/api/export")
def do_export(start: str = "2026-04-01", end: str = "2026-06-30"):
    return export.export_all(start, end)


@app.get("/api/hits", response_class=PlainTextResponse)
def hits(start: str = "2026-04-01", end: str = "2026-06-30", include_moderate: bool = False):
    return ", ".join(export.hit_list(get_store(), start, end, include_moderate))


@app.get("/api/export/summary/{chamber}/{rest:path}", response_class=HTMLResponse)
def export_summary(chamber: str, rest: str):
    s = get_store()
    cid = f"{chamber}/{rest}"
    r, sm = s.get("rulings", cid), s.get("summaries", cid)
    if not r or not sm:
        raise HTTPException(404, "no summary yet")
    return export.summary_html(r, sm)


# ---------- settings (redefine relevance, customise summaries) ----------
@app.get("/api/settings")
def get_settings():
    s = get_store()
    return {
        "thresholds": triage.thresholds(s), "weights": triage.weights(s),
        "custom_keywords": s.kv_get("custom_keywords", {}), "relevance_notes": s.kv_get("relevance_notes", []),
        "style_note_de": s.kv_get("style_note_de", ""), "style_note_fr": s.kv_get("style_note_fr", ""),
        "prompts": {n: prompts.load(n, s) for n in prompts.EDITABLE},
        "history": feedback.history(s, 50),
    }


class SettingsBody(BaseModel):
    thresholds: dict | None = None
    weights: dict | None = None
    custom_keywords: dict | None = None
    relevance_notes: list[str] | None = None
    style_note_de: str | None = None
    style_note_fr: str | None = None
    prompts: dict | None = None


@app.put("/api/settings")
def put_settings(b: SettingsBody):
    s = get_store()
    for key in ("thresholds", "weights", "custom_keywords", "relevance_notes", "style_note_de", "style_note_fr"):
        v = getattr(b, key)
        if v is not None:
            s.kv_set(key, v)
    for name, text in (b.prompts or {}).items():
        if name in prompts.EDITABLE:
            prompts.save(name, text, s)
    changed = triage.rescore(s) if b.weights else triage.rescore_tiers(s) if b.thresholds else 0
    s.log("settings", None, {k: True for k, v in b.model_dump().items() if v is not None})
    return {"ok": True, "retiered": changed}


# ---------- frontend ----------
DIST = REPO_ROOT / "src" / "frontend" / "dist"
if DIST.exists():
    class _Immutable(StaticFiles):
        """Vite assets carry a content hash in the file name, so browsers may cache them for good."""
        async def get_response(self, path, scope):
            r = await super().get_response(path, scope)
            r.headers["Cache-Control"] = "public, max-age=31536000, immutable"
            return r

    app.mount("/assets", _Immutable(directory=DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        f = DIST / path
        return FileResponse(f if f.is_file() else DIST / "index.html")
else:
    @app.get("/", include_in_schema=False)
    def no_ui():
        return HTMLResponse("<p>Frontend not built. Run <code>npm --prefix src/frontend install && npm --prefix src/frontend run build</code>, or open <a href='/docs'>/docs</a>.</p>")
