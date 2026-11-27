"""Shared evaluation harness: one set of definitions for every relevance pipeline (reads CSVs only, no LLM calls).

    python scripts/eval_harness.py outputs/backtest_v4_scores.csv --name v4 --cutoff 64
    python scripts/eval_harness.py ../analysis/outputs/relevance_x.csv --id-col docket --score-col rule_score --cutoff 50

Input: any CSV with one row per ruling, a case id column (case_id or docket, e.g. 8C_691/2024), a score column
(higher = more relevant) and decision_date. Rulings missing from the CSV count as not predicted.

Positives:
- Q4/2025 and Q1/2026: Suva's list (judgements/BG_Urteile_2025_Q4_2026_Q1.xlsx), quarter as given there.
- Q3/2025: Suva's summaries (judgements/Export_*.html) whose ruling was decided Jul-Sep 2025. They are a subset of
  what Suva selected, so only recall is meaningful there (precision / F2 are not reported for Q3).

Metrics per quarter and for Q4+Q1 combined: recall, precision (a lower bound: labels are positive-only),
F2 at the cutoff, recall@30/60/100, average precision. 95% CIs from 1,000 bootstrap resamples of the rulings
(fixed seed, so a second run reproduces every number).
"""
from __future__ import annotations

import argparse
import csv
import json
import random
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from urteilsradar import caseids  # noqa: E402

QUARTERS = {
    "Q3/2025": ("2025-07-01", "2025-09-30"),
    "Q4/2025": ("2025-10-01", "2025-12-31"),
    "Q1/2026": ("2026-01-01", "2026-03-31"),
    "Q2/2026": ("2026-04-01", "2026-06-30"),
}
XLSX_QUARTER = {"2025 Q4": "Q4/2025", "2026 Q1": "Q1/2026"}
KS = (30, 60, 100)


def load_positives(judgements: Path) -> dict[str, str | None]:
    """case_id -> quarter label from the Excel (Q4/Q1), or None for summary-only rulings (quarter from decision date)."""
    import openpyxl

    pos: dict[str, str | None] = {}
    for f in sorted(judgements.glob("Export_*.html")):
        m = re.search(r"(\d{1,2}[A-Z])_(\d{1,4})_(\d{4})", f.stem)
        cid = f"{m.group(1)}_{int(m.group(2))}/{m.group(3)}" if m else None
        if cid:
            pos.setdefault(cid, None)
    for xlsx in judgements.glob("*.xlsx"):
        wb = openpyxl.load_workbook(xlsx, read_only=True)
        for ws in wb.worksheets:
            for row in ws.iter_rows(min_row=2, values_only=True):
                if row and row[1]:
                    cid = caseids.normalize(str(row[1]))
                    if cid:
                        pos[cid] = XLSX_QUARTER.get(str(row[0]).strip(), str(row[0]))
    return pos


def quarter_of(d: str) -> str | None:
    for q, (a, b) in QUARTERS.items():
        if a <= (d or "")[:10] <= b:
            return q
    return None


def fbeta(p: float, r: float, beta: float = 2.0) -> float:
    return 0.0 if p + r == 0 else (1 + beta**2) * p * r / (beta**2 * p + r)


def point_metrics(rows: list[tuple[float, int]], cutoff: float | None, ks=KS) -> dict:
    """rows: (score, is_positive). Ranking by score, ties broken by input order (stable)."""
    ranked = sorted(rows, key=lambda x: -x[0])
    n_pos = sum(y for _, y in ranked)
    out: dict = {"rulings": len(ranked), "positives": n_pos}
    if not n_pos:
        return out
    for k in ks:
        out[f"recall@{k}"] = sum(y for _, y in ranked[:k]) / n_pos
    hits, ap = 0, 0.0
    for i, (_, y) in enumerate(ranked, 1):
        if y:
            hits += 1
            ap += hits / i
    out["ap"] = ap / n_pos
    if cutoff is not None:
        pred = [y for s, y in ranked if s >= cutoff]
        tp = sum(pred)
        p = tp / len(pred) if pred else 0.0
        r = tp / n_pos
        out.update({"predicted": len(pred), "tp": tp, "recall": r, "precision_lb": p, "f2": fbeta(p, r)})
    return out


def bootstrap(rows, cutoff, n=1000, seed=20261128) -> dict:
    rnd = random.Random(seed)
    keys = [k for k in point_metrics(rows, cutoff) if k not in ("rulings", "positives", "predicted", "tp")]
    samples = {k: [] for k in keys}
    for _ in range(n):
        res = [rows[rnd.randrange(len(rows))] for _ in rows]
        m = point_metrics(res, cutoff)
        for k in keys:
            if k in m:
                samples[k].append(m[k])
    ci = {}
    for k, v in samples.items():
        if v:
            v.sort()
            ci[k] = [round(v[int(0.025 * len(v))], 3), round(v[min(len(v) - 1, int(0.975 * len(v)))], 3)]
    return ci


