"""
Licensed game-by-game data from balldontlie (ALL-STAR tier), for the ML dataset and as a
licensed stand-in for scraped stats:  python bdl_games.py [--season 2026] [--full]

Writes, under pipeline/data/bdl/:
- player_games_<season>.csv: one row per player per finished game (box score line).
  The first run backfills the whole season (about 150 requests, 3 minutes at 60 a minute);
  later runs fetch only from the last saved date on (a few requests).
- team_games_<season>.csv: the same games summed per team, with the opponent's points
  and an estimate of possessions.
- injuries_log.csv: today's injury report, appended once a day per player, so past
  injuries stay on record (ESPN and Basketball Reference only show today's list).

balldontlie seasons are named by the year they start: 2026 is 2026-27.
Needs BALLDONTLIE_API_KEY; without it the script says so and exits 0 so the nightly job goes on.
"""
import argparse
import csv
import sys
from datetime import date, timedelta
from pathlib import Path

import bdl

OUT = Path(__file__).parent / "data" / "bdl"
SEASON_START = {2025: "2025-10-01", 2026: "2026-10-01"}
PLAYER_COLS = ["game_id", "date", "postseason", "team", "opp", "home", "player_id", "player", "pos", "min",
               "pts", "reb", "oreb", "dreb", "ast", "stl", "blk", "tov", "pf", "fgm", "fga", "fg3m", "fg3a",
               "ftm", "fta", "plus_minus"]
SUM_COLS = ["pts", "reb", "oreb", "dreb", "ast", "stl", "blk", "tov", "pf", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta"]
TEAM_COLS = ["game_id", "date", "postseason", "team", "opp", "home", "won", "opp_pts", "poss"] + SUM_COLS + ["players"]
INJ_COLS = ["date", "player_id", "player", "team", "status", "return_date", "description"]


def minutes(m):
    """'34', '21:35' or '' -> decimal minutes as text."""
    if not m:
        return "0"
    if ":" in str(m):
        mm, ss = str(m).split(":", 1)
        return f"{int(mm or 0) + int(ss or 0) / 60:.2f}"
    return str(int(float(m)))


def read(path):
    if not path.exists():
        return []
    with path.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def write(path, cols, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    with tmp.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)
    tmp.replace(path)


def player_rows(stats, abbr):
    rows = []
    for s in stats:
        g, t, p = s.get("game") or {}, s.get("team") or {}, s.get("player") or {}
        final = g.get("status_state") == "final" or str(g.get("status", "")).lower().startswith("final")
        if not final or not t.get("id"):
            continue
        home = g.get("home_team_id") == t["id"]
        opp_id = g.get("visitor_team_id") if home else g.get("home_team_id")
        rows.append({
            "game_id": g.get("id"), "date": str(g.get("date", ""))[:10], "postseason": int(bool(g.get("postseason"))),
            "team": bdl.team(t.get("abbreviation", "")), "opp": abbr.get(opp_id, ""), "home": int(home),
            "player_id": p.get("id"), "player": f'{p.get("first_name", "")} {p.get("last_name", "")}'.strip(),
            "pos": p.get("position", ""), "min": minutes(s.get("min")), "tov": s.get("turnover"),
            "plus_minus": s.get("plus_minus"), **{c: s.get(c) for c in SUM_COLS if c != "tov"},
        })
    return rows


def team_rows(players):
    teams = {}
    for r in players:
        k = (r["game_id"], r["team"])
        t = teams.setdefault(k, {c: r[c] for c in ("game_id", "date", "postseason", "team", "opp", "home")}
                             | {c: 0 for c in SUM_COLS} | {"players": 0})
        for c in SUM_COLS:
            t[c] += int(float(r.get(c) or 0))
        t["players"] += 1
    for (gid, tm), t in teams.items():
        o = teams.get((gid, t["opp"]))
        t["opp_pts"] = o["pts"] if o else ""
        t["won"] = "" if not o else int(t["pts"] > o["pts"])
        t["poss"] = round(t["fga"] - t["oreb"] + t["tov"] + 0.44 * t["fta"], 1)
    return sorted(teams.values(), key=lambda t: (t["date"], str(t["game_id"]), t["team"]))


def update_games(season, full, api_key):
    pfile, tfile = OUT / f"player_games_{season}.csv", OUT / f"team_games_{season}.csv"
    old = [] if full else read(pfile)
    start = SEASON_START.get(season, f"{season}-10-01")
    if old:   # refetch the last saved date too, in case a late game finished after the last run
        start = max(r["date"] for r in old)
    end = min(date.today() - timedelta(days=1), date.fromisoformat(f"{season + 1}-06-30")).isoformat()
    if start > end:
        print("No new dates to fetch.")
        return
    abbr = TEAM_BY_ID
    print(f"Fetching player box scores {start} to {end}...")
    stats = bdl.get_all("/v1/stats", api_key, seasons=[season], start_date=start, end_date=end)
    new = player_rows(stats, abbr)
    keep = [r for r in old if r["date"] < start]
    seen, rows = set(), []
    for r in keep + new:
        k = (str(r["game_id"]), str(r["player_id"]))
        if k not in seen:
            seen.add(k)
            rows.append(r)
    rows.sort(key=lambda r: (r["date"], str(r["game_id"]), r["team"], -float(r["min"] or 0)))
    write(pfile, PLAYER_COLS, rows)
    teams = team_rows(rows)
    write(tfile, TEAM_COLS, teams)
    print(f"  {len(new)} new rows; {len(rows)} player rows, {len(teams) // 2} games in {pfile.name}")


def update_injuries(api_key):
    today = date.today().isoformat()
    log = OUT / "injuries_log.csv"
    rows = [r for r in read(log) if r["date"] != today]
    fresh = []
    for inj in bdl.get_all("/v1/player_injuries", api_key, max_pages=10):
        p = inj.get("player") or {}
        tid = p.get("team_id")
        if not tid:
            continue
        fresh.append({"date": today, "player_id": p.get("id"),
                      "player": f'{p.get("first_name", "")} {p.get("last_name", "")}'.strip(),
                      "team": TEAM_BY_ID.get(tid, ""), "status": inj.get("status", ""),
                      "return_date": inj.get("return_date") or "",
                      "description": (inj.get("description") or "").split(" Prior reporting")[0].strip()})
    if not fresh:
        raise ValueError("balldontlie injury feed came back empty")
    write(log, INJ_COLS, rows + sorted(fresh, key=lambda r: (r["team"], r["player"])))
    print(f"  {len(fresh)} injury rows for {today} in {log.name}")


TEAM_BY_ID = {}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--season", type=int, default=2026)
    ap.add_argument("--full", action="store_true", help="refetch the whole season")
    ap.add_argument("--skip-injuries", action="store_true")
    a = ap.parse_args()
    api_key = bdl.key()
    if not api_key:
        print("No BALLDONTLIE_API_KEY; skipping balldontlie game data.")
        return 0
    TEAM_BY_ID.update({t["id"]: bdl.team(t["abbreviation"]) for t in bdl.get("/v1/teams", api_key)["data"]})
    failed = False
    try:
        update_games(a.season, a.full, api_key)
    except Exception as e:
        print(f"Box scores failed: {e}")
        failed = True
    if not a.skip_injuries:
        try:
            update_injuries(api_key)
        except Exception as e:
            print(f"Injuries failed: {e}")
            failed = True
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
