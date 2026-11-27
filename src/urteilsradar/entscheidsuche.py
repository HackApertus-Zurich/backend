"""Second crawl source: entscheidsuche.ch, the open-data mirror of Federal Supreme Court rulings.

search.bger.ch sits behind a bot wall that blocks many cloud and server IPs. entscheidsuche.ch
publishes the same rulings as plain files meant for bulk download:

- https://entscheidsuche.ch/docs/CH_BGer/  one .json (metadata) and one .html (full text) per ruling,
  named CH_BGer_<chamber code>_<8C-145-2025>_<decision date>.{json,html}
- https://entscheidsuche.ch/docs/Index/CH_BGer/  one index file per daily scrape, listing the rulings
  that were new that day. The first daily index a ruling shows up in is our estimate of the day it
  was published on bger.ch (usually within a day). Bulk re-scrapes are skipped. Where no clean index
  exists, the estimate is decision date + 22 days (median lag measured on 2025-2026 data).

Suva's relevance list files rulings by quarter of the decision date (checked on all 58 rulings of the
Q4 2025 + Q1 2026 list), so the window used everywhere is the decision date (settings.window_by).
"""
from __future__ import annotations

import io
import json
import re
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

import httpx

from .config import settings
from .crawler import doc_url, extract_text
from .store import Store, get_store, now
from .textutil import guess_lang

BASE = "https://entscheidsuche.ch/docs"
UA = "Urteilsradar/0.1 (research prototype; HackApertus)"
NAME_RE = re.compile(r'href="(CH_BGer_\d{3}_(\d{1,2}[A-Z])-(\d{1,4})-(\d{4})_(\d{4}-\d{2}-\d{2}))\.json"')
IDX_RE = re.compile(r'href="\./(Index_[^"]+\.json)"')
DEFAULT_LAG_DAYS = 22


def _cache() -> Path:
    d = settings.data_dir / "raw" / "entscheidsuche"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _get(client: httpx.Client, url: str, cache_name: str | None = None, binary: bool = False, max_age_h: float | None = None):
    path = _cache() / cache_name if cache_name else None
    if path and path.exists() and path.stat().st_size > 0:
        fresh = max_age_h is None or (time.time() - path.stat().st_mtime) < max_age_h * 3600
        if fresh:
            return path.read_bytes() if binary else path.read_text(encoding="utf-8", errors="replace")
    for attempt in range(4):
        try:
            r = client.get(url, timeout=300)
            r.raise_for_status()
            if path:
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(r.content)
            return r.content if binary else r.text
        except httpx.HTTPError:
            time.sleep(2 ** attempt)
    raise RuntimeError(f"could not fetch {url}")


def list_rulings(client: httpx.Client, start: str, end: str) -> list[dict]:
    """Every ruling in the mirror whose decision date lies in [start, end]."""
    html = _get(client, f"{BASE}/CH_BGer/", "listing.html", max_age_h=12)
    out = {}
    for stem, ch, num, yr, dd in NAME_RE.findall(html):
        if start <= dd <= end:
            cid = f"{ch}_{int(num)}/{yr}"
            out[cid] = {"case_id": cid, "decision_date": dd, "stem": stem}
    return list(out.values())


def first_seen(client: httpx.Client) -> dict[str, str]:
    """case_id -> first day it appeared in a clean daily scrape index (publication estimate)."""
    cached = _cache() / "first_seen.json"
    if cached.exists() and time.time() - cached.stat().st_mtime < 12 * 3600:
        return json.loads(cached.read_text())
    docs: list[tuple[str, dict]] = []
    for year in ("2025",):
        try:
            z = zipfile.ZipFile(io.BytesIO(_get(client, f"{BASE}/Index/CH_BGer/Archiv/{year}.zip", f"idx/{year}.zip", binary=True)))
            for n in sorted(z.namelist()):
                docs.append((n, json.loads(z.read(n))))
        except RuntimeError:
            pass
    listing = _get(client, f"{BASE}/Index/CH_BGer/", "idx/listing.html", max_age_h=12)
    for n in sorted(set(IDX_RE.findall(listing))):
        try:
            docs.append((n, json.loads(_get(client, f"{BASE}/Index/CH_BGer/{n}", f"idx/{n}"))))
        except (RuntimeError, json.JSONDecodeError):
            continue
    seen: dict[str, str] = {}
    for name, d in sorted(docs, key=lambda x: x[0]):
        actions = d.get("actions", {})
        if d.get("jobtyp") != "update" or len(actions) > 5000:  # skip bulk re-scrapes
            continue
        day = name[6:16]
        for k, v in actions.items():
            m = re.search(r"_(\d{1,2}[A-Z])-(\d{1,4})-(\d{4})_\d{4}-\d{2}-\d{2}\.json$", k)
            if v == "new" and m:
                seen.setdefault(f"{m[1]}_{int(m[2])}/{m[3]}", day)
    cached.write_text(json.dumps(seen))
    return seen


_GEG = re.compile(r"\n\s*(Gegenstand|Objet|Oggetto)\s*\n(.{3,300}?)(?:,\s*\n|\n)", re.S)


