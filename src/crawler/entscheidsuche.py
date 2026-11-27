"""Fill in judgement full texts from entscheidsuche.ch (open-data mirror of Swiss court decisions).

Uses the index written by `bger.py --stage index` and downloads the full text of every
judgement that is not yet in docs/, in batches through the entscheidsuche.ch search API.
Records have the same shape as bger.py's, with `source` = "entscheidsuche.ch".

Usage:
    python -m src.crawler.entscheidsuche --data data/bger_2026-04-01_2026-06-30
    python -m src.crawler.entscheidsuche --data ... --prefix 8C 9C
"""

from __future__ import annotations

import argparse
import json
import logging
import re
import time
from datetime import datetime, timezone
from pathlib import Path

import requests

from .bger import USER_AGENT, doc_filename, load_index

API = "https://entscheidsuche.ch/_search.php"
BATCH = 50
DELAY_S = 1.0

log = logging.getLogger("entscheidsuche")


def clean_text(raw: str) -> str:
    paras = (re.sub(r"\s+", " ", p).strip() for p in re.split(r"\n\s*\n", raw))
    return "\n\n".join(p for p in paras if p)


def search(session: requests.Session, case_ids: list[str]) -> list[dict]:
    q = {
        "size": len(case_ids) * 3,
        "query": {"bool": {"filter": [
            {"term": {"hierarchy": "CH_BGer"}},
            {"terms": {"reference": case_ids}},
        ]}},
    }
    for attempt in range(4):
        try:
            r = session.post(API, json=q, timeout=120)
            if r.status_code == 200:
                return [h["_source"] for h in r.json()["hits"]["hits"]]
            log.warning("HTTP %s", r.status_code)
        except requests.RequestException as e:
            log.warning("%s", e)
        time.sleep(5 * (attempt + 1))
    raise RuntimeError("entscheidsuche.ch search failed")


def pick(hits: list[dict], entry: dict) -> dict | None:
    """Several hits can share a case number; prefer the one with the listed decision date."""
    cands = [h for h in hits if entry["case_id"] in h.get("reference", [])]
    cands.sort(key=lambda h: h.get("date") != entry["decision_date"])
    return cands[0] if cands else None


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--data", type=Path, required=True, help="dir with index.jsonl (from bger.py)")
    p.add_argument("--prefix", nargs="*", help="only these chambers, e.g. 8C 9C")
    args = p.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

    docs = args.data / "docs"
    docs.mkdir(parents=True, exist_ok=True)
    todo = [e for e in load_index(args.data / "index.jsonl")
            if (not args.prefix or e["chamber"] in args.prefix)
            and not (docs / doc_filename(e["case_id"])).exists()]
    log.info("%d judgements to fetch", len(todo))

    s = requests.Session()
    s.headers["User-Agent"] = USER_AGENT
    not_found = []
    for i in range(0, len(todo), BATCH):
        batch = todo[i:i + BATCH]
        hits = search(s, [e["case_id"] for e in batch])
        for e in batch:
            h = pick(hits, e)
            if h is None:
                not_found.append(e["case_id"])
                continue
            att = h["attachment"]
            record = {
                **e,
                "text": clean_text(att["content"]),
                "language": h.get("language") or att.get("language"),
                "source": "entscheidsuche.ch",
                "source_id": h.get("id"),
                "source_html_url": att.get("content_url"),
                "fetched_at": datetime.now(timezone.utc).isoformat(),
            }
            (docs / doc_filename(e["case_id"])).write_text(
                json.dumps(record, ensure_ascii=False), encoding="utf-8")
        log.info("%d/%d done", min(i + BATCH, len(todo)), len(todo))
        time.sleep(DELAY_S)

    if not_found:
        log.warning("%d not on entscheidsuche.ch (retry later with bger.py): %s",
                    len(not_found), " ".join(not_found))


if __name__ == "__main__":
    main()
