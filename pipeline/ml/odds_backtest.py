"""
Do betting lines make the game predictor better? python ml/odds_backtest.py (from pipeline/)

Data:
  ml/data/market_history.csv   past closing lines (ml/fetch_market.py, Bet Better / Mendeley, CC BY 4.0)
  data/odds.csv                this season's lines (pipeline/odds.py: ESPN DraftKings closing line,
                               and the pregame line the live predictor uses)
  plus everything ml/backtest.py uses (results, roster ratings, the formula's locked picks, read only).

Compared, walk-forward by season (each season scored with weights learned on earlier seasons only):
  Formula replay            the live formula without injuries (ml/features.py)
  Market                    the closing line's win probability
  Market + formula blend    logistic regression on logit(market) and logit(formula)
  Logistic / boosting + market   the ML models from ml/backtest.py with the market as an extra input
This season, the real formula's locked picks (with injuries) are compared with the closing line
and a blend whose weights come from past seasons, and the blend weight is fit on this season too.

Writes ml/results/odds_summary.md, odds_metrics.csv, odds_blend.json.
"""
import csv
import json
import sys
import warnings
from datetime import date, timedelta
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from backtest import CURRENT, LOG, load_games, metrics, read_csv  # noqa: E402
from features import FEATURES, build_features  # noqa: E402
from rosters import roster_ratings  # noqa: E402

from sklearn.ensemble import HistGradientBoostingClassifier  # noqa: E402
from sklearn.linear_model import LogisticRegression  # noqa: E402
from sklearn.pipeline import make_pipeline  # noqa: E402
from sklearn.preprocessing import StandardScaler  # noqa: E402

warnings.filterwarnings("ignore")
MARKET = Path("ml/data/market_history.csv")
ODDS = Path("data/odds.csv")
RESULTS = Path("ml/results")
SEED = 7


def logit(p):
    p = np.clip(np.asarray(p, float), 1e-4, 1 - 1e-4)
    return np.log(p / (1 - p))


def market_lookup():
    """(date, away, home) -> closing home win prob. Past seasons from Bet Better, this season ESPN close."""
    m = {}
    if MARKET.exists():
        for r in read_csv(MARKET):
            d = date.fromisoformat(r["date"])
            for dd in ((d,) if r["has_time"] == "1" else (d, d - timedelta(days=1))):   # a UTC date can be a day late
                m.setdefault((dd.isoformat(), r["away"], r["home"]), float(r["home_prob"]))
    pregame = {}
    if ODDS.exists():
        for r in read_csv(ODDS):
            k = (r["date"], r["away"], r["home"])
            if r["kind"] == "close":
                m[k] = float(r["home_prob"])
            elif r["kind"] == "pregame":
                pregame[k] = float(r["home_prob"])
    return m, pregame


def blend_fit(lm, lf, y):
    lr = LogisticRegression(C=100.0, max_iter=2000).fit(np.column_stack([lm, lf]), y)
    return lr


