# Report addendum: overnight evaluation run (paste-ready for section 6 of the technical report)

All numbers below come from `scripts/eval_harness.py` (one definition for every split, 1,000 bootstrap resamples,
fixed seed) on Apertus v1.5 **70B** scores of all 7,780 Federal Supreme Court rulings decided Jul 2025 to Jun 2026
(OpenCaseLaw texts, SHA-pinned in the analysis repo), unless marked otherwise. Precision is a lower bound because
Suva's labels are positive-only. Q3/2025 is recall-only: its positives are the 23 rulings Suva summarised.

## Wider recall gate (v4)

Every 9C ruling and every disability-insurance ruling now reaches the model (gated: Q4+Q1 621 → 855, Q2 362 → 484).
Gate recall stays 1.0 on all 58 listed and all 23 Q3 positives.

| | predicted | recall [95% CI] | F2 [95% CI] | recall@30 | AP |
|---|---|---|---|---|---|
| v3 shipped, Q4+Q1 (narrow gate) | 133 | 0.862 [0.77–0.94] | 0.685 [0.60–0.76] | 0.345 | 0.548 |
| v4, Q4+Q1 (wide gate) | 142 | 0.879 [0.79–0.96] | 0.682 [0.60–0.75] | 0.328 | 0.563 |
| v4, Q3/2025 held out, cutoff 64 | 78 | **0.739 [0.55–0.90]** | – | 0.435 | 0.350 |
| v4, Q3/2025 held out, cutoff 54 | 90 | 0.870 [0.71–1.00] | – | | |
| 8B model instead of 70B, Q4+Q1 | 78 | 0.672 [0.55–0.79] | 0.629 [0.52–0.73] | 0.379 | 0.558 |

The Q2 list moves from 80 to 84 rulings (75 shared; only 2 additions come from the wider gate, 9C_166/2025 and 9C_263/2026).

## Cutoff chosen across quarters

Fit the F2-best cutoff on one quarter, test on the other: Q4 → Q1 held-out F2 0.612 [0.49–0.73], Q1 → Q4 0.703
[0.58–0.79], mean **0.657**. A Q3 recall floor of 0.90 requires a cutoff of 44 (mean F2 0.630, Q2 list 124).
Between 52 and 64, F2 is flat (about 0.685) while Q3 recall rises from 0.74 to 0.87 going down to 54 (Q2 list 99).

## Prompt leakage, measured

The relevance prompt's topic list was distilled from all 60 Q4+Q1 picks. Re-distilling it from one quarter only and
testing on the other gives a mean held-out F2 of **0.637** (shipped prompt 0.657). Ranking quality is unchanged
(AP 0.515 vs 0.506 on Q1), but scores come out lower, so recall at a fixed cutoff drops. The honest cross-quarter F2
is therefore about 0.64.

## Date window

533 rulings were published Apr–Jun 2026 but decided earlier; 26 of them score high, and **11 of those 26 are already
on Suva's Q1 list** (all of Suva's Q1 picks published in April). That is direct evidence that Suva files by decision
date. Expected F2 (Q1 high-tier precision and recall): decision-date list 0.634 vs union 0.565 if Suva labels by
decision date; 0.489 vs 0.539 if by publication date. None of the 19 rulings published after Suva closed its Q1
list (8 May) scores high, so a narrow hedge adds nothing.

## Robustness

Red-team set of 51 edge cases from the labelled quarters (`tests/redteam/`): v3 0.941 (IV rulings with UVG impact
0.917, Suva named in passing 0.8); 8B 0.863 (IV 0.5).

## Models used

- Runtime: Apertus v1.5 70B (relevance, rubric B, summaries, judge) and 8B (ablation only), via the Swiss
  Keera/CSCS gateway; BM25 (no neural model) for similarity. A runtime allow-list refuses any other host, and CI
  greps for closed model APIs.
- Development only, never called by the app: AI coding assistants (Claude Code) were used to write code, run the
  evaluations and draft documentation.
