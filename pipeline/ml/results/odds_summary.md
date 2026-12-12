# Odds backtest: do betting lines help the predictor?

Lower log loss is better. Accuracy = share of winners picked. 'Beats' = share of 5,000 resamples where the model's log loss is lower.

## Past seasons with closing lines (2023-2026, walk-forward)

| Model | Games | Accuracy | Log loss | Brier | Beats formula | Beats market |
|---|---|---|---|---|---|---|
| Market (closing line) | 4670 | 68.0% | 0.5959 | 0.2050 | 100% | 0% |
| Market + formula blend | 4670 | 68.1% | 0.5976 | 0.2057 | 100% | 0% |
| Logistic regression + market | 4670 | 67.3% | 0.6001 | 0.2069 | 100% | 0% |
| Hist. gradient boosting + market | 4670 | 66.4% | 0.6144 | 0.2126 | 89% | 0% |
| Formula replay (no injuries) | 4670 | 65.3% | 0.6192 | 0.2153 | 0% | 0% |

By season:

| Model | 2023 | 2024 | 2025 | 2026 |
|---|---|---|---|---|
| Formula replay (no injuries) | 62.6% / 0.644 | 65.6% / 0.610 | 66.4% / 0.606 | 67.0% / 0.616 |
| Market (closing line) | 65.8% / 0.624 | 69.1% / 0.582 | 69.5% / 0.582 | 67.4% / 0.596 |
| Market + formula blend | 65.7% / 0.630 | 69.1% / 0.582 | 69.7% / 0.583 | 67.6% / 0.596 |
| Logistic regression + market | 64.6% / 0.632 | 69.0% / 0.586 | 68.4% / 0.585 | 67.4% / 0.597 |
| Hist. gradient boosting + market | 63.0% / 0.659 | 68.1% / 0.597 | 67.6% / 0.596 | 67.0% / 0.604 |

## This season vs. the formula's locked picks

| Model | Games | N | Accuracy | Log loss | Brier | Beats formula |
|---|---|---|---|---|---|---|
| Current formula (locked picks) | all | 356 | 65.4% | 0.6170 | 0.2128 | 0% |
| Market (closing line) | all | 356 | 66.9% | 0.5890 | 0.2035 | 99% |
| Market + formula blend (past-season weights) | all | 356 | 66.9% | 0.5881 | 0.2032 | 99% |
| Logistic regression + market | all | 356 | 68.0% | 0.5950 | 0.2059 | 98% |
| Hist. gradient boosting + market | all | 356 | 65.4% | 0.6009 | 0.2077 | 90% |
| Current formula (locked picks) | live | 320 | 65.3% | 0.6248 | 0.2161 | 0% |
| Market (closing line) | live | 320 | 66.6% | 0.5919 | 0.2049 | 99% |
| Market + formula blend (past-season weights) | live | 320 | 66.9% | 0.5913 | 0.2046 | 99% |
| Logistic regression + market | live | 320 | 68.1% | 0.5975 | 0.2070 | 99% |
| Hist. gradient boosting + market | live | 320 | 64.7% | 0.6057 | 0.2098 | 92% |

Blend weights (logit scale) from all past seasons: {'market': 1.0338093506115724, 'formula': -0.011604702968651112, 'intercept': -0.032366629580769454}
Blend weights fit on this season's locked picks (in-sample): {'market': 0.9294249009228309, 'formula': 0.19277243257135698, 'intercept': -0.16847164757252253}

Past lines: Bet Better, Closing odds vs results (Mendeley Data, doi:10.17632/5mygfmbjsj.1, CC BY 4.0). This season: ESPN (DraftKings) closing lines.
