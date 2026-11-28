"""Load the OpenCaseLaw dataset of the analysis repo (bger_2025-07_2026-06.parquet) into the Urteilsradar store.

The parquet holds 7,780 Federal Supreme Court rulings decided 1 Jul 2025 - 30 Jun 2026 (SHA-pinned,
see analysis/dataset/CATALOG.md), with full texts and, for the Apr-Jun 2026 publication window, the
publication day taken from the court's daily lists. Loading it gives every stage (backtest, Q3 holdout,
Q2, publication-window union) the same text base without re-crawling.

    python scripts/import_opencaselaw.py ../analysis/dataset/bger_2025-07_2026-06.parquet [--overwrite]

Existing rulings are kept unless --overwrite is given (texts from our own crawl stay authoritative).
Publication dates missing in the parquet are estimated as decision date + 22 days (median lag, see
entscheidsuche.py) and flagged with source "opencaselaw_est".
"""
from __future__ import annotations

import argparse
import sys
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from urteilsradar import caseids  # noqa: E402
from urteilsradar.store import get_store, now  # noqa: E402

LAG_DAYS = 22


def main(argv=None) -> int:
    import pandas as pd

    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("parquet")
    p.add_argument("--overwrite", action="store_true", help="replace rulings that are already in the store")
    a = p.parse_args(argv)

    df = pd.read_parquet(a.parquet)
    df = df[df["duplicate_of"].isna() & df["has_full_text"]]
    st = get_store()
    have = {r["case_id"] for r in st.all("rulings", cols="case_id")}
    n_new = n_skip = 0
    df = df.astype(object).where(df.notna(), None)
    for r in df.itertuples(index=False):
        cid = caseids.normalize(r.docket_number or "")
        if not cid:
            continue
        if cid in have and not a.overwrite:
            n_skip += 1
            continue
        pub, src = r.publication_date, "opencaselaw"
        if not isinstance(pub, str) or not pub:
            pub = (date.fromisoformat(r.decision_date) + timedelta(days=LAG_DAYS)).isoformat()
            src = "opencaselaw_est"
        st.upsert("rulings", {
            "case_id": cid,
            "decision_date": r.decision_date,
            "publication_date": pub[:10],
            "legal_field": r.legal_area or "",
            "subject": (r.title or "").strip().rstrip(","),
            "language": r.language_detected or r.language,
            "url": r.source_url or "",
            "text": r.full_text,
            "source": src,
            "fetched_at": now(),
        })
        n_new += 1
    print(f"loaded {n_new} rulings, kept {n_skip} existing")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
