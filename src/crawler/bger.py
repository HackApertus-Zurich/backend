"""Crawl published judgements from the Swiss Federal Supreme Court (bger.ch).

Two stages, both resumable:

1. index  - for each day in the range, read the "Neue Entscheide" listing
            (judgements newly published that day) -> data/<out>/index.jsonl
2. fetch  - download the full text of every listed judgement
            -> data/<out>/docs/<case_id>.json

Respects bger.ch robots.txt (Crawl-delay: 2).

Usage:
    python -m src.crawler.bger --start 2026-04-01 --end 2026-06-30
    python -m src.crawler.bger --start 2026-04-01 --end 2026-06-30 --stage index
    python -m src.crawler.bger ... --prefix 8C 9C   # only fetch these chambers
"""

from __future__ import annotations

import argparse
import json
import logging
import re
import time
from dataclasses import asdict, dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import requests
from bs4 import BeautifulSoup

BASE = "https://search.bger.ch/ext/eurospider/live/de/php/aza/http"
LISTING_URL = BASE + "/index_aza.php?date={ymd}&lang=de&mode=news"
DOC_URL = BASE + "/index.php?highlight_docid={docid}&lang=de&zoom=&type=show_document"
USER_AGENT = "HackApertus-Suva-research-crawler/0.1 (hackathon prototype)"
CRAWL_DELAY_S = 2.0
DOCID_RE = re.compile(r"highlight_docid=(aza://[^&\"']+)")

log = logging.getLogger("bger")


@dataclass
class ListingEntry:
    case_id: str           # e.g. "8C_21/2025"
    docid: str             # e.g. "aza://28-08-2025-8C_21-2025"
    decision_date: str     # ISO, date of the judgement
    published_date: str    # ISO, date it appeared in the "new decisions" list
    chamber: str           # e.g. "8C"
    subject: str           # Sachgebiet, e.g. "Unfallversicherung"
    title: str             # short description line under the entry
    planned_bge: bool      # marked with * = intended for official publication
    url: str


class Client:
    def __init__(self, delay: float = CRAWL_DELAY_S):
        self.s = requests.Session()
        self.s.headers["User-Agent"] = USER_AGENT
        self.delay = delay
        self._last = 0.0

    def get(self, url: str, retries: int = 4) -> str:
        for attempt in range(retries):
            wait = self.delay - (time.monotonic() - self._last)
            if wait > 0:
                time.sleep(wait)
            self._last = time.monotonic()
            try:
                r = self.s.get(url, timeout=60)
                if r.status_code == 200:
                    return decode(r.content)
                log.warning("HTTP %s for %s", r.status_code, url)
            except requests.RequestException as e:
                log.warning("%s for %s", e, url)
            time.sleep(5 * (attempt + 1))
        raise RuntimeError(f"giving up on {url}")


def decode(raw: bytes) -> str:
    # Pages declare utf-8 but are often served as Latin-1.
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("latin-1")


