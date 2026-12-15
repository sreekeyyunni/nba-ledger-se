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
| Formula + best ML blend | 374 | 64.2% | 0.6208 | 0.2154 | 52% |
| Current formula | 374 | 65.0% | 0.6211 | 0.2147 | 0% |
| Neural network | 374 | 63.1% | 0.6242 | 0.2169 | 33% |
| Linear regression on margin | 374 | 63.9% | 0.6266 | 0.2185 | 24% |
| Hist. gradient boosting (LightGBM-style) | 374 | 64.2% | 0.6281 | 0.2192 | 19% |
| Average of LR + boosting | 374 | 64.4% | 0.6283 | 0.2193 | 17% |
| Gradient boosting | 374 | 64.7% | 0.6288 | 0.2194 | 17% |
| Logistic regression | 374 | 63.6% | 0.6302 | 0.2199 | 13% |
| Extra trees | 374 | 64.7% | 0.6317 | 0.2201 | 5% |
| Random forest | 374 | 64.2% | 0.6329 | 0.2210 | 6% |
| k-nearest neighbors | 374 | 63.9% | 0.6335 | 0.2216 | 7% |
| Formula replay (no injuries) | 374 | 63.9% | 0.6340 | 0.2207 | 1% |
| Elo (hand-tuned) | 374 | 63.6% | 0.6651 | 0.2325 | 0% |
| Home team always | 374 | 51.1% | 0.6983 | 0.2526 | 0% |

Live picks only (made before tip-off with injury news):

| Model | Games | Accuracy | Log loss | Brier |
|---|---|---|---|---|
| Formula + best ML blend | 338 | 64.5% | 0.6268 | 0.2180 |
| Current formula | 338 | 64.8% | 0.6289 | 0.2181 |
| Neural network | 338 | 62.7% | 0.6293 | 0.2192 |
| Linear regression on margin | 338 | 64.5% | 0.6310 | 0.2203 |
| Average of LR + boosting | 338 | 64.8% | 0.6345 | 0.2220 |
| Logistic regression | 338 | 64.2% | 0.6350 | 0.2219 |
| Gradient boosting | 338 | 64.8% | 0.6352 | 0.2223 |
| Hist. gradient boosting (LightGBM-style) | 338 | 64.2% | 0.6357 | 0.2226 |
| k-nearest neighbors | 338 | 63.3% | 0.6367 | 0.2231 |
| Extra trees | 338 | 64.8% | 0.6367 | 0.2222 |
| Random forest | 338 | 64.2% | 0.6394 | 0.2239 |
| Formula replay (no injuries) | 338 | 63.9% | 0.6413 | 0.2239 |
| Elo (hand-tuned) | 338 | 64.2% | 0.6686 | 0.2332 |
| Home team always | 338 | 51.2% | 0.6980 | 0.2524 |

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
