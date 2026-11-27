"""Outputs for the judges and for Suva: hit list, triage CSV, summaries in Suva's export layout."""
from __future__ import annotations

import csv
import html
from pathlib import Path

from .config import settings
from .store import Store, get_store
from .triage import effective_tier

_MONTHS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"]
_MONTHS_DE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"]


LIGHT_COLS = "case_id, decision_date, publication_date, legal_field, subject, language, url"


def ranked(store: Store, start: str | None = None, end: str | None = None, light: bool = False) -> list[dict]:
    """Rulings with triage, best first. light=True skips the full text (for list views)."""
    cols = LIGHT_COLS if light else "*"
    rulings = store.rulings_between(start, end, cols=cols) if start and end else store.all("rulings", cols=cols)
    if start and end:
        ids = [r["case_id"] for r in rulings]
        tri = {}
        for i in range(0, len(ids), 900):  # SQLite parameter limit
            chunk = ids[i : i + 900]
            tri.update({t["case_id"]: t for t in store.all("triage", f"case_id IN ({','.join('?' * len(chunk))})", chunk)})
    else:
        tri = {t["case_id"]: t for t in store.all("triage")}
    rows = []
    for r in rulings:
        t = tri.get(r["case_id"])
        if t:
            rows.append({**r, **t, "effective_tier": effective_tier(t)})
    order = {"high": 0, "moderate": 1, "low": 2}
    return sorted(rows, key=lambda x: (order[x["effective_tier"]], -(x.get("score") or 0)))


def hit_list(store: Store, start: str, end: str, include_moderate: bool = False) -> list[str]:
    keep = {"high", "moderate"} if include_moderate else {"high"}
    return [r["case_id"] for r in ranked(store, start, end, light=True) if r["effective_tier"] in keep]


def title(case_id: str, decision_date: str | None, lang: str) -> str:
    if not decision_date:
        return f"BGer-Urteil {case_id}" if lang == "de" else f"Arrêt du TF {case_id}"
    y, m, d = (int(x) for x in decision_date.split("-"))
    if lang == "fr":
        return f"Arrêt du TF {case_id} du {d} {_MONTHS_FR[m - 1]} {y}"
    return f"BGer-Urteil {case_id} vom {d}. {_MONTHS_DE[m - 1]} {y}"


def summary_html(ruling: dict, summ: dict) -> str:
    lang = ruling.get("language") if ruling.get("language") in ("de", "fr") else "de"
    t = title(ruling["case_id"], ruling.get("decision_date"), "fr" if lang == "fr" else "de")
    paras = lambda s: "".join(f"<p>{html.escape(p.strip())}</p>" for p in (s or "").split("\n") if p.strip())
    date_short = ""
    if ruling.get("decision_date"):
        y, m, d = ruling["decision_date"].split("-")
        date_short = f" {d}.{m}.{y}"
    return (
        f'<!DOCTYPE html><html lang="de"><head><meta charset="UTF-8"><title>{html.escape(t)}</title></head><body><hr>'
        f"<h1>{html.escape(t)}</h1><h2>Text DE</h2>{paras(summ.get('summary_de'))}<h2>Text FR</h2>{paras(summ.get('summary_fr'))}"
        f'<h2>Link zum Urteil</h2><p><a href="{html.escape(ruling.get("url") or "")}">{ruling["case_id"]}{date_short} - Schweizerisches Bundesgericht</a></p>'
        f"<h2>Autor</h2><p>Urteilsradar (Apertus v1.5), {'geprüft' if summ.get('status') == 'approved' else 'Entwurf'}</p><hr></body></html>"
    )


def export_all(start: str, end: str, store: Store | None = None, out: Path | None = None, label: str | None = None) -> dict:
    store = store or get_store()
    out = Path(out or settings.outputs_dir)
    out.mkdir(parents=True, exist_ok=True)
    label = label or f"{start}_{end}"
    rows = ranked(store, start, end)
    hits = [r["case_id"] for r in rows if r["effective_tier"] == "high"]
    tail = [r["case_id"] for r in rows if r["effective_tier"] == "moderate"]
    (out / f"hits_{label}.txt").write_text(", ".join(hits) + "\n", encoding="utf-8")
    (out / f"hits_{label}_with_moderate.txt").write_text(", ".join(hits + tail) + "\n", encoding="utf-8")
    with (out / f"triage_{label}.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["rank", "case_id", "tier", "score", "decision_date", "publication_date", "legal_field", "topics", "reason", "url"])
        for i, r in enumerate(rows, 1):
            w.writerow([i, r["case_id"], r["effective_tier"], r.get("score"), r.get("decision_date"), r.get("publication_date"),
                        r.get("legal_field"), "; ".join(r.get("topics") or []), r.get("reason"), r.get("url")])
    sdir = out / f"summaries_{label}"
    sdir.mkdir(exist_ok=True)
    n = 0
    for r in rows:
        s = store.get("summaries", r["case_id"])
        if s and (s.get("summary_de") or s.get("summary_fr")):
            (sdir / f"Export_{r['case_id'].replace('/', '_')}.html").write_text(summary_html(r, s), encoding="utf-8")
            n += 1
    return {"hits": len(hits), "moderate": len(tail), "rulings": len(rows), "summaries": n, "dir": str(out)}
