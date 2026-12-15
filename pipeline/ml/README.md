# ML backtest for the game predictor

An experiment, not part of the nightly run. It asks: would a machine-learning model
pick games better than the hand-built formula in `pipeline/predict.py`?

- `fetch_history.py`, `fetch_rosters.py`: one-time Basketball Reference downloads (results and
  player stats, 2015-16 to 2025-26), cached in `data/`. Run on GitHub by `.github/workflows/ml-backtest.yml`.
- `features.py`: what a model knows before tip-off, from earlier dates only (Elo, opponent-adjusted
  margin, recent form, rest, preseason roster strength, and the formula's own margin replayed without injuries).
- `rosters.py`: preseason roster ratings, the formula's way (last season's WS/48 x minutes).
- `backtest.py`: trains each model on past seasons only, scores 2021-22 to 2025-26 season by season,
  then scores this season against the formula's locked picks in `outputs/predictions_log.csv` (read only).
- `results/`: `summary.md` (tables), `metrics.csv`, `h2h_2026_27.csv`, `picks_2026_27.csv`.

## Verdict (Nov 25, 2026)

No model clearly beats the formula, so live picks stay as they are.

- Over 6,183 games (2022-2026), the fancy models (random forest, gradient boosting, neural net,
  k-NN) did worse than a replay of the formula. Plain linear and logistic regression did a hair
  better: 66.0% vs. 65.7% of winners, about 4 more right picks a season.
- This season (260 games), the real formula, which also knows injuries, is level with the best
  models: 68.8% for both, log loss 0.594 vs. 0.593.
- The formula is already close to the best simple model. Better inputs (injuries, lineups) are more
  likely to help than a fancier algorithm.

Caveat: past rosters come from each season's stats page, so a player who never played that season
is missing. That helps the formula replay and the models equally.

## Odds backtest (Dec 12, 2026)

`fetch_market.py` downloads past closing lines once (Bet Better, "Closing odds vs results",
Mendeley Data doi:10.17632/5mygfmbjsj.1, CC BY 4.0, 2021-22 to 2025-26), `../odds.py` fills this
season's ESPN (DraftKings) closing lines, and `odds_backtest.py` compares the line, the formula and
blends. Run by `.github/workflows/odds-backtest.yml`. Results in `results/odds_summary.md`.

Verdict: the betting line beats the formula clearly. 2022-23 to 2025-26 (4,670 games): line 68.0% /
log loss 0.596, formula replay 65.3% / 0.619. This season (356 games): line 66.9% / 0.589, locked
formula picks 65.4% / 0.617. Adding the formula on top of the line barely helps, so the live
predictor now leans almost fully on the line (`MARKET_BLEND` in `predict.py`). Caveat: live picks
lock with the morning line, a bit less sharp than the closing line tested here.

## Richer dataset and retest (Dec 15, 2026)

- `fetch_boxscores.py`: ESPN box scores for every regular-season game since 2021-22 and this season, one row
  per listed player including who did not play and why, in `data/espn_box/<season>.csv.gz`. Fetched once per
  game; a stopped run resumes.
- `availability.py`: who was missing, from earlier games only: value of rotation players who sat, their usual
  minutes, star out, how many of the top 3 sat.
- `retest.py`: builds `data/dataset.csv` (one row per game: result, closing line, rest, back-to-backs, form,
  Elo, the formula's replayed margin, who was missing) and scores the line, the formula and logistic / boosting
  models walk-forward by season, plus this season against the locked picks. Results in
  `results/retest_summary.md` and `retest_metrics.csv`. Run by `.github/workflows/ml-dataset.yml`.
- Going forward, `../injury_log.py` keeps the pregame injury list (`../data/injury_history.csv`), so a later
  test can use what was known before tip-off instead of the box score.
