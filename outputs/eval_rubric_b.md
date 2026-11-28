Cutoff: score ≥ 50.0  ·  CSV: `backtest_v4_scores.csv`  ·  95% bootstrap CI in brackets

| split | rulings | positives | predicted | tp | recall | precision_lb | f2 | recall@30 | recall@60 | recall@100 | ap |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Q4/2025 | 1931 | 28 | 84 | 25 | 0.893 [0.76–1.00] | 0.298 | 0.638 [0.50–0.74] | 0.536 [0.36–0.73] | 0.750 | 0.964 | 0.445 [0.28–0.61] |
| Q1/2026 | 2004 | 31 | 118 | 27 | 0.871 [0.75–0.97] | 0.229 | 0.558 [0.45–0.65] | 0.290 [0.09–0.42] | 0.613 | 0.839 | 0.261 [0.17–0.36] |
| Q4+Q1 | 3935 | 58 | 202 | 52 | 0.897 [0.81–0.97] | 0.257 | 0.599 [0.51–0.67] | 0.121 [0.04–0.22] | 0.345 | 0.638 | 0.315 [0.23–0.40] |

Precision is a lower bound (Suva's labels are positive-only). Q3 is recall-only (summarised subset).
