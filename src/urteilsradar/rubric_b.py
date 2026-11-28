"""Second, independent Apertus judgement ("rubric B", ported from the analysis pipeline, src/relevance.py).

Five criteria rated 1-5: uvg_kern, uebertragbar, praejudiz, praxis and the penalty nur_formell. The score is a fixed
weighted sum (weights are a priori, not fitted on labels); the model never states a score itself. Zero-shot here:
the analysis pipeline adds few-shot anchors from its dev positives, which would leak labels into this pipeline.
Results go to the rubric_b table (one row per ruling) and the backtest CSV; every call is cached.
"""
from __future__ import annotations

import json
import math
import os
import re

from . import llm, prompts
from .config import settings
from .store import Store, get_store, now

CRITERIA = {"uvg_kern": 0.30, "uebertragbar": 0.20, "praejudiz": 0.25, "praxis": 0.25, "nur_formell": -0.30}
CATEGORIES = ("uvg_core", "transferable_principle", "procedural", "low")
MAX_CHARS = 14000
MAX_TOKENS = 800

SCHEMA = """CREATE TABLE IF NOT EXISTS rubric_b (
    case_id TEXT PRIMARY KEY, score REAL, r_uvg_kern REAL, r_uebertragbar REAL, r_praejudiz REAL, r_praxis REAL,
    r_nur_formell REAL, category TEXT, legal_question TEXT, reason_de TEXT, suva_party INTEGER, model TEXT, updated_at TEXT)"""

_ERW = re.compile(r"\n\s*(Erwägungen?|Considérant|Considerandi?|Erwägung)\b|\n\s*(1\.|1\s)\s", re.I)


def ensure_table(store: Store) -> None:
    with store.tx() as c:
        c.execute(SCHEMA)


def truncate_text(text: str, cap: int = MAX_CHARS, head_frac: float = 0.2, tail_frac: float = 0.2) -> str:
    """Head (court, parties, subject) + a window from the start of the reasons + tail (operative part)."""
    if len(text) <= cap:
        return text
    head_n, tail_n = int(cap * head_frac), int(cap * tail_frac)
    mid_n = cap - head_n - tail_n
    m = _ERW.search(text, head_n)
    start = m.start() if m and m.start() < len(text) - tail_n - mid_n else head_n
    start = max(start, head_n)
    end = min(start + mid_n, len(text) - tail_n)
    parts = [text[:head_n]] + (["[...]"] if start > head_n else []) + [text[start:end]]
    parts += (["[...]"] if end < len(text) - tail_n else []) + [text[-tail_n:]]
    return "\n".join(parts)


def build_messages(ruling: dict, store: Store | None = None) -> list[dict]:
    area = (ruling.get("legal_field") or "").strip()
    meta = (f"Aktenzeichen: {ruling['case_id']}\n" + (f"Rechtsgebiet: {area}\n" if area else "")
            + f"Titel: {ruling.get('subject') or ''}\n")
    user = meta + "\nUrteilstext:\n" + truncate_text(ruling.get("text") or "")
    return [{"role": "system", "content": prompts.load("rubric_b.md", store)}, {"role": "user", "content": user}]


def weighted_score(r: dict[str, float]) -> float:
    total = sum(w * (r[k] - 1) / 4 for k, w in CRITERIA.items())
    return round(100 * min(max(total, 0.0), 1.0), 1)


def _as_bool(v) -> bool:
    if isinstance(v, bool):
        return v
    if isinstance(v, (int, float)):
        return bool(v)
    return str(v).strip().lower() in ("true", "yes", "ja", "oui", "si", "sì", "1")


def parse_judgement(raw: str) -> dict | None:
    m = re.search(r"\{.*\}", raw or "", flags=re.S)
    if not m:
        return None
    try:
        obj = json.loads(m[0], strict=False)
        ratings = {k: float(obj[k]) for k in CRITERIA}
    except (ValueError, KeyError, TypeError):
        return None
    if any(math.isnan(v) for v in ratings.values()):
        return None
    ratings = {k: min(max(v, 1.0), 5.0) for k, v in ratings.items()}
    cat = obj.get("category")
    return {"score": weighted_score(ratings), **{f"r_{k}": v for k, v in ratings.items()},
            "category": cat if cat in CATEGORIES else "low", "legal_question": str(obj.get("legal_question", "")).strip(),
            "reason_de": str(obj.get("reason_de", "")).strip(), "suva_party": int(_as_bool(obj.get("suva_party", False)))}


def judge(ruling: dict, store: Store | None = None, model: str | None = None) -> dict | None:
    st = store or get_store()
    model = model or os.environ.get("RUBRIC_B_MODEL") or settings.triage_model
    msgs = build_messages(ruling, st)
    for attempt in range(2):
        raw = llm.chat(msgs if attempt == 0 else msgs + [{"role": "user", "content": "Antworte jetzt NUR mit dem JSON-Objekt."}],
                       model=model, temperature=0.0, max_tokens=MAX_TOKENS,
                       mock=lambda _m: json.dumps({k: 3 for k in CRITERIA} | {"category": "low", "reason_de": "offline"}))
        out = parse_judgement(raw)
        if out:
            row = {"case_id": ruling["case_id"], **out, "model": model, "updated_at": now()}
            st.upsert("rubric_b", row)
            return row
    return None


def run(case_ids: list[str], store: Store | None = None, log=print) -> int:
    from concurrent.futures import ThreadPoolExecutor

    st = store or get_store()
    ensure_table(st)
    rulings = [r for r in (st.get("rulings", c) for c in case_ids) if r and r.get("text")]

    def one(r):
        try:
            return r["case_id"], judge(r, st), None
        except Exception as e:  # noqa: BLE001
            return r["case_id"], None, e

    n = 0
    with ThreadPoolExecutor(max_workers=max(1, int(os.environ.get("TRIAGE_WORKERS", "8")))) as pool:
        for i, (cid, row, err) in enumerate(pool.map(one, rulings), 1):
            n += bool(row)
            log(f"  [{i}/{len(rulings)}] {cid}: " + (f"ERROR {err}" if err else f"{row['score']:.0f} {row['category']}" if row else "unparsable"))
    return n


def gated_ids(start: str, end: str, store: Store | None = None) -> list[str]:
    st = store or get_store()
    ids = {r["case_id"] for r in st.rulings_between(start, end, cols="case_id")}
    return sorted(t["case_id"] for t in st.all("triage", "prefilter_pass=1", cols="case_id") if t["case_id"] in ids)
