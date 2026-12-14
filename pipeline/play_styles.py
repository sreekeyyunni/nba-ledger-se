"""
Play styles from ESPN play-by-play, on GitHub: python play_styles.py [data dir] [--through=YYYY-MM-DD]

Replaces the Mac's NBA.com pull (Synergy play types and player tracking), which
GitHub's runners can't reach. Reads the games pbp.py saved and writes the same three
files with the same columns, so the pages don't change:
  data/player_styles.csv, data/team_styles.csv, data/team_styles_league.csv

Straight from the play-by-play and box scores:
- shot zones (restricted area, paint, mid-range, corner and above-the-break threes)
  from each shot's court spot; FGA, rebounds and assist points created per game
- catch-and-shoot and pull-up jumpers (ESPN names the shot type)
- play types: transition (a shot, trip to the line or turnover within TRANS_SECONDS
  of a defensive rebound or steal), putbacks (tips, or a shot right after the
  shooter's own offensive rebound), post-ups (hooks, turnarounds), cuts, rim
  finishes (roll man), on-ball shots (pull-ups, drives, step-backs) and catch-and-shoot
- pace, offensive and defensive rating and the four factors
- usage, assist, rebound, steal and block percentage from Basketball Reference
  (pipeline/data/advanced_2026_27.csv, written by stats.py)

Estimated, because ESPN can't see it: how on-ball shots split between pick-and-roll
ball handler and isolation, and catch-and-shoot between spot-up, off-screen and
handoff (each player's or team's own split in the last NBA.com pull, else the
league's); drives, passes, touches, time of possession, rim defense and team
paint/elbow/post touches (linear models on box-score and play-by-play numbers). The
splits, models and the lines that put each derived column on NBA.com's scale are in
pipeline/data/style_calibration.json, fitted once by scripts/calibrate_styles.py on
the Mac's last NBA.com pull (Dec 7, 2026).

Players under MIN_CURRENT_MINUTES this season keep last season's NBA.com row when
there is one (2025-26 is final, so it doesn't go stale).
"""
import csv
import gzip
import json
import math
import re
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).parent
PBP = HERE / "data" / "pbp" / "2026-27"
ADVANCED = HERE / "data" / "advanced_2026_27.csv"
CALIBRATION = HERE / "data" / "style_calibration.json"
SEASON, LAST_SEASON = "2026-27", "2025-26"
MIN_CURRENT_MINUTES = 150
MIN_GAMES = 30             # fewer saved games than this: keep last week's files
TRANS_SECONDS = 9          # shot, trip or turnover this soon after a defensive rebound or steal
TRANS_AFTER_MAKE = 0       # ... or this soon after the other team scored
PUTBACK_SECONDS = 3        # shot this soon after the shooter's own offensive rebound
PLAY_TYPES = ["prbh", "prroll", "iso", "post", "trans", "spotup", "cut", "handoff", "offscreen", "putback"]
ZONES = ["ra", "paint", "mid", "corner3", "atb3"]
LEAGUE_SPLIT = {"iso_share": 0.29, "offscreen_share": 0.11, "handoff_share": 0.16}
NAME_ALIASES = {"ronald holland": "ron holland"}

PLAYER_COLS = (["Player", "Team", "season", "mp", "poss", "stl_pct", "blk_pct", "fga_pg", "usg_pct", "ast_pct",
                "reb_pct"] + [f"{k}_{s}" for k in PLAY_TYPES for s in ("freq", "ppp", "poss")]
               + [f"{z}_{s}" for z in ZONES for s in ("fga_share", "fg_pct")]
               + ["drives_pg", "passes_pg", "ast_pts_created_pg", "cs_fga_pg", "cs_efg", "pullup_fga_pg",
                  "pullup_efg", "touches_pg", "time_of_poss_pg", "dreb_pg", "oreb_pg", "rim_dfga_pg",
                  "rim_dfg_pct"])
