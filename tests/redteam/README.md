# Red-team set

Edge cases from the labelled quarters (Q4/2025, Q1/2026), chosen from metadata and rule features only (never
from model scores), so every release is measured on the same hard cases:

| category | expected | why it is hard |
|---|---|---|
| suva_in_passing | not high | Suva is named (party or mention) but the ruling is not about accident insurance |
| procedural_8c | not high | 8C ruling that ends on admissibility only |
| iv_with_uvg_impact | high or moderate | disability-insurance ruling Suva selected (income comparison, evidence) |
| french_uvg_selected | high or moderate | French accident-insurance ruling Suva selected |
| italian | not high | Italian 8C/9C ruling not on Suva's list (few Italian examples in the prompt) |
| other_branch_8c | not high | 8C unemployment / social assistance ruling |

`label_source = suva_list` rows are Suva's own picks. `heuristic_needs_lawyer_check` rows assume "not on Suva's
list = not relevant" (positive-only labels); a lawyer should confirm them once and change `label_source` to `lawyer`.

Run: `python scripts/redteam.py outputs/backtest_<version>_scores.csv` (accuracy per category; exit 1 below the floor).
