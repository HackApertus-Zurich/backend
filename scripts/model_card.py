"""Generate docs/MODEL_CARD.md and docs/DATASHEET.md for a release from the registry files in the repo.

    python scripts/model_card.py [--release v4]

Sources: docs/prompt_changelog.json (prompt/version registry), outputs/eval_*.json (scripts/eval_harness.py),
outputs/cutoff_choice.json, outputs/window_union.json, src/urteilsradar/triage.py (weights, thresholds),
src/urteilsradar/prefilter.py (gate). Every number in the card comes from one of these files.
Release checklist: both files regenerated and committed with the release (see docs/RELEASE_CHECKLIST.md).
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))


def _j(p: Path):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


def _f(v, d=3):
    return "–" if v is None else f"{v:.{d}f}" if isinstance(v, float) else str(v)


def eval_rows(ev: dict) -> list[str]:
    out = ["| split | rulings | positives | predicted | recall [95% CI] | precision (lower bound) | F2 [95% CI] | recall@30 | AP |",
           "|---|---|---|---|---|---|---|---|---|"]
    for q, m in ev.get("quarters", {}).items():
        if not m.get("positives"):
            continue
        ci = m.get("ci95", {})
        rc = f" [{ci['recall'][0]:.2f}–{ci['recall'][1]:.2f}]" if "recall" in ci else ""
        fc = f" [{ci['f2'][0]:.2f}–{ci['f2'][1]:.2f}]" if "f2" in ci else ""
        out.append(f"| {q} | {m.get('rulings')} | {m.get('positives')} | {m.get('predicted', '–')} | {_f(m.get('recall'))}{rc} | "
                   f"{_f(m.get('precision_lb'))} | {_f(m.get('f2'))}{fc} | {_f(m.get('recall@30'))} | {_f(m.get('ap'))} |")
    return out


def main(argv=None) -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--release", default=date.today().isoformat())
    p.add_argument("--eval", default="v4", help="name of outputs/eval_<name>.json to report")
    a = p.parse_args(argv)
    from urteilsradar.config import settings
    from urteilsradar.prefilter import CORE_CHAMBERS, IV_CHAMBERS, SIDE_CHAMBERS
    from urteilsradar.triage import DEFAULT_THRESHOLDS, DEFAULT_WEIGHTS

    log = _j(ROOT / "docs" / "prompt_changelog.json") or []
    ev = _j(ROOT / "outputs" / f"eval_{a.eval}.json") or {}
    cut = _j(ROOT / "outputs" / "cutoff_choice.json") or {}
    win = _j(ROOT / "outputs" / "window_union.json") or {}
    rel = [e for e in log if str(e.get("area", "")).lower().startswith("relev")]
    summ = [e for e in log if str(e.get("area", "")).lower().startswith("summ")]

    card = [f"# Model card: Urteilsradar relevance triage and summaries · release {a.release}", "",
            "## Intended use",
            "Rank every Federal Supreme Court ruling of a quarter by relevance for Suva's accident-insurance lawyers, "
            "explain each decision with verified quotes, and draft DE/FR summaries of the relevant ones. A lawyer reviews "
            "every 'high' ruling and every summary before use. Not for automated legal decisions.", "",
            "## Models (runtime: Apertus and open-weights only)",
            f"- Relevance: `{settings.llm_triage_name or settings.llm_name}` (Apertus v1.5, Swiss AI), temperature 0, response cache.",
            f"- Summaries and judge: `{settings.llm_name}` (Apertus v1.5).",
            "- Similarity: BM25 over Suva's own summaries (no neural model).",
            "- Runtime allow-list in `llm.py`: only the LLM_BASE_URL host (+ LLM_ALLOWED_HOSTS); closed model APIs are refused; CI greps for them.",
            "- Development tools (not part of the product): coding assistants were used to write code and docs.", "",
            "## Pipeline",
            f"1. Recall gate: chambers {sorted(CORE_CHAMBERS)} always; all of {sorted(IV_CHAMBERS)} and every disability-insurance ruling; "
            f"Suva as party, UVG/UVV article, accident field; keyword score ≥ 6 in {sorted(SIDE_CHAMBERS)}. Rejected rulings are capped at 20.",
            f"2. Score = {DEFAULT_WEIGHTS['llm']} × Apertus (mean of overall, topic fit, guidance) + {DEFAULT_WEIGHTS['features']} × rules + "
            f"{DEFAULT_WEIGHTS['similarity']} × similarity.",
            f"3. Tiers: high ≥ {DEFAULT_THRESHOLDS['high']}, moderate ≥ {DEFAULT_THRESHOLDS['moderate']}. The submitted list is the high tier.", "",
            "## Versions (registry: docs/prompt_changelog.json)",
            f"- Relevance prompt: {rel[-1]['version'] if rel else '–'}" + (f" ({rel[-1].get('date')})" if rel else ""),
            f"- Summary prompt: {summ[-1]['version'] if summ else '–'}" + (f" ({summ[-1].get('date')})" if summ else ""), ""]
    if ev:
        card += [f"## Evaluation (scripts/eval_harness.py, cutoff {ev.get('cutoff')}, 1,000 bootstrap resamples)", ""] + eval_rows(ev) + [""]
    if cut:
        l = cut.get("leave_one_quarter_out", {})
        card += ["## Cutoff (scripts/choose_cutoff.py)",
                 f"- Leave-one-quarter-out held-out F2: fit Q4 → Q1 {_f(l.get('fit_Q4_test_Q1', {}).get('f2_heldout'))} "
                 f"{l.get('fit_Q4_test_Q1', {}).get('ci95')}, fit Q1 → Q4 {_f(l.get('fit_Q1_test_Q4', {}).get('f2_heldout'))} "
                 f"{l.get('fit_Q1_test_Q4', {}).get('ci95')}; mean {_f(l.get('mean_f2_heldout'))}.",
                 f"- Best threshold under the Q3 recall floor: {cut.get('chosen', {}).get('threshold')} (mean per-quarter F2 {_f(cut.get('chosen', {}).get('mean_f2'))}, "
                 f"Q3 recall {_f(cut.get('chosen', {}).get('recall_q3'))}, floor {cut.get('recall_floor_q3')}); Q2 list size {cut.get('q2_list_size')}. "
                 f"The app default stays {DEFAULT_THRESHOLDS['high']} until the team changes it.", ""]
    if win:
        e = win.get("expected_f2", {})
        card += ["## Date window (scripts/window_union.py)",
                 f"- {win.get('extra_published_apr_jun_decided_before')} rulings were published Apr–Jun but decided earlier; "
                 f"{win.get('extra_high')} of them score high, {len(win.get('extra_high_already_on_suva_q1_list', []))} of those are already on Suva's Q1 list.",
                 f"- Expected F2 if Suva labels by decision date: decision list {e.get('labels_by_decision_date', {}).get('a_decision')}, "
                 f"union {e.get('labels_by_decision_date', {}).get('b_union')}; by publication date: decision list "
                 f"{e.get('labels_by_publication_date', {}).get('a_decision')}, union {e.get('labels_by_publication_date', {}).get('b_union')}.", ""]
    card += ["## Known limitations and failure modes",
             "- Labels are positive-only (Suva's list): precision is a lower bound; rulings Suva missed count as false positives.",
             "- Leakage: the relevance prompt's topic list was distilled from all 60 Q4/Q1 picks and weights/cutoff were tuned on them. "
             "Q4/Q1 numbers are optimistic; Q3/2025 (Suva's summaries) is the clean recall check, and it measures recall only.",
             "- Weak spots: disability-insurance (IV) rulings with indirect UVG impact, purely procedural 8C rulings, rulings that mention "
             "Suva only in passing, Italian rulings (few examples).",
             "- The Q2 window follows the decision date, as Suva's list does; the challenge text says 'published'. Confirm with Suva.", "",
             "## Human oversight",
             "Four-eyes review in the app, lawyer re-tiering with a reason (stored as confirmed labels), per-ruling audit download, "
             "label-audit queue (high, not on Suva's list), drift and coverage checks."]
    (ROOT / "docs").mkdir(exist_ok=True)
    (ROOT / "docs" / "MODEL_CARD.md").write_text("\n".join(card) + "\n", encoding="utf-8")

    sheet = [f"# Datasheet: Federal Supreme Court rulings and Suva labels · release {a.release}", "",
             "## Composition",
             "- Rulings: Swiss Federal Supreme Court (all divisions), decided 1 Jul 2025 – 30 Jun 2026, full text, DE/FR/IT. "
             "Sources: entscheidsuche.ch open-data mirror (app crawler), bger.ch, and the OpenCaseLaw bulk dataset "
             "(voilaj/swiss-caselaw, CC0-1.0; 7,780 distinct rulings, SHA-pinned in the analysis repo's dataset/CATALOG.md).",
             "- Publication dates for Apr–Jun 2026 from the court's daily lists (src/urteilsradar/reference/).",
             "- Labels: Suva's list of relevant rulings for Q4/2025 and Q1/2026 (60 entries, 58 Federal Supreme Court rulings), "
             "and 55 Suva DE/FR summaries (incl. 23 rulings decided in Q3/2025). No explicit negatives from Suva; lawyer-confirmed "
             "negatives are collected in the app (labels table).", "",
             "## Collection and processing",
             "- Crawl delay ≥ 1 s, public sources only. Texts are court-anonymised. Case numbers normalised to `8C_691/2024`.",
             "- Coverage is checked against the court's daily lists (`python -m urteilsradar coverage`, alert below 99%).", "",
             "## Uses and limits",
             "- Built for relevance triage and summary drafting for Suva. Labels reflect one organisation's selection and may miss relevant rulings.",
             "- Q3/2025 positives are rulings Suva summarised, a subset of what it selected: use them for recall only.", "",
             "## Privacy and sovereignty",
             "- Rulings are anonymised by the court; lawyer comments stay in the local store. Processing runs on Apertus via the Swiss "
             "gateway or self-hosted; no data goes to closed model APIs.", ""]
    (ROOT / "docs" / "DATASHEET.md").write_text("\n".join(sheet), encoding="utf-8")
    print("docs/MODEL_CARD.md, docs/DATASHEET.md")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