TEAM_COLS = (["Team", "pace", "ortg", "drtg", "off_efg", "off_fta_rate", "off_tov_pct", "off_oreb_pct", "def_efg",
              "def_fta_rate", "def_tov_pct", "def_oreb_pct"]
             + [f"{side}_{k}_{s}" for side in ("off", "def") for k in PLAY_TYPES for s in ("freq", "ppp")]
             + ["drives_pg", "passes_pg", "cs_fga_pg", "cs_efg", "pullup_fga_pg", "pullup_efg", "paint_touches_pg",
                "elbow_touches_pg", "post_touches_pg"]
             + [f"{z}_{s}" for z in ZONES for s in ("fga_share", "fg_pct")])


def normalize(name: str) -> str:
    name = unicodedata.normalize("NFKD", str(name)).encode("ascii", "ignore").decode()
    name = re.sub(r"\b(jr|sr|ii|iii|iv)\b", "", name.lower().replace(".", "").replace("'", ""))
    name = re.sub(r"\s+", " ", name).strip()
    return NAME_ALIASES.get(name, name)


def num(x, default=0.0):
    try:
        v = float(x)
        return default if math.isnan(v) else v
    except (TypeError, ValueError):
        return default


def pair(x):
    a, _, b = str(x).partition("-")
    return num(a), num(b)


# --- classifying shots ------------------------------------------------------------

def distance(p):
    return None if p["x"] is None else math.hypot(p["x"] - 25, p["y"])


def zone(p):
    """NBA.com shot zone from ESPN's court spot (basket at x=25, y=0, in feet)."""
    if p["x"] is None:
        if p["attempted"] == 3:
            return "atb3"
        return "ra" if any(k in p["type"] for k in ("Dunk", "Layup", "Tip", "Putback", "Alley Oop")) else None
    dx, y = abs(p["x"] - 25), p["y"]
    if p["attempted"] == 3:
        return "corner3" if y <= 8.75 and dx >= 21 else "atb3"
    if math.hypot(dx, y) <= 4.5:
        return "ra"
    if dx <= 8 and y <= 14:
        return "paint"
    return "mid"


def shot_family(t):
    """putback, cut, post, onball (creator), roll (rim finish), running, catch or misc."""
    if "Putback" in t or t.startswith("Tip"):
        return "putback"
    if "Cutting" in t:
        return "cut"
    if ("Hook" in t and "Driving" not in t) or t.startswith("Turnaround"):
        return "post"
    if any(k in t for k in ("Pullup", "Step Back", "Driving", "Fade Away", "Floating")):
        return "onball"
    if "Alley Oop" in t or t in ("Dunk Shot", "Layup Shot", "Reverse Layup Shot", "Finger Roll Layup",
                                 "Reverse Dunk Shot", "Layup Shot Bank", "Dunk Shot Bank"):
        return "roll"
    if "Running" in t and any(k in t for k in ("Layup", "Dunk", "Finger Roll")):
        return "running"
    if "Jump" in t:
        return "catch"
    return "misc"


def is_pullup(t):
    return any(k in t for k in ("Pullup", "Step Back", "Fade Away")) or ("Driving" in t and "Jump" in t)


def is_turnover(t):
    return "Turnover" in t or t in ("Traveling", "Double Dribble", "Palming", "Discontinued Dribble")


def load_games(through=None):
    games = []
    for f in sorted(PBP.glob("*.json.gz")):
        with gzip.open(f, "rt") as fh:
            g = json.load(fh)
        if not through or g["date"] <= through:
            games.append(g)
    return games


class Acc(dict):
    def __missing__(self, k):
        return 0.0


