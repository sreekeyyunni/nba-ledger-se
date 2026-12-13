"""
Fits pipeline/data/style_calibration.json for pipeline/play_styles.py and prints how
close the ESPN-derived play styles come to NBA.com's: python scripts/calibrate_styles.py

Reference: the Mac's last NBA.com pull (Synergy play types and tracking), kept in
pipeline/data/nba_com_2026-12-07/. The ESPN play-by-play is cut at the same date.
Run it again only if a newer NBA.com pull is ever dropped into that folder.

Writes, for players and teams:
- *_split: each player's / team's NBA.com split of on-ball play between pick-and-roll
  ball handler and isolation, and of catch-and-shoot play between spot-up, off-screen
  and handoff (ESPN can't tell these apart)
- *_scale: a line (a, b) per derived column that puts it on NBA.com's scale
- *_models: linear models for the columns ESPN can't see at all (drives, passes,
  touches, time of possession, rim defense, team touches), with 5-fold
  cross-validated correlation in the printout
"""
import csv
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))
import play_styles as ps  # noqa: E402

REF = ROOT / "pipeline" / "data" / "nba_com_2026-12-07"
THROUGH = "2026-12-07"
MIN_MP = 300          # players with at least this many minutes fit the lines and models

PLAYER_MODELS = {
    "drives_pg": ["drive_fga_pg", "fta_pg", "usg_min", "ra_fga_pg", "ast_pg", "three_fga_pg"],
    "passes_pg": ["min_pg", "ast_pg", "astp_min", "usg_min", "tov_pg", "cs_fga_pg", "ra_fga_pg"],
    "touches_pg": ["min_pg", "ast_pg", "fga_pg", "tov_pg", "astp_min", "usg_min", "dreb_pg"],
    "time_of_poss_pg": ["astp_min", "usg_min", "ast_pg", "pu_fga_pg", "drive_fga_pg", "min_pg"],
    "rim_dfga_pg": ["min_pg", "blk_pg", "blk_min", "dreb_pg", "oreb_pg", "three_fga_pg", "ra_fga_pg"],
    "rim_dfg_pct": ["blkp", "trbp", "three_fga_pg"],
}
# team columns ESPN can't see: keep the last NBA.com value (team identity changes slowly)
TEAM_FROZEN = ["paint_touches_pg", "elbow_touches_pg", "post_touches_pg"]
FREEZE_BELOW = 0.5   # a derived team column that correlates less than this with NBA.com is frozen too
RANGES = {"rim_dfg_pct": (0.4, 0.85)}


