Cutoff: score ≥ 64.0  ·  CSV: `backtest_v3_scores.csv`  ·  95% bootstrap CI in brackets

| split | rulings | positives | predicted | tp | recall | precision_lb | f2 | recall@30 | recall@60 | recall@100 | ap |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Q4/2025 | 1930 | 28 | 57 | 26 | 0.929 [0.82–1.00] | 0.456 | 0.769 [0.65–0.85] | 0.750 [0.59–0.90] | 0.929 | 1.000 | 0.727 [0.54–0.90] |
| Q1/2026 | 2004 | 31 | 76 | 25 | 0.806 [0.66–0.93] | 0.329 | 0.625 [0.50–0.73] | 0.516 [0.36–0.68] | 0.710 | 0.935 | 0.479 [0.33–0.69] |
| Q4+Q1 | 3934 | 58 | 133 | 50 | 0.862 [0.77–0.94] | 0.376 | 0.685 [0.60–0.76] | 0.345 [0.23–0.44] | 0.603 | 0.759 | 0.548 [0.42–0.70] |

Precision is a lower bound (Suva's labels are positive-only). Q3 is recall-only (summarised subset).