def walk(game, P, T, names, teams_of):
    """Adds one game to player accumulators P and team accumulators T (by ESPN id / team code).
    Team keys without a prefix are its offense; "d_" keys are what opponents did against it."""
    if len(game["teams"]) != 2:
        return
    a, b = game["teams"]
    opp = {a: b, b: a}
    for row in game["box"]:
        r = dict(zip(game["box_cols"], row))
        pid, team = r["id"], r["team"]
        names[pid] = r["name"]
        if pid not in teams_of or teams_of[pid][0] <= game["date"]:
            teams_of[pid] = (game["date"], team)
        mins = num(r["MIN"])
        if mins <= 0 or team not in opp:
            continue
        fgm, fga = pair(r["FG"])
        tpm, tpa = pair(r["3PT"])
        ftm, fta = pair(r["FT"])
        acc = P[pid]
        acc["g"] += 1
        acc["min"] += mins
        for k, v in (("fgm", fgm), ("fga", fga), ("tpm", tpm), ("tpa", tpa), ("ftm", ftm), ("fta", fta),
                     ("oreb", num(r["OREB"])), ("dreb", num(r["DREB"])), ("ast", num(r["AST"])),
                     ("stl", num(r["STL"])), ("blk", num(r["BLK"])), ("tov", num(r["TO"])),
                     ("pf", num(r["PF"])), ("pts", num(r["PTS"]))):
            acc[k] += v
            T[team][k] += v
            T[opp[team]]["opp_" + k] += v
        T[team]["min"] += mins
    for t in (a, b):
        T[t]["g"] += 1

    def add(pid, team, bucket, poss, pts):
        if pid:
            P[pid][f"pt_{bucket}_poss"] += poss
            P[pid][f"pt_{bucket}_pts"] += pts
        for acc, pre in ((T[team], ""), (T[opp[team]], "d_")):
            acc[f"{pre}pt_{bucket}_poss"] += poss
            acc[f"{pre}pt_{bucket}_pts"] += pts

    plays = [dict(zip(game["play_cols"], r)) for r in game["plays"]]
    owner, start, how, period = None, 720.0, "start", None
    last_oreb = {}      # team -> (period, clock, rebounder)
    last_shot = None    # (player, period, clock, bucket, made), for and-ones
    trip = None         # (player, bucket) of the free-throw trip under way
    for p in plays:
        t, team, clock = p["type"], p["team"], p["clock"]
        if p["period"] != period:
            period, owner, start, how, trip = p["period"], None, clock, "start", None
        if team not in opp:
            continue
        if owner is None:
            owner, start, how = team, clock, "start"
        fast = owner == team and (how in ("dreb", "steal") and start - clock <= TRANS_SECONDS
                                  or how == "make" and start - clock <= TRANS_AFTER_MAKE)

        def after_oreb(pid):
            rb = last_oreb.get(team)
            return bool(rb and rb[0] == period and rb[2] == pid and rb[1] - clock <= PUTBACK_SECONDS)

        if t == "Defensive Rebound":
            owner, start, how = team, clock, "dreb"
            continue
        if t == "Offensive Rebound":
            last_oreb[team] = (period, clock, p["p1"])
            continue
        if t.startswith("Free Throw"):
            if any(k in t for k in ("Technical", "Flagrant", "Clear Path")):
                continue
            m = re.search(r"(\d) of (\d)", t)
            n, of = (int(m.group(1)), int(m.group(2))) if m else (1, 1)
            pts = p["value"] if p["made"] else 0
            if (n, of) == (1, 1) and last_shot and last_shot[:3] == (p["p1"], period, clock) and last_shot[4]:
                add(p["p1"], team, last_shot[3], 0, pts)                 # and-one
            else:
                if n == 1 or trip is None:
                    bucket = "trans" if fast else "putback" if after_oreb(p["p1"]) else "hc_ft"
                    trip = (p["p1"], bucket)
                    add(p["p1"], team, bucket, 1, 0)
                add(trip[0], team, trip[1], 0, pts)
            if n == of:
                trip = None
                if p["made"]:
                    owner, start, how = opp[team], clock, "make"
            continue
        if is_turnover(t):
            add(p["p1"] or None, team, "trans" if fast else "hc_tov", 1, 0)
            owner, start, how = opp[team], clock, "steal" if p["p2"] else "dead"
            continue
        if not (p["shot"] and p["attempted"] in (2, 3)):
            continue
        if owner != team:   # a possession change the feed didn't show (a jump ball, say)
            owner, start, how = team, clock, "other"
        shooter, made = p["p1"], p["made"]
        pts = p["value"] if made else 0
        fam, d = shot_family(t), distance(p)
        if fam == "putback" or (after_oreb(shooter) and (d is None or d <= 8)):
            bucket = "putback"
        elif fast:
            bucket = "trans"
        else:
            bucket = {"onball": "onball", "catch": "catch", "post": "post", "cut": "cut", "roll": "prroll",
                      "running": "cut" if made and p["p2"] else "onball", "misc": "catch"}[fam]
        add(shooter, team, bucket, 1, pts)
        last_shot = (shooter, period, clock, bucket, made)
        accs = (P[shooter], T[team])
        z = zone(p)
        for acc in accs:
            if z:
                acc[f"z_{z}_a"] += 1
                acc[f"z_{z}_m"] += made
            if p["attempted"] == 3 or (d or 0) >= 10:
                k = "pu" if fam == "onball" or is_pullup(t) else "cs" if fam in ("catch", "misc") else None
                if k:
                    acc[f"{k}_a"] += 1
                    acc[f"{k}_pts"] += pts
            if "Driving" in t:
                acc["drive_fga"] += 1
            if bucket == "post":
                acc["post_fga"] += 1
        if made and p["p2"]:
            P[p["p2"]]["ast_pts"] += p["value"]
            T[team]["ast_pts"] += p["value"]
        if made:
            owner, start, how = opp[team], clock, "make"


