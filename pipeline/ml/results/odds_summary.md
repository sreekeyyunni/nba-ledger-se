# Odds backtest: do betting lines help the predictor?

Lower log loss is better. Accuracy = share of winners picked. 'Beats' = share of 5,000 resamples where the model's log loss is lower.

## Past seasons with closing lines (2023-2026, walk-forward)

| Model | Games | Accuracy | Log loss | Brier | Beats formula | Beats market |
|---|---|---|---|---|---|---|
| Market (closing line) | 154 | 60.4% | 0.6250 | 0.2187 | 71% | 0% |
| Formula replay (no injuries) | 154 | 62.3% | 0.6339 | 0.2216 | 0% | 29% |
| Logistic regression + market | 154 | 60.4% | 0.6532 | 0.2309 | 17% | 10% |
| Hist. gradient boosting + market | 154 | 55.2% | 0.6987 | 0.2522 | 1% | 1% |
| Market + formula blend | 154 | 61.0% | 0.8097 | 0.2583 | 0% | 0% |

By season:

| Model | 2023 | 2024 | 2025 | 2026 |
|---|---|---|---|---|
| Formula replay (no injuries) | 61.1% / 0.651 | 66.7% / 0.595 | 59.0% / 0.671 | 63.6% / 0.595 |
| Market (closing line) | 55.6% / 0.676 | 66.7% / 0.549 | 56.4% / 0.667 | 68.2% / 0.560 |
| Market + formula blend | 51.9% / 1.185 | 71.8% / 0.571 | 59.0% / 0.661 | 68.2% / 0.576 |
| Logistic regression + market | 53.7% / 0.676 | 66.7% / 0.645 | 61.5% / 0.630 | 63.6% / 0.653 |
| Hist. gradient boosting + market | 53.7% / 0.718 | 46.2% / 0.715 | 56.4% / 0.673 | 72.7% / 0.668 |

## This season vs. the formula's locked picks

| Model | Games | N | Accuracy | Log loss | Brier | Beats formula |
|---|---|---|---|---|---|---|
| Current formula (locked picks) | all | 356 | 65.4% | 0.6170 | 0.2128 | 0% |
| Market (closing line) | all | 356 | 66.9% | 0.5890 | 0.2035 | 99% |
| Market + formula blend (past-season weights) | all | 356 | 68.3% | 0.5876 | 0.2024 | 99% |
| Logistic regression + market | all | 356 | 65.4% | 0.6191 | 0.2145 | 41% |
| Hist. gradient boosting + market | all | 356 | 62.4% | 0.6410 | 0.2240 | 11% |
| Current formula (locked picks) | live | 320 | 65.3% | 0.6248 | 0.2161 | 0% |
| Market (closing line) | live | 320 | 66.6% | 0.5919 | 0.2049 | 99% |
| Market + formula blend (past-season weights) | live | 320 | 67.5% | 0.5912 | 0.2041 | 99% |
| Logistic regression + market | live | 320 | 65.3% | 0.6191 | 0.2145 | 70% |
| Hist. gradient boosting + market | live | 320 | 62.5% | 0.6379 | 0.2227 | 25% |

Blend weights (logit scale) from all past seasons: {'market': 0.8488870176242965, 'formula': 0.11487379039886866, 'intercept': -0.11982783691412811}
Blend weights fit on this season's locked picks (in-sample): {'market': 0.9294249009228309, 'formula': 0.19277243257135698, 'intercept': -0.16847164757252253}

Past lines: Bet Better, Closing odds vs results (Mendeley Data, doi:10.17632/5mygfmbjsj.1, CC BY 4.0). This season: ESPN (DraftKings) closing lines.
