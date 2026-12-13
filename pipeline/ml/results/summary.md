# ML backtest: game predictor

Lower log loss and Brier are better. Accuracy = share of winners picked.

## Past five seasons (2022-2026, about 6,000 games, walk-forward)

| Model | Accuracy | Log loss | Brier | Beats formula replay in resamples |
|---|---|---|---|---|
| Linear regression on margin | 66.0% | 0.6166 | 0.2140 | 94% |
| Logistic regression | 65.7% | 0.6173 | 0.2144 | 82% |
| Average of LR + boosting | 65.7% | 0.6182 | 0.2147 | 57% |
| Formula replay (no injuries) | 65.7% | 0.6184 | 0.2149 | 0% |
| Random forest | 65.7% | 0.6197 | 0.2153 | 14% |
| Extra trees | 65.7% | 0.6197 | 0.2153 | 12% |
| Hist. gradient boosting (LightGBM-style) | 65.3% | 0.6206 | 0.2157 | 5% |
| Gradient boosting | 65.7% | 0.6206 | 0.2156 | 5% |
| Neural network | 65.4% | 0.6208 | 0.2158 | 5% |
| k-nearest neighbors | 65.7% | 0.6242 | 0.2173 | 0% |
| Elo (hand-tuned) | 65.2% | 0.6403 | 0.2228 | 0% |
| Home team always | 55.4% | 0.6878 | 0.2473 | 0% |

## This season vs. the current formula's locked picks

| Model | Games | Accuracy | Log loss | Brier | Beats formula in resamples |
|---|---|---|---|---|---|
| Current formula | 364 | 65.1% | 0.6186 | 0.2136 | 0% |
| Formula + best ML blend | 364 | 64.3% | 0.6188 | 0.2145 | 47% |
| Neural network | 364 | 63.2% | 0.6223 | 0.2160 | 30% |
| Linear regression on margin | 364 | 64.0% | 0.6249 | 0.2177 | 21% |
| Hist. gradient boosting (LightGBM-style) | 364 | 64.6% | 0.6262 | 0.2184 | 18% |
| Average of LR + boosting | 364 | 64.6% | 0.6263 | 0.2184 | 17% |
| Gradient boosting | 364 | 65.1% | 0.6266 | 0.2184 | 16% |
| Logistic regression | 364 | 63.7% | 0.6279 | 0.2190 | 12% |
| Extra trees | 364 | 65.4% | 0.6295 | 0.2191 | 5% |
| Random forest | 364 | 64.6% | 0.6311 | 0.2202 | 5% |
| Formula replay (no injuries) | 364 | 64.0% | 0.6312 | 0.2195 | 1% |
| k-nearest neighbors | 364 | 63.7% | 0.6326 | 0.2212 | 5% |
| Elo (hand-tuned) | 364 | 63.7% | 0.6640 | 0.2320 | 0% |
| Home team always | 364 | 50.5% | 0.6996 | 0.2532 | 0% |

Live picks only (made before tip-off with injury news):

| Model | Games | Accuracy | Log loss | Brier |
|---|---|---|---|---|
| Formula + best ML blend | 328 | 64.6% | 0.6246 | 0.2170 |
| Current formula | 328 | 64.9% | 0.6264 | 0.2170 |
| Neural network | 328 | 62.8% | 0.6272 | 0.2182 |
| Linear regression on margin | 328 | 64.6% | 0.6290 | 0.2194 |
| Average of LR + boosting | 328 | 64.9% | 0.6322 | 0.2210 |
| Logistic regression | 328 | 64.3% | 0.6324 | 0.2208 |
| Gradient boosting | 328 | 65.2% | 0.6327 | 0.2211 |
| Hist. gradient boosting (LightGBM-style) | 328 | 64.6% | 0.6336 | 0.2216 |
| Extra trees | 328 | 65.5% | 0.6343 | 0.2211 |
| k-nearest neighbors | 328 | 63.1% | 0.6357 | 0.2226 |
| Random forest | 328 | 64.6% | 0.6372 | 0.2229 |
| Formula replay (no injuries) | 328 | 64.0% | 0.6383 | 0.2226 |
| Elo (hand-tuned) | 328 | 64.3% | 0.6675 | 0.2327 |
| Home team always | 328 | 50.6% | 0.6995 | 0.2531 |

Best ML model on past seasons: Linear regression on margin.

Settings picked on 2019-2021:

- Linear regression on margin: {'alpha': 100.0}
- Logistic regression: {'C': 0.01}
- Random forest: {'n': 400, 'leaf': 100, 'feats': 0.33}
- Extra trees: {'leaf': 50}
- Gradient boosting: {'n': 150, 'depth': 2, 'lr': 0.02}
- Hist. gradient boosting (LightGBM-style): {'it': 150, 'leaves': 7, 'lr': 0.02}
- Neural network: {'hidden': (32, 16), 'alpha': 1.0}
- k-nearest neighbors: {'k': 250}