# --- counts to NBA.com-style columns ------------------------------------------------

FOUL_W = {"onball": 1.0, "post": 1.2, "cut": 1.0, "prroll": 1.0}
TOV_W = {"onball": 1.0, "post": 0.6, "catch": 0.25, "prroll": 0.4, "cut": 0.4}


def play_types(acc, split, pre=""):
    """{type: (possessions, points)} and the total, from the derived buckets."""
    keys = ("onball", "catch", "post", "cut", "prroll", "trans", "putback", "hc_ft", "hc_tov")
    poss = {k: acc[f"{pre}pt_{k}_poss"] for k in keys}
    pts = {k: acc[f"{pre}pt_{k}_pts"] for k in keys}
    # half-court trips to the line go to the play types that draw fouls; turnovers mostly to on-ball play
    wsum = sum(poss[k] * w for k, w in FOUL_W.items())
    for k, w in FOUL_W.items():
        share = poss[k] * w / wsum if wsum else 0.25
        poss[k] += poss["hc_ft"] * share
        pts[k] += pts["hc_ft"] * share
    base = {k: poss[k] for k in TOV_W}
    wsum = sum(base[k] * w for k, w in TOV_W.items())
    for k, w in TOV_W.items():
        poss[k] += poss["hc_tov"] * (base[k] * w / wsum if wsum else (1.0 if k == "onball" else 0))
    iso = split.get("iso_share", LEAGUE_SPLIT["iso_share"])
    scr = split.get("offscreen_share", LEAGUE_SPLIT["offscreen_share"])
    hof = split.get("handoff_share", LEAGUE_SPLIT["handoff_share"])
    spot = max(1 - scr - hof, 0)
    out = {"prbh": (poss["onball"] * (1 - iso), pts["onball"] * (1 - iso)),
           "iso": (poss["onball"] * iso, pts["onball"] * iso),
           "spotup": (poss["catch"] * spot, pts["catch"] * spot),
           "offscreen": (poss["catch"] * scr, pts["catch"] * scr),
           "handoff": (poss["catch"] * hof, pts["catch"] * hof)}
    for k in ("post", "cut", "prroll", "trans", "putback"):
        out[k] = (poss[k], pts[k])
    return out, sum(v[0] for v in out.values())


def read_advanced():
    rows = {}
    if ADVANCED.exists():
        for r in csv.DictReader(open(ADVANCED)):
            key = normalize(r["Player"])
            # traded players: Basketball Reference lists the season total (2TM, 3TM) first
            if key not in rows:
                rows[key] = r
    return rows


