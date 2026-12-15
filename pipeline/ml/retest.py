"""
Retest the game predictor on the richer dataset: python ml/retest.py (run from pipeline/)

Builds ml/data/dataset.csv, one row per regular-season game since 2021-22, joining:
  results              ml/data/games_history.csv + this season's schedule (ml/backtest.py)
  closing line         Bet Better (past seasons) and ESPN closes (this season), as in ml/odds_backtest.py
  rest, back-to-backs, 3-in-4, road trips, recent form, Elo, opponent-adjusted margin, the formula's
                       own margin replayed without injuries (ml/features.py)
  who was missing      ESPN box scores (ml/fetch_boxscores.py -> ml/availability.py)

Then scores, walk-forward by season (each season predicted by models trained on earlier seasons
only; 2021-22 is training only):
  Betting line only, the formula replay, and logistic / boosting models that add who was missing,
  schedule and form, with and without the line. This season, the same models are also compared with
  the formula's real locked picks (which counted injuries) in outputs/predictions_log.csv (read only).

Writes ml/results/retest_summary.md and ml/results/retest_metrics.csv.
"""
import csv
import sys
import warnings
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from availability import AVAIL_FEATURES, build as build_avail, load_box, results as espn_results  # noqa: E402
from backtest import CURRENT, LOG, load_games, metrics, read_csv  # noqa: E402
from features import FEATURES, build_features  # noqa: E402
from odds_backtest import logit, market_lookup  # noqa: E402
from rosters import roster_ratings  # noqa: E402

from sklearn.ensemble import HistGradientBoostingClassifier  # noqa: E402
from sklearn.linear_model import LinearRegression, LogisticRegression  # noqa: E402
from sklearn.pipeline import make_pipeline  # noqa: E402
from sklearn.preprocessing import StandardScaler  # noqa: E402

warnings.filterwarnings("ignore")
DATASET = Path("ml/data/dataset.csv")
RESULTS = Path("ml/results")
FIRST = 2022
SEED = 7

SCHED = ["rest_h", "rest_a", "b2b_h", "b2b_a", "three_in_four_h", "three_in_four_a", "road_h", "road_a"]
FORM = ["elo_diff", "srs_diff", "mov_shrunk_diff", "last10_diff", "last5_diff", "prior_diff", "winpct_diff",
        "roster_diff", "formula_margin"]
LINE = ["market_logit"]


def logistic(C=0.1):
    return make_pipeline(StandardScaler(), LogisticRegression(C=C, max_iter=3000))


def boosting():
    return HistGradientBoostingClassifier(max_iter=200, max_leaf_nodes=7, learning_rate=0.04,
                                          l2_regularization=1.0, min_samples_leaf=60, random_state=SEED)


WITH_MISSING = "Formula + who's missing"
MODELS = {   # name -> (columns, model maker); None = use a column as the probability directly
    "Betting line only": (None, "market_prob"),
    "Formula replay (no injuries)": (None, "formula_prob"),
    "Formula + who's missing": (["formula_margin"] + AVAIL_FEATURES, logistic),
    "Form + schedule + who's missing (no line)": (FORM + SCHED + AVAIL_FEATURES, logistic),
    "Line + who's missing": (LINE + AVAIL_FEATURES, logistic),
    "Line + schedule + form + who's missing": (LINE + FORM + SCHED + AVAIL_FEATURES, logistic),
    "Boosting on everything": (LINE + FORM + SCHED + AVAIL_FEATURES, boosting),
}