def evaluate(csv_path: Path, cutoff: float | None, id_col: str | None, score_col: str, judgements: Path,
             n_boot: int = 1000, pos_override: dict | None = None) -> dict:
    with csv_path.open(encoding="utf-8") as fh:
        data = list(csv.DictReader(fh))
    if not data:
        raise SystemExit("empty CSV")
    id_col = id_col or next(c for c in ("case_id", "docket") if c in data[0])
    pos = pos_override if pos_override is not None else load_positives(judgements)
    rows_by_q: dict[str, list] = {q: [] for q in QUARTERS}
    seen = {}
    for r in data:
        cid = caseids.normalize(r.get(id_col) or "")
        q = quarter_of(r.get("decision_date") or "")
        if not cid or not q or cid in seen:
            continue
        try:
            s = float(r.get(score_col) or 0)
        except ValueError:
            s = 0.0
        seen[cid] = q
        rows_by_q[q].append((cid, s))
    result = {"csv": str(csv_path), "score_col": score_col, "cutoff": cutoff, "bootstrap": n_boot, "quarters": {}}
    for q, items in rows_by_q.items():
        gold = {c for c, lab in pos.items() if (lab == q) or (lab is None and seen.get(c) == q)}
        if q == "Q3/2025":  # summary-only positives
            gold = {c for c, lab in pos.items() if lab is None and seen.get(c) == q}
        if not items:
            continue
        rows = [(s, int(c in gold)) for c, s in items]
        m = point_metrics(rows, cutoff)
        m["positives_listed"] = len({c for c, lab in pos.items() if lab == q} | gold)
        m["positives_missing_from_csv"] = sorted(c for c, lab in pos.items() if lab == q and c not in seen)
        if gold:
            m["ci95"] = bootstrap(rows, cutoff, n_boot)
            m["missed"] = sorted(c for c, s in items if c in gold and (cutoff is None or s < cutoff))
        if q == "Q3/2025":
            m["note"] = "recall only: Q3 positives are Suva's summaries, a subset of its picks"
            for k in ("precision_lb", "f2"):
                m.pop(k, None)
                m.get("ci95", {}).pop(k, None)
        result["quarters"][q] = m
    comb = [(s, int((pos.get(c) in ("Q4/2025", "Q1/2026")))) for q in ("Q4/2025", "Q1/2026") for c, s in rows_by_q[q]]
    if comb:
        m = point_metrics(comb, cutoff)
        m["ci95"] = bootstrap(comb, cutoff, n_boot)
        result["quarters"]["Q4+Q1"] = m
    return result


def fmt(v):
    return "" if v is None else f"{v:.3f}" if isinstance(v, float) else str(v)


def markdown(res: dict) -> str:
    cols = ["rulings", "positives", "predicted", "tp", "recall", "precision_lb", "f2", "recall@30", "recall@60", "recall@100", "ap"]
    lines = [f"Cutoff: score ≥ {res['cutoff']}  ·  CSV: `{Path(res['csv']).name}`  ·  95% bootstrap CI in brackets", "",
             "| split | " + " | ".join(cols) + " |", "|" + "---|" * (len(cols) + 1)]
    for q, m in res["quarters"].items():
        cells = []
        for c in cols:
            v = m.get(c)
            ci = m.get("ci95", {}).get(c)
            cells.append(fmt(v) + (f" [{ci[0]:.2f}–{ci[1]:.2f}]" if ci and c in ("recall", "f2", "recall@30", "ap") else ""))
        lines.append(f"| {q} | " + " | ".join(cells) + " |")
    lines.append("")
    lines.append("Precision is a lower bound (Suva's labels are positive-only). Q3 is recall-only (summarised subset).")
    return "\n".join(lines)


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description="Comparable recall / F2 / recall@k / AP with bootstrap CIs, per quarter.")
    p.add_argument("csv", type=Path)
    p.add_argument("--name", default=None, help="writes outputs/eval_<name>.json and .md")
    p.add_argument("--cutoff", type=float, default=None, help="predicted = score >= cutoff")
    p.add_argument("--score-col", default="score")
    p.add_argument("--id-col", default=None)
    p.add_argument("--judgements", type=Path, default=ROOT / "judgements")
    p.add_argument("--bootstrap", type=int, default=1000)
    a = p.parse_args(argv)
    res = evaluate(a.csv, a.cutoff, a.id_col, a.score_col, a.judgements, a.bootstrap)
    md = markdown(res)
    print(md)
    if a.name:
        out = ROOT / "outputs"
        out.mkdir(exist_ok=True)
        (out / f"eval_{a.name}.json").write_text(json.dumps(res, indent=1, ensure_ascii=False), encoding="utf-8")
        (out / f"eval_{a.name}.md").write_text(md + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