def f(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def splits(row, pre=""):
    """NBA.com shares within the on-ball and catch-and-shoot families."""
    def v(k):
        return f(row.get(f"{pre}{k}_poss")) if not pre else f(row.get(f"{pre}{k}_freq"))
    out = {}
    iso, prbh = v("iso") or 0, v("prbh") or 0
    if iso + prbh > 0:
        out["iso_share"] = round(iso / (iso + prbh), 3)
    spot, scr, hof = v("spotup") or 0, v("offscreen") or 0, v("handoff") or 0
    if spot + scr + hof > 0:
        out["offscreen_share"] = round(scr / (spot + scr + hof), 3)
        out["handoff_share"] = round(hof / (spot + scr + hof), 3)
    return out


def fit_line(x, y):
    a, b = np.polyfit(x, y, 1)
    return [round(float(a), 5), round(float(b), 5)]


def fit_model(X, y, names, folds=5):
    X1 = np.column_stack([X, np.ones(len(X))])
    pred = np.zeros(len(y))
    idx = np.arange(len(y))
    for k in range(folds):
        test = idx % folds == k
        w, *_ = np.linalg.lstsq(X1[~test], y[~test], rcond=None)
        pred[test] = X1[test] @ w
    w, *_ = np.linalg.lstsq(X1, y, rcond=None)
    return ({"w": {n: round(float(c), 5) for n, c in zip(names, w[:-1])}, "b": round(float(w[-1]), 5)},
            float(np.corrcoef(pred, y)[0, 1]))


def main():
    ref_players = list(csv.DictReader(open(REF / "player_styles.csv")))
    ref_teams = {r["Team"]: r for r in csv.DictReader(open(REF / "team_styles.csv"))}
    cal = {"note": "Fitted by scripts/calibrate_styles.py on NBA.com data through 2026-12-07.",
           "player_split": {}, "team_split": {}}
    for r in ref_players:
        s = splits(r)
        if s:
            cal["player_split"][ps.normalize(r["Player"])] = s
    for team, r in ref_teams.items():
        cal["team_split"][team] = splits(r, "off_")
    totals = [sum(f(r.get(f"{k}_poss")) or 0 for r in ref_players) for k in ("iso", "prbh", "spotup", "offscreen", "handoff")]
    cal["league_split"] = {"iso_share": round(totals[0] / (totals[0] + totals[1]), 3),
                           "offscreen_share": round(totals[3] / sum(totals[2:]), 3),
                           "handoff_share": round(totals[4] / sum(totals[2:]), 3)}
    ps.LEAGUE_SPLIT.update(cal["league_split"])

    games = ps.load_games(THROUGH)
    players, teams = ps.derive(games, ps.read_advanced(), cal)
    report = []

    # players: lines for derived columns, models for the rest
    ref = {ps.normalize(r["Player"]): r for r in ref_players if r["season"] == ps.SEASON}
    keys = [k for k in ref if k in players and (f(ref[k]["mp"]) or 0) >= MIN_MP]
    cal["player_scale"], cal["player_models"] = {}, {}
    skip = {"Player", "Team", "season", "mp", "poss"} | {f"{k}_poss" for k in ps.PLAY_TYPES}
    for c in [c for c in ps.PLAYER_COLS if c not in skip and c not in PLAYER_MODELS]:
        pts = [(players[k][2].get(c), f(ref[k].get(c))) for k in keys]
        pts = [(x, y) for x, y in pts if x is not None and y is not None]
        if len(pts) < 20:
            report.append((c, len(pts), None, "too few"))
            continue
        x, y = np.array(pts).T
        r = float(np.corrcoef(x, y)[0, 1])
        line = fit_line(x, y)   # a weak link gives a flat line: values pulled toward the average
        if c in ("fga_pg", "dreb_pg", "oreb_pg") or c.endswith(("_share", "_fg_pct", "_pct")) and c not in (
                "stl_pct", "blk_pct", "usg_pct", "ast_pct", "reb_pct"):
            line = [1.0, 0.0]     # same measure as NBA.com's: no rescaling
        cal["player_scale"][c] = line
        report.append((c, len(pts), r, "scaled" if line != [1.0, 0.0] else "as is"))
    for c, names in PLAYER_MODELS.items():
        rows = [(players[k][3], f(ref[k].get(c))) for k in keys]
        rows = [(fe, y) for fe, y in rows if y is not None]
        X = np.array([[fe.get(n, 0.0) for n in names] for fe, _ in rows])
        y = np.array([y for _, y in rows])
        m, r = fit_model(X, y, names)
        if c in RANGES:
            m["range"] = list(RANGES[c])
        cal["player_models"][c] = m
        report.append((c, len(rows), r, "model (cross-validated)"))

    # teams (drives and passes are their players' modelled values, summed in play_styles.derive)
    players, teams = ps.derive(games, ps.read_advanced(), cal)
    cal["team_scale"], cal["team_frozen"] = {}, {}
    tkeys = [t for t in ref_teams if t in teams]

    def freeze(c):
        cal["team_frozen"][c] = {t: f(ref_teams[t].get(c)) for t in ref_teams}
    for c in TEAM_FROZEN:
        freeze(c)
        report.append(("team " + c, len(tkeys), None, "frozen at NBA.com Dec 7"))
    for c in [c for c in ps.TEAM_COLS if c != "Team" and c not in TEAM_FROZEN]:
        pts = [(teams[t][0].get(c), f(ref_teams[t].get(c))) for t in tkeys]
        pts = [(x, y) for x, y in pts if x is not None and y is not None]
        x, y = np.array(pts).T
        r = float(np.corrcoef(x, y)[0, 1])
        if r < FREEZE_BELOW:
            freeze(c)
            report.append(("team " + c, len(pts), r, "frozen at NBA.com Dec 7"))
            continue
        line = fit_line(x, y)
        if c.endswith(("_share", "_fg_pct")):
            line = [1.0, 0.0]
        cal["team_scale"][c] = line
        report.append(("team " + c, len(pts), r, "scaled" if line != [1.0, 0.0] else "as is"))

    out = ROOT / "pipeline" / "data" / "style_calibration.json"
    json.dump(cal, open(out, "w"), indent=1, sort_keys=True)
    print(f"{len(games)} games through {THROUGH}; {len(keys)} players with {MIN_MP}+ minutes; wrote {out.name}")
    print(f"{'column':30s} {'n':>4s} {'r':>6s}  how")
    for c, n, r, how in report:
        print(f"{c:30s} {n:4d} {'' if r is None else f'{r:6.3f}'}  {how}")


if __name__ == "__main__":
    main()