def player_raw(acc, adv, split):
    """Derived values (before calibration) and model features for one player."""
    g = max(acc["g"], 1)
    raw = {"mp": acc["min"], "fga_pg": acc["fga"] / g, "ast_pts_created_pg": acc["ast_pts"] / g,
           "cs_fga_pg": acc["cs_a"] / g, "pullup_fga_pg": acc["pu_a"] / g,
           "cs_efg": acc["cs_pts"] / (2 * acc["cs_a"]) if acc["cs_a"] else None,
           "pullup_efg": acc["pu_pts"] / (2 * acc["pu_a"]) if acc["pu_a"] else None,
           "dreb_pg": acc["dreb"] / g, "oreb_pg": acc["oreb"] / g}
    if adv:
        raw.update({"usg_pct": num(adv.get("USG%")) / 100 or None, "ast_pct": num(adv.get("AST%")) / 100 or None,
                    "reb_pct": num(adv.get("TRB%")) / 100 or None, "stl_pct": num(adv.get("STL%"), None),
                    "blk_pct": num(adv.get("BLK%"), None)})
    types, total = play_types(acc, split)
    raw["poss"] = total
    for k, (pos, pts) in types.items():
        raw[f"{k}_poss"] = pos
        raw[f"{k}_freq"] = pos / total if total else None
        raw[f"{k}_ppp"] = pts / pos if pos >= 1 else None
    zt = sum(acc[f"z_{z}_a"] for z in ZONES)
    for z in ZONES:
        n = acc[f"z_{z}_a"]
        raw[f"{z}_fga_share"] = n / zt if zt else None
        raw[f"{z}_fg_pct"] = acc[f"z_{z}_m"] / n if n else None
    feats = {"min_pg": acc["min"] / g, "fga_pg": raw["fga_pg"], "ast_pg": acc["ast"] / g,
             "tov_pg": acc["tov"] / g, "pts_pg": acc["pts"] / g, "fta_pg": acc["fta"] / g,
             "oreb_pg": raw["oreb_pg"], "dreb_pg": raw["dreb_pg"], "stl_pg": acc["stl"] / g,
             "blk_pg": acc["blk"] / g, "pf_pg": acc["pf"] / g, "drive_fga_pg": acc["drive_fga"] / g,
             "ast_pts_pg": raw["ast_pts_created_pg"], "cs_fga_pg": raw["cs_fga_pg"],
             "pu_fga_pg": raw["pullup_fga_pg"], "ra_fga_pg": acc["z_ra_a"] / g,
             "paint_fga_pg": acc["z_paint_a"] / g, "three_fga_pg": acc["tpa"] / g,
             "post_fga_pg": acc["post_fga"] / g, "usg": raw.get("usg_pct") or 0.0,
             "astp": raw.get("ast_pct") or 0.0, "trbp": raw.get("reb_pct") or 0.0,
             "blkp": raw.get("blk_pct") or 0.0, "stlp": raw.get("stl_pct") or 0.0}
    feats["usg_min"] = feats["usg"] * feats["min_pg"]
    feats["astp_min"] = feats["astp"] * feats["min_pg"]
    feats["blk_min"] = feats["blkp"] * feats["min_pg"]
    return raw, feats


