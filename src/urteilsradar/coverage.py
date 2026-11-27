"""Crawl coverage: compare the rulings we hold with the court's own daily publication lists.

The court publishes a list of new rulings per day on search.bger.ch. For every listed ruling we check that it
is in the store with text. Coverage per publication month below 99% raises an alert (KPI page + CLI exit code).
Reference lists: src/urteilsradar/reference/bger_publication_lists_*.csv (publication_date, decision_date, docket).
"""
from __future__ import annotations

import csv
from collections import defaultdict
from pathlib import Path

from . import caseids

from .store import Store, get_store, now

THRESHOLD = 0.99
REF_DIR = Path(__file__).resolve().parent / "reference"


def load_lists(paths: list[Path] | None = None) -> list[dict]:
    paths = paths or sorted(REF_DIR.glob("bger_publication_lists_*.csv"))
    rows = []
    for p in paths:
        with Path(p).open(encoding="utf-8") as fh:
            for r in csv.DictReader(fh):
                cid = caseids.normalize(r.get("docket") or "")
                if cid:
                    rows.append({"case_id": cid, "publication_date": r["publication_date"], "decision_date": r.get("decision_date")})
    return rows


def check(store: Store | None = None, paths: list[Path] | None = None, threshold: float = THRESHOLD) -> dict:
    st = store or get_store()
    have = {r["case_id"] for r in st.all("rulings", "text IS NOT NULL AND length(text) > 200", cols="case_id")}
    listed = load_lists(paths)
    per_month: dict[str, list] = defaultdict(lambda: [0, 0])
    missing = defaultdict(list)
    for r in listed:
        m = r["publication_date"][:7]
        per_month[m][0] += 1
        if r["case_id"] in have:
            per_month[m][1] += 1
        else:
            missing[m].append(r["case_id"])
    months = {m: {"listed": n, "held": h, "coverage": round(h / n, 4) if n else None, "missing": sorted(missing[m])[:50],
                  "alert": bool(n) and h / n < threshold}
              for m, (n, h) in sorted(per_month.items())}
    res = {"checked_at": now(), "threshold": threshold, "listed": len(listed),
           "held": sum(v["held"] for v in months.values()), "months": months,
           "alert": any(v["alert"] for v in months.values())}
    st.kv_set("coverage_check", res)
    return res
