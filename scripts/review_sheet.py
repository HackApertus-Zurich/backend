"""Review sheet for rulings where the two pipelines disagree (lawyer decides; nothing is re-tiered here).

    python scripts/review_sheet.py --analysis-csv ../analysis/outputs/relevance_target_2026Q2.csv [case ids ...]

Without case ids it lists every Q2 ruling the analysis pipeline puts in its top tier ('review'/score >= 70)
that the app does not rank high. Writes outputs/review_sheet_disagreements.md (one block per ruling with both
scores, both reasons, verified quotes and an empty decision line) and a CSV with the same rows.
"""
from __future__ import annotations

import argparse
import csv
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from urteilsradar import caseids  # noqa: E402
from urteilsradar.store import get_store  # noqa: E402
from urteilsradar.triage import effective_tier  # noqa: E402

DEFAULT_IDS = ["8C_10/2026", "8C_255/2025", "8C_347/2025", "8C_580/2025", "8C_602/2025", "8C_729/2025", "8F_21/2025",
               "9C_110/2026", "9C_166/2025", "9C_355/2025", "9C_366/2025", "9C_375/2025"]


def main(argv=None) -> int:
    p = argparse.ArgumentParser()
    p.add_argument("case_ids", nargs="*")
    p.add_argument("--analysis-csv", type=Path)
    p.add_argument("--analysis-min", type=float, default=70.0)
    a = p.parse_args(argv)
    st = get_store()
    other = {}
    if a.analysis_csv and a.analysis_csv.exists():
        for r in csv.DictReader(a.analysis_csv.open(encoding="utf-8")):
            cid = caseids.normalize(r.get("docket") or "")
            if cid:
                other[cid] = r
    ids = [caseids.normalize(c) for c in a.case_ids] or list(DEFAULT_IDS)
    if not a.case_ids and other:
        for cid, r in other.items():
            try:
                hi = float(r.get("llm_score") or 0) >= a.analysis_min
            except ValueError:
                hi = False
            t = st.get("triage", cid) or {}
            if hi and effective_tier(t) != "high" and cid not in ids:
                ids.append(cid)
    md = ["# Review sheet: rulings the two pipelines rank differently", "",
          "Decide per ruling: **include** (high), **review** (moderate) or **exclude**, with one sentence of reason. "
          "Enter the decision in the app (Triage → ruling → re-tier) so it lands in the audit log.", ""]
    rows = []
    for cid in ids:
        r = st.get("rulings", cid) or {}
        t = st.get("triage", cid) or {}
        f = t.get("features") or {}
        o = other.get(cid, {})
        rows.append({"case_id": cid, "decision_date": r.get("decision_date"), "publication_date": r.get("publication_date"),
                     "field": r.get("legal_field") or r.get("subject"), "app_score": t.get("score"), "app_tier": effective_tier(t) if t else "",
                     "app_gate": t.get("prefilter_pass"), "analysis_llm_score": o.get("llm_score"), "analysis_triage": o.get("triage"),
                     "decision": "", "note": ""})
        md += [f"## {cid}  ·  decided {r.get('decision_date')}  ·  {r.get('subject') or r.get('legal_field') or ''}", "",
               f"- App: score **{t.get('score')}**, tier **{effective_tier(t) if t else 'not scored'}**, gate {'pass' if t.get('prefilter_pass') else 'reject'} "
               f"(model {f.get('llm_overall')}, topic fit {f.get('topic_fit')}, guidance {f.get('guidance')}, rules {f.get('feature_score')})",
               f"- App reason: {t.get('reason') or '-'}"]
        for q in (t.get("quotes") or [])[:3]:
            md.append(f"  - E. {q.get('consideration')}: «{q.get('passage')[:300]}»")
        if o:
            md += [f"- Analysis pipeline: score **{float(o.get('llm_score') or 0):.0f}**, triage {o.get('triage')}, category {o.get('category')}",
                   f"- Analysis reason: {o.get('reason_de') or o.get('triage_reason') or '-'}"]
        md += [f"- Link: {r.get('url') or ''}", "", "**Decision:** ☐ include ☐ review ☐ exclude  ·  **Reason:** ____________", ""]
    out = ROOT / "outputs"
    (out / "review_sheet_disagreements.md").write_text("\n".join(md), encoding="utf-8")
    with (out / "review_sheet_disagreements.csv").open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=list(rows[0]))
        w.writeheader(); w.writerows(rows)
    print(f"{len(rows)} rulings -> outputs/review_sheet_disagreements.md")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