def team_raw(t, split):
    g = max(t["g"], 1)

    def poss(fga, fta, orb, opp_drb, fgm, tov):
        return fga + 0.4 * fta - 1.07 * (orb / (orb + opp_drb) if orb + opp_drb else 0) * (fga - fgm) + tov
    off = poss(t["fga"], t["fta"], t["oreb"], t["opp_dreb"], t["fgm"], t["tov"])
    dfn = poss(t["opp_fga"], t["opp_fta"], t["opp_oreb"], t["dreb"], t["opp_fgm"], t["opp_tov"])
    avg = (off + dfn) / 2
    raw = {"pace": 48 * avg / (t["min"] / 5 or 48 * g), "ortg": 100 * t["pts"] / avg, "drtg": 100 * t["opp_pts"] / avg,
           "off_efg": (t["fgm"] + 0.5 * t["tpm"]) / t["fga"], "off_fta_rate": t["fta"] / t["fga"],
           "off_tov_pct": t["tov"] / (t["fga"] + 0.44 * t["fta"] + t["tov"]),
           "off_oreb_pct": t["oreb"] / (t["oreb"] + t["opp_dreb"]),
           "def_efg": (t["opp_fgm"] + 0.5 * t["opp_tpm"]) / t["opp_fga"], "def_fta_rate": t["opp_fta"] / t["opp_fga"],
           "def_tov_pct": t["opp_tov"] / (t["opp_fga"] + 0.44 * t["opp_fta"] + t["opp_tov"]),
           "def_oreb_pct": t["opp_oreb"] / (t["opp_oreb"] + t["dreb"]),
           "cs_fga_pg": t["cs_a"] / g, "pullup_fga_pg": t["pu_a"] / g,
           "cs_efg": t["cs_pts"] / (2 * t["cs_a"]) if t["cs_a"] else None,
           "pullup_efg": t["pu_pts"] / (2 * t["pu_a"]) if t["pu_a"] else None}
    for side, pre in (("off", ""), ("def", "d_")):
        types, total = play_types(t, split if not pre else {}, pre)   # defense: league split
        for k, (pos, pts) in types.items():
            raw[f"{side}_{k}_freq"] = pos / total if total else None
            raw[f"{side}_{k}_ppp"] = pts / pos if pos else None
    zt = sum(t[f"z_{z}_a"] for z in ZONES)
    for z in ZONES:
        raw[f"{z}_fga_share"] = t[f"z_{z}_a"] / zt if zt else None
        raw[f"{z}_fg_pct"] = t[f"z_{z}_m"] / t[f"z_{z}_a"] if t[f"z_{z}_a"] else None
    feats = {"drive_fga_pg": t["drive_fga"] / g, "ast_pg": t["ast"] / g, "fga_pg": t["fga"] / g,
             "pace": raw["pace"], "ra_fga_pg": t["z_ra_a"] / g, "paint_fga_pg": (t["z_ra_a"] + t["z_paint_a"]) / g,
             "mid_fga_pg": t["z_mid_a"] / g, "post_fga_pg": t["post_fga"] / g, "fta_pg": t["fta"] / g,
             "tov_pg": t["tov"] / g, "oreb_pg": t["oreb"] / g, "ast_pts_pg": t["ast_pts"] / g}
    return raw, feats


def derive(games, adv, cal):
    """Raw derived values and features: ({key: (name, team, raw, feats)}, {team: (raw, feats)})."""
    P, T, names, teams_of = defaultdict(Acc), defaultdict(Acc), {}, {}
    for g in games:
        walk(g, P, T, names, teams_of)
    psplit, tsplit = cal.get("player_split", {}), cal.get("team_split", {})
    players, members = {}, defaultdict(list)
    for pid, acc in P.items():
        if pid in names and acc["g"]:
            key = normalize(names[pid])
            raw, feats = player_raw(acc, adv.get(key), psplit.get(key, {}))
            members[teams_of[pid][1]].append((feats, acc["g"]))
            if key not in players or players[key][2]["mp"] < acc["min"]:
                players[key] = (names[pid], teams_of[pid][1], raw, feats)
    teams = {team: team_raw(t, tsplit.get(team, {})) for team, t in T.items() if t["g"]}
    for team, (raw, feats) in teams.items():
        g = T[team]["g"]
        for c in TEAM_FROM_PLAYERS:   # team total = its players' modelled values, game-weighted
            m = cal.get("player_models", {}).get(c)
            if m:
                raw[c] = sum(predict(m, fe) * n for fe, n in members[team]) / g
    return players, teams


TEAM_FROM_PLAYERS = ("drives_pg", "passes_pg")


def predict(m, feats):
    v = m["b"] + sum(w * feats.get(k, 0.0) for k, w in m["w"].items())
    lo, hi = m.get("range", (None, None))
    return min(max(v, lo), hi) if lo is not None else v


