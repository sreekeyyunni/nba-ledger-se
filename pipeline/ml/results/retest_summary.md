# Retest: does knowing who's missing make the predictor better?

Dataset: `ml/data/dataset.csv`, 6267 games with both a box score and a closing line (seasons 2022-2027; season = the year it ends). ESPN scores disagreed with the results file in 0 games.

Walk-forward by season: each season is predicted by models trained only on earlier seasons. Lower log loss is better. 'Beats' = share of 5,000 resamples where the model's log loss is lower.

## Past seasons (2023-2026)

| Model | Games | Accuracy | Log loss | Brier | Beats line | Beats formula |
|---|---|---|---|---|---|---|
| Betting line only | 4670 | 68.0% | 0.5959 | 0.2050 | 0% | 100% |
| Line + who's missing | 4670 | 67.7% | 0.5981 | 0.2060 | 2% | 100% |
| Line + schedule + form + who's missing | 4670 | 67.3% | 0.5998 | 0.2068 | 0% | 100% |
| Formula + who's missing | 4670 | 66.0% | 0.6103 | 0.2115 | 0% | 100% |
| Form + schedule + who's missing (no line) | 4670 | 65.9% | 0.6119 | 0.2122 | 0% | 99% |
| Boosting on everything | 4670 | 66.3% | 0.6154 | 0.2132 | 0% | 81% |
| Formula replay (no injuries) | 4670 | 65.3% | 0.6192 | 0.2153 | 0% | 0% |

By season (accuracy / log loss):

| Model | 2023 | 2024 | 2025 | 2026 | 2027 |
|---|---|---|---|---|---|
| Betting line only | 65.8% / 0.624 | 69.1% / 0.582 | 69.5% / 0.582 | 67.4% / 0.596 | 66.8% / 0.589 |
| Formula replay (no injuries) | 62.6% / 0.644 | 65.6% / 0.610 | 66.4% / 0.606 | 67.0% / 0.616 | 64.1% / 0.632 |
| Formula + who's missing | 62.4% / 0.641 | 66.2% / 0.604 | 67.4% / 0.593 | 68.3% / 0.601 | 64.1% / 0.620 |
| Form + schedule + who's missing (no line) | 62.7% / 0.644 | 66.3% / 0.602 | 67.0% / 0.595 | 67.7% / 0.606 | 63.8% / 0.624 |
| Line + who's missing | 64.7% / 0.628 | 68.9% / 0.582 | 69.2% / 0.588 | 67.9% / 0.594 | 67.8% / 0.588 |
| Line + schedule + form + who's missing | 64.3% / 0.635 | 69.4% / 0.581 | 67.9% / 0.589 | 67.5% / 0.593 | 66.5% / 0.589 |
| Boosting on everything | 62.6% / 0.656 | 68.0% / 0.601 | 68.0% / 0.600 | 66.7% / 0.602 | 66.5% / 0.602 |

## What a missing player is worth

- Each point of missing game score moves the final margin by about -0.15 points for the home side and 0.10 for the road side (on top of the formula, 5040 games). A typical star is worth 15-25 game-score points.
- On top of the closing line, the same signal is worth -0.02 points per game-score point: close to zero means the line already prices who's out.

- Games with star out (either team): 1827; line 69.3%, formula replay 66.1%, formula + who's missing 68.5%
- Games with no star out: 3213; line 67.1%, formula replay 64.7%, formula + who's missing 64.3%

## This season vs. the formula's locked picks (370 games)

| Model | Accuracy | Log loss | Brier | Beats line |
|---|---|---|---|---|
| Line + who's missing | 67.8% | 0.5880 | 0.2032 | 61% |
| Betting line only | 66.8% | 0.5888 | 0.2035 | 0% |
| Line + schedule + form + who's missing | 66.5% | 0.5891 | 0.2034 | 47% |
| Boosting on everything | 66.5% | 0.6018 | 0.2084 | 1% |
| Formula's locked picks (with injuries) | 65.4% | 0.6193 | 0.2139 | 1% |
| Formula + who's missing | 64.1% | 0.6204 | 0.2155 | 0% |
| Form + schedule + who's missing (no line) | 63.8% | 0.6238 | 0.2174 | 0% |
| Formula replay (no injuries) | 64.1% | 0.6315 | 0.2197 | 0% |

Caveat: who was missing is read from each game's box score, so late scratches count even when they came after the line closed. Sources: Bet Better closing odds (Mendeley Data, doi:10.17632/5mygfmbjsj.1, CC BY 4.0), ESPN closing lines and box scores, results from ml/data/games_history.csv.
