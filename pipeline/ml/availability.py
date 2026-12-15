"""
Who was missing: player-availability features from ESPN box scores (ml/fetch_boxscores.py).

For each game and each team, using only games from earlier dates to rate players:

  rotation    players who played for this team (and no other since) in its last 10 games
              and average 12+ minutes
  value       a player's average game score this season, padded with 5 games of last
              season's average (4.0 if he has none), so early-season ratings aren't noise
  miss_val    total value of rotation players who did not play in this game
  miss_min    their usual minutes
  star_out    1 if the team's most valuable rotation player did not play
  top3_out    how many of its three most valuable rotation players did not play

Caveat: "did not play" is read from the game's own box score, so a late scratch counts even
if it was announced after the closing line, and a player hurt mid-game counts as playing.
Most absences are known before tip-off, so this is close to what a bettor knew, not exact.
pipeline/data/injury_history.csv (since Dec 2026) records the pregame list for an exact version.
"""
import csv
import gzip
from collections import defaultdict, deque
from pathlib import Path

BOX = Path("ml/data/espn_box")
ROTATION_GAMES, ROTATION_MIN, PRIOR_GAMES = 10, 12.0, 5
DEFAULT_GMSC, DEFAULT_MIN = 4.0, 12.0
SIDE = ["miss_val", "miss_min", "star_out", "top3_out"]
AVAIL_FEATURES = [f"{k}_{s}" for k in SIDE for s in ("h", "a")] + ["miss_val_diff"]


def load_box():
    """(date, away, home) -> {team: [rows]} for every saved game."""
    games = defaultdict(lambda: defaultdict(list))
    seasons = {}
    for path in sorted(BOX.glob("*.csv.gz")):
        season = int(path.name.split(".")[0])
        with gzip.open(path, "rt", newline="", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                k = (r["date"], r["away"], r["home"])
                games[k][r["team"]].append(r)
                seasons[k] = season
    return games, seasons


def _f(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return 0.0


def build(box=None, seasons=None):
    """Returns {(date, away, home): feature dict} for every game with a box score."""
    if box is None:
        box, seasons = load_box()
    by_date = defaultdict(list)
    for k in box:
        by_date[(seasons[k], k[0])].append(k)
    prior = {}                                   # pid -> (avg gmsc, avg min) last season
    stats = {}                                   # pid -> [games, gmsc sum, min sum] this season
    last_team = {}                               # pid -> team he last played for this season
    recent = defaultdict(lambda: deque(maxlen=ROTATION_GAMES))   # team -> sets of pids who played
    out = {}
    season = None
    for s, d in sorted(by_date):
        if s != season:
            if season is not None:
                prior = {p: (v[1] / v[0], v[2] / v[0]) for p, v in stats.items() if v[0] >= 5}
            season, stats, last_team = s, {}, {}
            recent = defaultdict(lambda: deque(maxlen=ROTATION_GAMES))

        def value(pid):
            n, g, m = stats.get(pid, (0, 0.0, 0.0))
            pg, pm = prior.get(pid, (DEFAULT_GMSC, DEFAULT_MIN))
            return (g + pg * PRIOR_GAMES) / (n + PRIOR_GAMES), (m + pm * PRIOR_GAMES) / (n + PRIOR_GAMES)

        for k in by_date[(s, d)]:
            away, home = k[1], k[2]
            f = {}
            for team, side in ((home, "h"), (away, "a")):
                played = {r["player_id"] for r in box[k].get(team, []) if r["dnp"] == "0"}
                rot = set().union(*recent[team]) if recent[team] else set()
                rot = {p for p in rot if last_team.get(p) == team}
                rated = sorted(((value(p), p) for p in rot), reverse=True)
                rated = [(v, p) for v, p in rated if v[1] >= ROTATION_MIN]
                missing = [(v, p) for v, p in rated if p not in played]
                f[f"miss_val_{side}"] = sum(v[0] for v, _ in missing)
                f[f"miss_min_{side}"] = sum(v[1] for v, _ in missing)
                top = [p for _, p in rated[:3]]
                f[f"star_out_{side}"] = int(bool(top) and top[0] not in played)
                f[f"top3_out_{side}"] = sum(p not in played for p in top)
            f["miss_val_diff"] = f["miss_val_h"] - f["miss_val_a"]
            out[k] = f
        for k in by_date[(s, d)]:           # after the whole date: feed this date's games forward
            for team, rows in box[k].items():
                played = set()
                for r in rows:
                    if r["dnp"] != "0":
                        continue
                    pid = r["player_id"]
                    v = stats.setdefault(pid, [0, 0.0, 0.0])
                    v[0] += 1
                    v[1] += _f(r["gmsc"])
                    v[2] += _f(r["min"])
                    last_team[pid] = team
                    played.add(pid)
                recent[team].append(played)
    return out


def results(box=None):
    """(date, away, home) -> (away_pts, home_pts) from ESPN, to cross-check the results file."""
    if box is None:
        box, _ = load_box()
    out = {}
    for k, teams in box.items():
        rows = teams.get(k[2]) or []
        if rows and rows[0]["team_pts"] not in ("", None):
            out[k] = (_f(rows[0]["opp_pts"]), _f(rows[0]["team_pts"]))
    return out