def clean(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def parse_listing(html: str, published: date) -> list[ListingEntry]:
    """Each judgement is one <tr> with the link, followed by a <tr> holding its title."""
    soup = BeautifulSoup(html, "html.parser")
    entries: list[ListingEntry] = []
    for a in soup.find_all("a", href=DOCID_RE):
        row = a.find_parent("tr")
        cells = [clean(td.get_text(" ")) for td in row.find_all("td")]
        decision = next((c for c in cells if re.fullmatch(r"\d{2}\.\d{2}\.\d{4}", c)), "")
        cite = row.find("cite")
        subject = clean(cite.get_text(" ")) if cite else ""
        planned = subject.endswith("*") or "*" in cells[0:1]
        subject = subject.rstrip("*").strip()

        title = ""
        nxt = row.find_next_sibling("tr")
        if nxt is not None and not nxt.find("a", href=DOCID_RE):
            title = clean(nxt.get_text(" "))

        case_id = clean(a.get_text())
        docid = DOCID_RE.search(a["href"]).group(1)
        entries.append(ListingEntry(
            case_id=case_id,
            docid=docid,
            decision_date=(datetime.strptime(decision, "%d.%m.%Y").date().isoformat()
                           if decision else ""),
            published_date=published.isoformat(),
            chamber=case_id.split("_")[0],
            subject=subject,
            title=title,
            planned_bge=planned,
            url=DOC_URL.format(docid=docid),
        ))
    return entries


def parse_document(html: str) -> dict:
    soup = BeautifulSoup(html, "html.parser")
    box = soup.select_one("#highlight_content .content") or soup.select_one("#highlight_content")
    if box is None:
        raise ValueError("judgement content not found")
    paras = [clean(p.get_text(" ")) for p in box.select("div.para")]
    paras = [p for p in paras if p]
    text = "\n\n".join(paras) if paras else clean(box.get_text(" "))
    return {"text": text, "html": str(box)}


def daterange(start: date, end: date):
    d = start
    while d <= end:
        yield d
        d += timedelta(days=1)


def stage_index(client: Client, start: date, end: date, out: Path) -> list[dict]:
    index_path = out / "index.jsonl"
    done_path = out / "index_days_done.txt"
    done = set(done_path.read_text().split()) if done_path.exists() else set()
    for day in daterange(start, end):
        if day.isoformat() in done:
            continue
        html = client.get(LISTING_URL.format(ymd=day.strftime("%Y%m%d")))
        entries = parse_listing(html, day)
        with index_path.open("a", encoding="utf-8") as f:
            for e in entries:
                f.write(json.dumps(asdict(e), ensure_ascii=False) + "\n")
        with done_path.open("a") as f:
            f.write(day.isoformat() + "\n")
        log.info("%s: %d judgements", day, len(entries))
    return load_index(index_path)


def load_index(path: Path) -> list[dict]:
    seen: dict[str, dict] = {}
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            e = json.loads(line)
            seen.setdefault(e["docid"], e)
    return list(seen.values())


def doc_filename(case_id: str) -> str:
    return case_id.replace("/", "_") + ".json"


def stage_fetch(client: Client, entries: list[dict], out: Path, prefixes: list[str] | None):
    docs = out / "docs"
    docs.mkdir(parents=True, exist_ok=True)
    todo = [e for e in entries
            if (not prefixes or e["chamber"] in prefixes)
            and not (docs / doc_filename(e["case_id"])).exists()]
    log.info("fetching %d judgements (%d already on disk)",
             len(todo), len(list(docs.glob("*.json"))))
    for i, e in enumerate(todo, 1):
        try:
            doc = parse_document(client.get(e["url"]))
        except Exception as ex:  # keep going; failures are retried on the next run
            log.error("%s: %s", e["case_id"], ex)
            continue
        record = {**e, **doc, "fetched_at": datetime.now(timezone.utc).isoformat()}
        (docs / doc_filename(e["case_id"])).write_text(
            json.dumps(record, ensure_ascii=False), encoding="utf-8")
        if i % 25 == 0 or i == len(todo):
            log.info("fetched %d/%d", i, len(todo))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--start", required=True, type=date.fromisoformat)
    p.add_argument("--end", required=True, type=date.fromisoformat)
    p.add_argument("--out", type=Path, default=None,
                   help="output dir (default: data/bger_<start>_<end>)")
    p.add_argument("--stage", choices=["index", "fetch", "all"], default="all")
    p.add_argument("--prefix", nargs="*", help="only fetch these chambers, e.g. 8C 9C")
    p.add_argument("--delay", type=float, default=CRAWL_DELAY_S)
    args = p.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    out = args.out or Path("data") / f"bger_{args.start}_{args.end}"
    out.mkdir(parents=True, exist_ok=True)
    client = Client(delay=max(args.delay, CRAWL_DELAY_S))

    if args.stage in ("index", "all"):
        entries = stage_index(client, args.start, args.end, out)
    else:
        entries = load_index(out / "index.jsonl")
    log.info("index: %d unique judgements", len(entries))

    if args.stage in ("fetch", "all"):
        stage_fetch(client, entries, out, args.prefix)


if __name__ == "__main__":
    main()