def build_dataset():
    games = load_games()
    roster = roster_ratings(sorted({g["season"] for g in games}))
    feats = build_features(games, roster)
    box, seasons = load_box()
    avail = build_avail(box, seasons)
    espn = espn_results(box)
    mkt, _ = market_lookup()
    rows, mismatch = [], 0
    for g, f in zip(games, feats):
        if g["season"] < FIRST or f["home_win"] is None:
            continue
        k = (g["date"], g["away"], g["home"])
        if k in espn and espn[k] != (float(g["away_pts"]), float(g["home_pts"])):
            mismatch += 1
        r = {"season": g["season"], "date": g["date"], "away": g["away"], "home": g["home"],
             "away_pts": g["away_pts"], "home_pts": g["home_pts"], "home_win": f["home_win"],
             "home_margin": float(g["home_pts"]) - float(g["away_pts"]),
             "market_prob": mkt.get(k, ""), "formula_prob": f["formula_prob"], "elo_prob": f["elo_prob"],
             **{c: f[c] for c in FEATURES}, "has_box": int(k in avail),
             **{c: avail.get(k, {}).get(c, "") for c in AVAIL_FEATURES}}
        rows.append(r)
    DATASET.parent.mkdir(parents=True, exist_ok=True)
    with open(DATASET, "w", newline="") as fh:
        w = csv.DictWriter(fh, list(rows[0]), lineterminator="\n")
        w.writeheader()
        for r in rows:
            w.writerow({c: (f"{v:.4f}" if isinstance(v, float) else v) for c, v in r.items()})
    print(f"dataset: {len(rows)} games, {sum(r['has_box'] for r in rows)} with box scores, "
          f"{sum(r['market_prob'] != '' for r in rows)} with a closing line; "
          f"{mismatch} ESPN vs results-file score mismatches")
    return rows, mismatch