def calibrated(cal, kind, raw, feats, cols, frozen_key=None):
    """Final values: scale lines for derived columns, models for the ones ESPN can't see."""
    out = {}
    scale, models = cal.get(f"{kind}_scale", {}), cal.get(f"{kind}_models", {})
    frozen = cal.get(f"{kind}_frozen", {})
    for c in cols:
        if c in frozen:      # ESPN can't see it: last NBA.com value
            out[c] = frozen[c].get(frozen_key)
        elif c in models:
            out[c] = predict(models[c], feats)
        elif raw.get(c) is not None:
            a, b = scale.get(c, (1.0, 0.0))
            out[c] = a * raw[c] + b
        else:
            out[c] = None
    return out


def fmt(v):
    return "" if v is None else round(v, 4)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    through = next((a.split("=", 1)[1] for a in sys.argv[1:] if a.startswith("--through=")), None)
    data = Path(args[0]) if args else HERE.parent / "data"
    cal = json.load(open(CALIBRATION)) if CALIBRATION.exists() else {}
    games = load_games(through)
    if len(games) < MIN_GAMES:
        sys.exit(f"play_styles.py: only {len(games)} games saved; keeping last week's files")
    players, teams = derive(games, read_advanced(), cal)

    last = {}
    old = data / "player_styles.csv"
    if old.exists():
        last = {normalize(r["Player"]): r for r in csv.DictReader(open(old)) if r["season"] == LAST_SEASON}
    roster = list(csv.DictReader(open(data / "contract_value.csv")))
    rows, last_used, missing = [], 0, []
    derived_cols = [c for c in PLAYER_COLS if c not in ("Player", "Team", "season")]
    for r in roster:
        key = normalize(r["Player"])
        now = players.get(key)
        if now and (now[2]["mp"] >= MIN_CURRENT_MINUTES or key not in last):
            vals = calibrated(cal, "player", now[2], now[3], derived_cols)
            vals["mp"], vals["poss"] = now[2]["mp"], now[2]["poss"]
            for k in PLAY_TYPES:   # keep the possession counts (and blank rare types) unscaled
                vals[f"{k}_poss"] = now[2][f"{k}_poss"] or None
                if not vals[f"{k}_poss"] or vals[f"{k}_poss"] < 1:
                    vals[f"{k}_freq"] = vals[f"{k}_ppp"] = vals[f"{k}_poss"] = None
            rows.append({"Player": r["Player"], "Team": r["Team"], "season": SEASON}
                        | {c: fmt(vals.get(c)) for c in derived_cols})
        elif key in last:
            rows.append({c: last[key].get(c, "") for c in PLAYER_COLS} | {"Player": r["Player"], "Team": r["Team"]})
            last_used += 1
        else:
            missing.append(r["Player"])

    team_out = []
    tcols = [c for c in TEAM_COLS if c != "Team"]
    for team in sorted(teams):
        raw, feats = teams[team]
        team_out.append({"Team": team} | {c: fmt(v) for c, v in calibrated(cal, "team", raw, feats, tcols, team).items()})
    if len(team_out) != 30 or len(rows) < 300:
        sys.exit(f"play_styles.py: {len(team_out)} teams, {len(rows)} players; keeping last week's files")
    league = {"Team": "League average"}
    for c in tcols:
        vals = [r[c] for r in team_out if r[c] != ""]
        league[c] = round(sum(vals) / len(vals), 4) if vals else ""

    for name, cols, out in (("player_styles.csv", PLAYER_COLS, rows), ("team_styles.csv", TEAM_COLS, team_out),
                            ("team_styles_league.csv", TEAM_COLS, [league])):
        with open(data / name, "w", newline="") as f:
            w = csv.DictWriter(f, cols, lineterminator="\n")
            w.writeheader()
            w.writerows(out)
    print(f"play_styles.py: {len(games)} games; {len(rows)} of {len(roster)} players "
          f"({len(rows) - last_used} on {SEASON}, {last_used} kept on {LAST_SEASON}), {len(team_out)} teams"
          + (f"; no data for {len(missing)}: {', '.join(missing[:15])}" if missing else ""))


if __name__ == "__main__":
    main()