def main():
    games = load_games()
    roster = roster_ratings(sorted({g["season"] for g in games}))
    feats = build_features(games, roster)
    X = np.array([[f[k] for k in FEATURES] for f in feats])
    y = np.array([f["home_win"] if f["home_win"] is not None else -1 for f in feats])
    season = np.array([g["season"] for g in games])
    replay = np.array([f["formula_prob"] for f in feats])
    mkt, pregame = market_lookup()
    mp = np.array([mkt.get((g["date"], g["away"], g["home"]), np.nan) for g in games])
    has = (y >= 0) & ~np.isnan(mp)
    seasons = sorted({int(s) for s in season[has]})
    print("games with a closing line by season:",
          {s: int((has & (season == s)).sum()) for s in seasons})
    past = [s for s in seasons if s < CURRENT]
    if len(past) < 2:
        sys.exit("need at least two past seasons with lines")

    Xm = np.column_stack([X, logit(mp)])
    names = ["Formula replay (no injuries)", "Market (closing line)", "Market + formula blend",
             "Logistic regression + market", "Hist. gradient boosting + market"]
    preds = {n: np.full(len(y), np.nan) for n in names}
    weights = {}
    for s in past[1:] + ([CURRENT] if CURRENT in seasons else []):
        tr = has & (season < s) & (season >= past[0])
        te = has & (season == s)
        preds["Formula replay (no injuries)"][te] = replay[te]
        preds["Market (closing line)"][te] = mp[te]
        b = blend_fit(logit(mp[tr]), logit(replay[tr]), y[tr])
        weights[s] = [float(b.coef_[0][0]), float(b.coef_[0][1]), float(b.intercept_[0])]
        preds["Market + formula blend"][te] = b.predict_proba(np.column_stack([logit(mp[te]), logit(replay[te])]))[:, 1]
        lr = make_pipeline(StandardScaler(), LogisticRegression(C=0.01, max_iter=2000)).fit(Xm[tr], y[tr])
        preds["Logistic regression + market"][te] = lr.predict_proba(Xm[te])[:, 1]
        hb = HistGradientBoostingClassifier(max_iter=150, max_leaf_nodes=7, learning_rate=0.05,
                                            l2_regularization=1.0, min_samples_leaf=50, random_state=SEED)
        preds["Hist. gradient boosting + market"][te] = hb.fit(Xm[tr], y[tr]).predict_proba(Xm[te])[:, 1]
        print(f"  season {s}: trained on {tr.sum()}, scored {te.sum()}, blend weights {weights[s]}")

    rng = np.random.default_rng(SEED)

    def ll(p, yy):
        p = np.clip(p, 1e-6, 1 - 1e-6)
        return -(yy * np.log(p) + (1 - yy) * np.log(1 - p))

    def better_share(p, base, yy):
        d = ll(p, yy) - ll(base, yy)
        draws = rng.integers(0, len(d), size=(5000, len(d)))
        return float((d[draws].mean(axis=1) < 0).mean())

    rows = []
    scored = [s for s in past[1:]]
    pm = np.isin(season, scored) & has
    for n in names:
        for s in scored:
            m = (season == s) & has
            rows.append({"model": n, "season": s, **metrics(y[m], preds[n][m])})
        rows.append({"model": n, "season": f"{scored[0]}-{scored[-1]}", **metrics(y[pm], preds[n][pm]),
                     "beats_formula": better_share(preds[n][pm], replay[pm], y[pm]),
                     "beats_market": better_share(preds[n][pm], mp[pm], y[pm])})

    # this season: the real formula (locked picks, with injuries) vs. the line
    log = {(r["date"], r["away"], r["home"]): r for r in read_csv(LOG)}
    idx = [i for i, g in enumerate(games) if g["season"] == CURRENT and has[i] and (g["date"], g["away"], g["home"]) in log]
    cur = []
    final_w = None
    if idx:
        idx = np.array(idx)
        yc = y[idx]
        fp = np.array([float(log[(games[i]["date"], games[i]["away"], games[i]["home"])]["home_prob"]) for i in idx])
        live = np.array([log[(games[i]["date"], games[i]["away"], games[i]["home"])]["mode"] == "live" for i in idx])
        allpast = has & np.isin(season, past)
        b = blend_fit(logit(mp[allpast]), logit(replay[allpast]), y[allpast])
        final_w = {"market": float(b.coef_[0][0]), "formula": float(b.coef_[0][1]), "intercept": float(b.intercept_[0])}
        bl = b.predict_proba(np.column_stack([logit(mp[idx]), logit(fp)]))[:, 1]
        # the same blend fit on this season's own locked picks (in-sample, so optimistic)
        b2 = blend_fit(logit(mp[idx]), logit(fp), yc)
        this_w = {"market": float(b2.coef_[0][0]), "formula": float(b2.coef_[0][1]), "intercept": float(b2.intercept_[0])}
        cand = {"Current formula (locked picks)": fp, "Market (closing line)": mp[idx],
                "Market + formula blend (past-season weights)": bl}
        for n in ("Logistic regression + market", "Hist. gradient boosting + market"):
            cand[n] = preds[n][idx]
        for subset, mask in (("all", np.ones(len(idx), bool)), ("live", live)):
            for n, p in cand.items():
                cur.append({"model": n, "games": subset, **metrics(yc[mask], p[mask]),
                            "beats_formula": better_share(p[mask], fp[mask], yc[mask])})
        # pregame lines (what the live predictor will actually see) vs. close, where both exist
        pg = np.array([pregame.get((games[i]["date"], games[i]["away"], games[i]["home"]), np.nan) for i in idx])
        if (~np.isnan(pg)).sum():
            m = ~np.isnan(pg)
            cur.append({"model": "Market (pregame line, 4:30pm)", "games": "with pregame line", **metrics(yc[m], pg[m]),
                        "beats_formula": better_share(pg[m], fp[m], yc[m])})
            cur.append({"model": "Current formula (locked picks)", "games": "with pregame line", **metrics(yc[m], fp[m]),
                        "beats_formula": 0.0})
    else:
        this_w = None

    RESULTS.mkdir(parents=True, exist_ok=True)
    with open(RESULTS / "odds_metrics.csv", "w", newline="") as f:
        keys = ["model", "season", "games", "n", "accuracy", "log_loss", "brier", "beats_formula", "beats_market"]
        w = csv.DictWriter(f, fieldnames=keys)
        w.writeheader()
        for r in rows + cur:
            w.writerow({k: (f"{v:.4f}" if isinstance(v, float) else v) for k, v in r.items()})
    (RESULTS / "odds_blend.json").write_text(json.dumps(
        {"weights_by_test_season": weights, "all_past_seasons": final_w, "this_season_in_sample": this_w}, indent=1))

    L = ["# Odds backtest: do betting lines help the predictor?", "",
         "Lower log loss is better. Accuracy = share of winners picked. 'Beats' = share of 5,000 resamples "
         "where the model's log loss is lower.", "",
         f"## Past seasons with closing lines ({scored[0]}-{scored[-1]}, walk-forward)", "",
         "| Model | Games | Accuracy | Log loss | Brier | Beats formula | Beats market |", "|---|---|---|---|---|---|---|"]
    for r in sorted((r for r in rows if "beats_formula" in r), key=lambda r: r["log_loss"]):
        L.append(f"| {r['model']} | {r['n']} | {r['accuracy']:.1%} | {r['log_loss']:.4f} | {r['brier']:.4f} | "
                 f"{r['beats_formula']:.0%} | {r['beats_market']:.0%} |")
    L += ["", "By season:", "", "| Model | " + " | ".join(str(s) for s in scored) + " |",
          "|---|" + "---|" * len(scored)]
    for n in names:
        L.append(f"| {n} | " + " | ".join(f"{r['accuracy']:.1%} / {r['log_loss']:.3f}" for r in rows
                                         if r["model"] == n and r["season"] in scored) + " |")
    if cur:
        L += ["", "## This season vs. the formula's locked picks", "",
              "| Model | Games | N | Accuracy | Log loss | Brier | Beats formula |", "|---|---|---|---|---|---|---|"]
        for r in cur:
            L.append(f"| {r['model']} | {r['games']} | {r['n']} | {r['accuracy']:.1%} | {r['log_loss']:.4f} | "
                     f"{r['brier']:.4f} | {r['beats_formula']:.0%} |")
    L += ["", f"Blend weights (logit scale) from all past seasons: {final_w}",
          f"Blend weights fit on this season's locked picks (in-sample): {this_w}", "",
          "Past lines: Bet Better, Closing odds vs results (Mendeley Data, doi:10.17632/5mygfmbjsj.1, CC BY 4.0). "
          "This season: ESPN (DraftKings) closing lines."]
    (RESULTS / "odds_summary.md").write_text("\n".join(L) + "\n")
    print((RESULTS / "odds_summary.md").read_text())


if __name__ == "__main__":
    main()
