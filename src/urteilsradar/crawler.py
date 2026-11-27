"""Crawler for bger.ch (Federal Supreme Court, "Weitere Urteile ab 2000").

Two steps:
1. For each day, read the list of rulings published that day (case number, decision date,
   legal field, subject, link to the full text).
2. Download the full text of each ruling.

Raw HTML is cached under data/raw/ so a crawl can run on one machine and the cache can be copied
to another (e.g. when the server cannot reach bger.ch). `import_dir` loads such a folder, or any
folder of .html/.txt rulings.
"""
from __future__ import annotations

import hashlib
import re
import time
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import urljoin

import httpx
from bs4 import BeautifulSoup

from . import caseids
from .config import settings
from .store import Store, get_store, now
from .textutil import guess_lang, tidy

UA = "Mozilla/5.0 (compatible; Urteilsradar/0.1; research prototype)"


def _raw_dir() -> Path:
    d = settings.data_dir / "raw"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _is_bot_wall(html: str) -> bool:
    return "Incapsula" in html[:5000] or "_Incapsula_Resource" in html[:5000]


def _fetch(client: httpx.Client, url: str) -> str:
    cache = _raw_dir() / (hashlib.sha1(url.encode()).hexdigest() + ".html")
    if cache.exists() and cache.stat().st_size > 200 and not _is_bot_wall(cache.read_text(encoding="utf-8", errors="replace")[:5000]):
        return cache.read_text(encoding="utf-8", errors="replace")
    for attempt in range(4):
        try:
            r = client.get(url, timeout=60)
            r.raise_for_status()
            html = r.text
            if _is_bot_wall(html):
                return html  # never cache the bot-protection page
            cache.write_text(html, encoding="utf-8")
            (cache.with_suffix(".url")).write_text(url, encoding="utf-8")
            time.sleep(settings.crawl_delay)
            return html
        except httpx.HTTPError:
            time.sleep(2 ** attempt)
    raise RuntimeError(f"could not fetch {url}")


def day_list_url(day: date, lang: str = "de") -> str:
    return f"{settings.bger_base}/{lang}/php/aza/http/index_aza.php?date={day:%Y%m%d}&lang={lang}&mode=news"


def doc_url(case_id: str, decision_date: str, lang: str = "de") -> str:
    return (
        f"{settings.bger_base}/{lang}/php/aza/http/index.php?highlight_docid="
        f"{caseids.docid(case_id, decision_date)}&lang={lang}&type=show_document"
    )


def parse_day_list(html: str, publication_date: str, base_url: str) -> list[dict]:
    """Find every ruling link on a daily list and read the cells of its row."""
    soup = BeautifulSoup(html, "html.parser")
    seen: dict[str, dict] = {}
    for a in soup.find_all("a", href=True):
        href = a["href"]
        if "aza://" not in href and "highlight_docid" not in href:
            continue
        parsed = caseids.from_docid(href)
        cid = parsed[0] if parsed else caseids.normalize(a.get_text())
        if not cid or cid in seen:
            continue
        row = a.find_parent("tr")
        cells = [c.get_text(" ", strip=True) for c in row.find_all("td")] if row else []
        # The text after the case number in the row: legal field, then subject
        rest = [c for c in cells if c and not caseids.normalize(c) and not re.fullmatch(r"[\d.\s*]+", c)]
        # Some list layouts put field/subject in the following row(s)
        if row and len(rest) < 2:
            nxt = row.find_next_sibling("tr")
            if nxt and not nxt.find("a", href=re.compile("aza")):
                rest += [c.get_text(" ", strip=True) for c in nxt.find_all("td") if c.get_text(strip=True)]
        seen[cid] = {
            "case_id": cid,
            "decision_date": parsed[1] if parsed else None,
            "publication_date": publication_date,
            "legal_field": rest[0] if rest else "",
            "subject": " ".join(rest[1:3]) if len(rest) > 1 else "",
            "url": urljoin(base_url, href),
        }
    return list(seen.values())


def extract_text(html: str) -> str:
    soup = BeautifulSoup(html, "html.parser")
    for sel in ("#highlight_content", "div.content", "#content", "main", "body"):
        node = soup.select_one(sel)
        if node and len(node.get_text(strip=True)) > 500:
            break
    else:
        node = soup
    for bad in node.select("script, style, nav, header, footer"):
        bad.decompose()
    text = node.get_text("\n")
    text = re.sub(r"[ \t\xa0]+", " ", text)
    text = re.sub(r"\n\s*\n+", "\n\n", text)
    return tidy(text.strip())


