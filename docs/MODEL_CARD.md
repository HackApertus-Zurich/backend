# Model card: Urteilsradar relevance triage and summaries · release v4-candidate

## Intended use
Rank every Federal Supreme Court ruling of a quarter by relevance for Suva's accident-insurance lawyers, explain each decision with verified quotes, and draft DE/FR summaries of the relevant ones. A lawyer reviews every 'high' ruling and every summary before use. Not for automated legal decisions.

## Models (runtime: Apertus and open-weights only)
- Relevance: `apertus-v1-5-70b` (Apertus v1.5, Swiss AI), temperature 0, response cache.
- Summaries and judge: `apertus-v1-5-70b` (Apertus v1.5).
- Similarity: BM25 over Suva's own summaries (no neural model).
- Runtime allow-list in `llm.py`: only the LLM_BASE_URL host (+ LLM_ALLOWED_HOSTS); closed model APIs are refused; CI greps for them.
- Development tools (not part of the product): coding assistants were used to write code and docs.

## Pipeline
1. Recall gate: chambers ['8C'] always; all of ['9C'] and every disability-insurance ruling; Suva as party, UVG/UVV article, accident field; keyword score ≥ 6 in ['1C', '2C', '4A', '6B', '9C']. Rejected rulings are capped at 20.
2. Score = 0.65 × Apertus (mean of overall, topic fit, guidance) + 0.25 × rules + 0.1 × similarity.
3. Tiers: high ≥ 64.0, moderate ≥ 45.0. The submitted list is the high tier.

## Versions (registry: docs/prompt_changelog.json)
- Relevance prompt: triage v3 (2026-11-27)
- Summary prompt: summary v4 (2026-11-27)

## Evaluation (scripts/eval_harness.py, cutoff 64.0, 1,000 bootstrap resamples)

| split | rulings | positives | predicted | recall [95% CI] | precision (lower bound) | F2 [95% CI] | recall@30 | AP |
|---|---|---|---|---|---|---|---|---|
| Q3/2025 | 1749 | 23 | 78 | 0.739 [0.55–0.90] | – | – | 0.435 | 0.350 |
| Q4/2025 | 1931 | 28 | 61 | 0.929 [0.81–1.00] | 0.426 | 0.751 [0.64–0.84] | 0.750 | 0.723 |
| Q1/2026 | 2004 | 31 | 81 | 0.839 [0.69–0.96] | 0.321 | 0.634 [0.51–0.74] | 0.516 | 0.506 |
| Q4+Q1 | 3935 | 58 | 142 | 0.879 [0.79–0.96] | 0.359 | 0.682 [0.60–0.75] | 0.328 | 0.563 |

## Cutoff (scripts/choose_cutoff.py)
- Leave-one-quarter-out held-out F2: fit Q4 → Q1 0.612 [0.491, 0.728], fit Q1 → Q4 0.703 [0.578, 0.792]; mean 0.657.
- Best threshold under the Q3 recall floor: 44 (mean per-quarter F2 0.630, Q3 recall 0.913, floor 0.9); Q2 list size 124. The app default stays 64.0 until the team changes it.

## Date window (scripts/window_union.py)
- 533 rulings were published Apr–Jun but decided earlier; 26 of them score high, 11 of those are already on Suva's Q1 list.
- Expected F2 if Suva labels by decision date: decision list 0.634, union 0.565; by publication date: decision list 0.489, union 0.539.

## Known limitations and failure modes
- Labels are positive-only (Suva's list): precision is a lower bound; rulings Suva missed count as false positives.
- Leakage: the relevance prompt's topic list was distilled from all 60 Q4/Q1 picks and weights/cutoff were tuned on them. Q4/Q1 numbers are optimistic; Q3/2025 (Suva's summaries) is the clean recall check, and it measures recall only.
- Weak spots: disability-insurance (IV) rulings with indirect UVG impact, purely procedural 8C rulings, rulings that mention Suva only in passing, Italian rulings (few examples).
- The Q2 window follows the decision date, as Suva's list does; the challenge text says 'published'. Confirm with Suva.

## Human oversight
Four-eyes review in the app, lawyer re-tiering with a reason (stored as confirmed labels), per-ruling audit download, label-audit queue (high, not on Suva's list), drift and coverage checks.
