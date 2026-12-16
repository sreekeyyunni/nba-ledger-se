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
| Formula + best ML blend | 381 | 64.3% | 0.6189 | 0.2145 | 56% |
| Current formula | 381 | 65.1% | 0.6195 | 0.2140 | 0% |
| Neural network | 381 | 63.3% | 0.6218 | 0.2159 | 38% |
| Linear regression on margin | 381 | 64.0% | 0.6244 | 0.2175 | 27% |
| Average of LR + boosting | 381 | 64.6% | 0.6260 | 0.2183 | 19% |
| Hist. gradient boosting (LightGBM-style) | 381 | 64.3% | 0.6260 | 0.2183 | 21% |
| Gradient boosting | 381 | 64.8% | 0.6267 | 0.2185 | 19% |
| Logistic regression | 381 | 63.8% | 0.6276 | 0.2188 | 16% |
| Extra trees | 381 | 64.8% | 0.6293 | 0.2190 | 7% |
| Random forest | 381 | 64.3% | 0.6309 | 0.2201 | 6% |
| Formula replay (no injuries) | 381 | 64.0% | 0.6310 | 0.2195 | 3% |
| k-nearest neighbors | 381 | 64.0% | 0.6320 | 0.2209 | 7% |
| Elo (hand-tuned) | 381 | 63.8% | 0.6636 | 0.2319 | 0% |
| Home team always | 381 | 51.2% | 0.6980 | 0.2524 | 0% |

Live picks only (made before tip-off with injury news):

| Model | Games | Accuracy | Log loss | Brier |
|---|---|---|---|---|
| Formula + best ML blend | 345 | 64.6% | 0.6245 | 0.2170 |
| Neural network | 345 | 62.9% | 0.6265 | 0.2180 |
| Current formula | 345 | 64.9% | 0.6270 | 0.2172 |
| Linear regression on margin | 345 | 64.6% | 0.6284 | 0.2192 |
| Average of LR + boosting | 345 | 64.9% | 0.6318 | 0.2208 |
| Logistic regression | 345 | 64.3% | 0.6320 | 0.2206 |
| Gradient boosting | 345 | 64.9% | 0.6328 | 0.2212 |
| Hist. gradient boosting (LightGBM-style) | 345 | 64.3% | 0.6332 | 0.2215 |
| Extra trees | 345 | 64.9% | 0.6340 | 0.2210 |
| k-nearest neighbors | 345 | 63.5% | 0.6349 | 0.2223 |
| Random forest | 345 | 64.3% | 0.6370 | 0.2228 |
| Formula replay (no injuries) | 345 | 64.1% | 0.6379 | 0.2224 |
| Elo (hand-tuned) | 345 | 64.3% | 0.6668 | 0.2326 |
| Home team always | 345 | 51.3% | 0.6977 | 0.2523 |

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