def crawl(start: str, end: str, store: Store | None = None, fetch_text: bool = True, only=None, log=print) -> int:
    """Crawl every publication day between start and end (ISO dates, inclusive)."""
    store = store or get_store()
    d0, d1 = date.fromisoformat(start), date.fromisoformat(end)
    n = 0
    with httpx.Client(headers={"User-Agent": UA}, follow_redirects=True) as client:
        day = d0
        while day <= d1:
            if day.weekday() < 6:  # rulings are not published on Sundays
                url = day_list_url(day)
                try:
                    items = parse_day_list(_fetch(client, url), day.isoformat(), url)
                except RuntimeError as e:
                    log(f"  {day}: {e}")
                    items = []
                log(f"  {day}: {len(items)} rulings")
                for it in items:
                    existing = store.get("rulings", it["case_id"])
                    if existing and existing.get("text"):
                        continue
                    it.update({"source": "crawl", "fetched_at": now()})
                    if fetch_text and (only is None or only(it)):
                        try:
                            html = _fetch(client, it["url"])
                            it["text"] = extract_text(html)
                            it["language"] = guess_lang(it["text"])
                        except RuntimeError as e:
                            log(f"    {it['case_id']}: {e}")
                    store.upsert("rulings", it)
                    n += 1
            day += timedelta(days=1)
    return n


def fetch_one(case_id: str, decision_date: str | None = None, url: str | None = None, store: Store | None = None) -> dict:
    """Fetch a single ruling by case number (+ decision date) or URL ("add a ruling" in the UI)."""
    store = store or get_store()
    parsed = caseids.from_docid(url) if url else None
    case_id = caseids.normalize(case_id.strip().upper()) if case_id else (parsed[0] if parsed else None)
    decision_date = decision_date or (parsed[1] if parsed else None)
    if not case_id and not url:
        raise ValueError("Need a case number (e.g. 8C_123/2025) or a bger.ch URL.")
    # 1) the open-data mirror: works from servers and needs no decision date
    if case_id:
        from . import entscheidsuche

        try:
            row = entscheidsuche.fetch_one(case_id, decision_date)
        except Exception:  # noqa: BLE001  mirror down: fall through to bger.ch
            row = None
        if row and len(row.get("text") or "") > 500:
            row.update({"source": "manual", "fetched_at": now()})
            store.upsert("rulings", row)
            return row
    # 2) bger.ch directly (often blocked for server IPs by a bot wall)
    if not url:
        if not decision_date:
            raise ValueError(f"{case_id} is not on entscheidsuche.ch yet; give the decision date or the bger.ch URL.")
        url = doc_url(case_id, decision_date)
    with httpx.Client(headers={"User-Agent": UA}, follow_redirects=True) as client:
        text = extract_text(_fetch(client, url))
    if _is_bot_wall(text):
        raise ValueError("bger.ch blocked the request (bot protection). Upload the ruling as HTML/text instead.")
    row = {
        "case_id": case_id or (parsed[0] if parsed else caseids.normalize(text)),
        "decision_date": decision_date or (parsed[1] if parsed else None),
        "url": url,
        "text": text,
        "language": guess_lang(text),
        "source": "manual",
        "fetched_at": now(),
    }
    store.upsert("rulings", row)
    return row


def import_text(text: str, case_id: str | None = None, store: Store | None = None, **meta) -> dict:
    """Store a ruling given as plain text (upload / paste in the UI, or files from another machine)."""
    store = store or get_store()
    # one canonical case number (8C_123/2025) whatever the user typed: "8c 0123/2025" must not create a second record
    cid = caseids.normalize(case_id.strip().upper()) if case_id else caseids.normalize(text[:3000])
    if case_id and not cid:
        raise ValueError(f"'{case_id}' is not a case number like 8C_123/2025.")
    if not cid:
        raise ValueError("No case number found; please give one, e.g. 8C_123/2025.")
    m = re.search(r"Urteil vom (\d{1,2})\. (\w+) (\d{4})|Arrêt du (\d{1,2}) (\w+) (\d{4})", text[:3000])
    row = {"case_id": cid, "text": text, "language": guess_lang(text), "source": meta.pop("source", "upload"), "fetched_at": now()}
    if m:
        row["decision_date"] = _parse_long_date(m.group(0))
    row.update({k: v for k, v in meta.items() if v})
    store.upsert("rulings", row)
    return row


_MONTHS = {
    "januar": 1, "janvier": 1, "februar": 2, "février": 2, "märz": 3, "mars": 3, "april": 4, "avril": 4,
    "mai": 5, "juni": 6, "juin": 6, "juli": 7, "juillet": 7, "august": 8, "août": 8, "september": 9,
    "septembre": 9, "oktober": 10, "octobre": 10, "november": 11, "novembre": 11, "dezember": 12, "décembre": 12,
}


def _parse_long_date(s: str) -> str | None:
    m = re.search(r"(\d{1,2})\.? (\w+) (\d{4})", s)
    if not m:
        return None
    mon = _MONTHS.get(m.group(2).lower())
    return f"{m.group(3)}-{mon:02d}-{int(m.group(1)):02d}" if mon else None


def import_dir(folder: Path, store: Store | None = None, publication_date: str | None = None) -> int:
    """Load every .html/.txt file in a folder as a ruling (file name or text must contain the case number)."""
    store = store or get_store()
    n = 0
    for f in sorted(Path(folder).glob("*")):
        if f.suffix.lower() not in (".html", ".htm", ".txt"):
            continue
        raw = f.read_text(encoding="utf-8", errors="replace")
        text = extract_text(raw) if f.suffix.lower() != ".txt" else raw
        cid = caseids.normalize(f.stem) or caseids.normalize(text[:3000])
        if not cid:
            continue
        import_text(text, cid, store, source="import", publication_date=publication_date)
        n += 1
    return n