def main():
    rows, mismatch = build_dataset()
    rows = [r for r in rows if r["has_box"] and r["market_prob"] != ""]
    season = np.array([r["season"] for r in rows])
    y = np.array([r["home_win"] for r in rows])
    margin = np.array([r["home_margin"] for r in rows])
    col = {c: np.array([float(r[c]) for r in rows]) for c in
           set(FEATURES + AVAIL_FEATURES + ["market_prob", "formula_prob"])}
    col["market_logit"] = logit(col["market_prob"])
    seasons = sorted(set(season.tolist()))
    print("usable games by season:", {s: int((season == s).sum()) for s in seasons})
    tests = [s for s in seasons if s > FIRST]
    preds = {n: np.full(len(y), np.nan) for n in MODELS}
    for s in tests:
        tr, te = season < s, season == s
        for n, (cols, maker) in MODELS.items():
            if cols is None:
                preds[n][te] = col[maker][te]
                continue
            X = np.column_stack([col[c] for c in cols])
            preds[n][te] = maker().fit(X[tr], y[tr]).predict_proba(X[te])[:, 1]
        print(f"  season {s}: trained on {tr.sum()}, scored {te.sum()}")

    rng = np.random.default_rng(SEED)

    def ll(p, yy):
        p = np.clip(p, 1e-6, 1 - 1e-6)
        return -(yy * np.log(p) + (1 - yy) * np.log(1 - p))

    def beats(p, base, yy):
        d = ll(p, yy) - ll(base, yy)
        draws = rng.integers(0, len(d), size=(5000, len(d)))
        return float((d[draws].mean(axis=1) < 0).mean())

    past = [s for s in tests if s < CURRENT]
    pm = np.isin(season, past)
    line, replay = col["market_prob"], col["formula_prob"]
    out = []
    for n in MODELS:
        for s in tests:
            m = season == s
            out.append({"model": n, "season": s, **metrics(y[m], preds[n][m])})
        if past:
            out.append({"model": n, "season": f"{past[0]}-{past[-1]}", **metrics(y[pm], preds[n][pm]),
                        "beats_line": beats(preds[n][pm], line[pm], y[pm]),
                        "beats_formula": beats(preds[n][pm], replay[pm], y[pm])})

    # How much is a missing player worth, and does the line already know?
    allm = np.isin(season, tests)
    pts = LinearRegression().fit(np.column_stack([col["formula_margin"][allm], col["miss_val_h"][allm],
                                                  col["miss_val_a"][allm]]), margin[allm])
    star = (col["star_out_h"] == 1) | (col["star_out_a"] == 1)
    line_pts = LinearRegression().fit(np.column_stack([col["market_logit"][allm], col["miss_val_diff"][allm]]),
                                      margin[allm])
    groups = {"star out (either team)": star & allm, "no star out": ~star & allm}

    # This season vs. the formula's real locked picks
    log = {(r["date"], r["away"], r["home"]): r for r in read_csv(LOG)}
    cur = []
    idx = np.array([i for i, r in enumerate(rows) if r["season"] == CURRENT and (r["date"], r["away"], r["home"]) in log])
    if len(idx):
        fp = np.array([float(log[(rows[i]["date"], rows[i]["away"], rows[i]["home"])]["home_prob"]) for i in idx])
        cand = {"Formula's locked picks (with injuries)": fp, **{n: preds[n][idx] for n in MODELS}}
        for n, p in cand.items():
            cur.append({"model": n, **metrics(y[idx], p), "beats_line": beats(p, line[idx], y[idx])})

    RESULTS.mkdir(parents=True, exist_ok=True)
    with open(RESULTS / "retest_metrics.csv", "w", newline="") as fh:
        keys = ["model", "season", "n", "accuracy", "log_loss", "brier", "beats_line", "beats_formula"]
        w = csv.DictWriter(fh, keys, extrasaction="ignore", lineterminator="\n")
        w.writeheader()
        for r in out:
            w.writerow({k: (f"{v:.4f}" if isinstance(v, float) else v) for k, v in r.items()})
        for r in cur:
            w.writerow({**{k: (f"{v:.4f}" if isinstance(v, float) else v) for k, v in r.items()}, "season": f"{CURRENT} locked"})

    L = ["# Retest: does knowing who's missing make the predictor better?", "",
         f"Dataset: `ml/data/dataset.csv`, {len(rows)} games with both a box score and a closing line "
         f"(seasons {seasons[0]}-{seasons[-1]}; season = the year it ends). ESPN scores disagreed with the "
         f"results file in {mismatch} games.", "",
         "Walk-forward by season: each season is predicted by models trained only on earlier seasons. "
         "Lower log loss is better. 'Beats' = share of 5,000 resamples where the model's log loss is lower.", ""]
    if past:
        L += [f"## Past seasons ({past[0]}-{past[-1]})", "",
              "| Model | Games | Accuracy | Log loss | Brier | Beats line | Beats formula |", "|---|---|---|---|---|---|---|"]
        for r in sorted((r for r in out if "beats_line" in r), key=lambda r: r["log_loss"]):
            L.append(f"| {r['model']} | {r['n']} | {r['accuracy']:.1%} | {r['log_loss']:.4f} | {r['brier']:.4f} | "
                     f"{r['beats_line']:.0%} | {r['beats_formula']:.0%} |")
        L += ["", "By season (accuracy / log loss):", "", "| Model | " + " | ".join(map(str, tests)) + " |",
              "|---|" + "---|" * len(tests)]
        for n in MODELS:
            L.append(f"| {n} | " + " | ".join(f"{r['accuracy']:.1%} / {r['log_loss']:.3f}" for r in out
                                             if r["model"] == n and r["season"] in tests) + " |")
    L += ["", "## What a missing player is worth", "",
          f"- Each point of missing game score moves the final margin by about "
          f"{pts.coef_[1]:.2f} points for the home side and {pts.coef_[2]:.2f} for the road side "
          f"(on top of the formula, {int(allm.sum())} games). A typical star is worth 15-25 game-score points.",
          f"- On top of the closing line, the same signal is worth {line_pts.coef_[1]:.2f} points per game-score "
          f"point: close to zero means the line already prices who's out.", ""]
    for g, m in groups.items():
        if m.sum():
            L.append(f"- Games with {g}: {int(m.sum())}; line {metrics(y[m], line[m])['accuracy']:.1%}, "
                     f"formula replay {metrics(y[m], replay[m])['accuracy']:.1%}, "
                     f"formula + who's missing {metrics(y[m], preds[WITH_MISSING][m])['accuracy']:.1%}")
    if cur:
        L += ["", f"## This season vs. the formula's locked picks ({len(idx)} games)", "",
              "| Model | Accuracy | Log loss | Brier | Beats line |", "|---|---|---|---|---|"]
        for r in sorted(cur, key=lambda r: r["log_loss"]):
            L.append(f"| {r['model']} | {r['accuracy']:.1%} | {r['log_loss']:.4f} | {r['brier']:.4f} | {r['beats_line']:.0%} |")
    L += ["", "Caveat: who was missing is read from each game's box score, so late scratches count even when they "
          "came after the line closed. Sources: Bet Better closing odds (Mendeley Data, doi:10.17632/5mygfmbjsj.1, "
          "CC BY 4.0), ESPN closing lines and box scores, results from ml/data/games_history.csv."]
    (RESULTS / "retest_summary.md").write_text("\n".join(L) + "\n")
    print((RESULTS / "retest_summary.md").read_text())


if __name__ == "__main__":
    main()