def _subject(text: str) -> tuple[str, str]:
    m = _GEG.search(text[:8000])
    if not m:
        return "", ""
    subj = re.sub(r"\s+", " ", m.group(2)).strip().rstrip(",")
    return subj.split("(")[0].strip().rstrip(","), subj


def _fetch_one(client: httpx.Client, it: dict) -> dict:
    stem = it["stem"]
    meta = json.loads(_get(client, f"{BASE}/CH_BGer/{stem}.json", f"docs/{stem}.json"))
    html = _get(client, f"{BASE}/CH_BGer/{stem}.html", f"docs/{stem}.html")
    text = extract_text(html)
    field, subject = _subject("\n" + text)
    return {
        "case_id": it["case_id"],
        "decision_date": it["decision_date"],
        "legal_field": field,
        "subject": subject,
        "language": meta.get("Sprache") or guess_lang(text),
        "url": doc_url(it["case_id"], it["decision_date"], "fr" if meta.get("Sprache") == "fr" else "de"),
        "text": text,
    }


def crawl(start: str, end: str, store: Store | None = None, fetch_text: bool = True, only=None, workers: int = 6, log=print,
          published_since: str | None = None) -> int:
    """Load every ruling decided in [start, end] from entscheidsuche.ch into the store.

    With published_since, only rulings published on or after that day (first daily index) are considered."""
    store = store or get_store()
    with httpx.Client(headers={"User-Agent": UA}, follow_redirects=True) as client:
        items = list_rulings(client, start, end)
        log(f"  entscheidsuche: {len(items)} rulings decided {start}..{end}")
        seen = first_seen(client)
        todo = []
        for it in items:
            pub = seen.get(it["case_id"])
            # not in any daily index yet: estimate, but never later than today (it is in the mirror, so it is out)
            it["publication_date"] = pub or min(date.fromisoformat(it["decision_date"]) + timedelta(days=DEFAULT_LAG_DAYS), date.today()).isoformat()
            if published_since and it["publication_date"] < published_since:
                continue
            existing = store.get("rulings", it["case_id"])
            if existing and existing.get("text"):
                if not existing.get("publication_date") or existing.get("source") == "entscheidsuche":
                    store.upsert("rulings", {"case_id": it["case_id"], "publication_date": it["publication_date"], "decision_date": it["decision_date"]})
                continue
            todo.append(it)
        log(f"  {len(todo)} to fetch" + (f" (published since {published_since})" if published_since else f" ({len(items) - len(todo)} already stored)"))

        def work(it):
            row = {"case_id": it["case_id"], "decision_date": it["decision_date"], "publication_date": it["publication_date"],
                   "source": "entscheidsuche", "fetched_at": now()}
            if fetch_text and (only is None or only(it)):
                try:
                    row.update(_fetch_one(client, it))
                except Exception as e:  # keep going; one bad file must not stop the crawl
                    log(f"    {it['case_id']}: {e}")
            return row

        n = 0
        with ThreadPoolExecutor(max_workers=workers) as pool:
            for row in pool.map(work, todo):
                store.upsert("rulings", row)
                n += 1
                if n % 250 == 0:
                    log(f"  {n}/{len(todo)}")
    return n


def find_stem(client: httpx.Client, case_id: str, decision_date: str | None = None) -> dict | None:
    """Locate one ruling in the mirror by case number (and decision date if known)."""
    ch, rest = case_id.split("_", 1)
    num, yr = rest.split("/")
    if decision_date:  # usual file name: chamber code = chamber digits, zero-padded
        stem = f"CH_BGer_{int(re.match(r'\d+', ch).group()):03d}_{ch}-{num}-{yr}_{decision_date}"
        try:
            client.head(f"{BASE}/CH_BGer/{stem}.json", timeout=30).raise_for_status()
            return {"case_id": case_id, "decision_date": decision_date, "stem": stem}
        except httpx.HTTPError:
            pass
    html = _get(client, f"{BASE}/CH_BGer/", "listing.html", max_age_h=12)
    pat = re.compile(r'href="(CH_BGer_\d{3}_' + re.escape(f"{ch}-{num}-{yr}") + r'_(\d{4}-\d{2}-\d{2}))\.json"')
    hits = [(dd, stem) for stem, dd in pat.findall(html) if not decision_date or dd == decision_date]
    if not hits:
        return None
    dd, stem = max(hits)
    return {"case_id": case_id, "decision_date": dd, "stem": stem}


def fetch_one(case_id: str, decision_date: str | None = None) -> dict | None:
    """Full text + metadata for one ruling from the mirror, or None if it is not there (yet)."""
    with httpx.Client(headers={"User-Agent": UA}, follow_redirects=True) as client:
        it = find_stem(client, case_id, decision_date)
        if not it:
            return None
        row = _fetch_one(client, it)
        pub = first_seen(client).get(case_id) if (_cache() / "first_seen.json").exists() else None
        row["publication_date"] = pub or (date.fromisoformat(it["decision_date"]) + timedelta(days=DEFAULT_LAG_DAYS)).isoformat()
        return row
