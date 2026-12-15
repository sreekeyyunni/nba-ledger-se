"""
This season's play-by-play from ESPN, kept game by game: python pbp.py

play_styles.py builds the play-style files from these. Each finished game is read
once (ESPN's public game summary, the same one live.py uses) and saved as
pipeline/data/pbp/2026-27/<event>.json.gz: the box score plus the plays that matter
for play styles (shots, free throws, rebounds, turnovers, fouls), with the court
spot of each shot. Games already saved are never asked for again, so a Monday run
reads only last week's games (about 50 requests, one every 1.5 seconds). game_story.py saves
last night's games here the same way each night, so most are already in place by Monday.

NBA.com's own play-type and tracking data (stats.nba.com, cdn.nba.com) is blocked
from GitHub's runners, which is why the play styles are derived from this instead.
"""
import csv
import gzip
import json
import subprocess
import sys
import time
from datetime import date, timedelta
from pathlib import Path

SEASON = "2026-27"
HERE = Path(__file__).parent
OUT = HERE / "data" / "pbp" / SEASON
SCHEDULE = HERE / "data" / "schedule_2026_27.csv"
SCOREBOARD = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates={ymd}"
SUMMARY = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event={id}"
USER_AGENT = "nba-ledger-se (personal project; one request per game)"
PAUSE_SECONDS = 1.5
CODES = {"BKN": "BRK", "CHA": "CHO", "PHX": "PHO", "GS": "GSW", "NY": "NYK", "NO": "NOP",
         "SA": "SAS", "UTAH": "UTA", "WSH": "WAS"}
SKIP = ("Substitution", "Timeout", "End Period", "End Game", "Challenge", "Review", "Jumpball")
BOX = ["MIN", "FG", "3PT", "FT", "OREB", "DREB", "AST", "STL", "BLK", "TO", "PF", "PTS"]


def fetch(url: str) -> dict:
    out = subprocess.run(["curl", "-sSf", "-m", "30", "-A", USER_AGENT, url], capture_output=True, check=True)
    time.sleep(PAUSE_SECONDS)
    return json.loads(out.stdout.decode("utf-8"))


def seconds(clock: str) -> float:
    m, _, s = str(clock).rpartition(":")
    return float(m or 0) * 60 + float(s or 0)


def compact(summary: dict, event: str, day: str) -> dict:
    """The parts of ESPN's summary that play_styles.py needs."""
    teams, box = {}, []
    for t in summary.get("boxscore", {}).get("players", []):
        abbr = CODES.get(t["team"]["abbreviation"], t["team"]["abbreviation"])
        teams[str(t["team"]["id"])] = abbr
        for block in t.get("statistics", []):
            labels = [str(x).upper() for x in (block.get("labels") or block.get("names") or [])]
            for a in block.get("athletes", []):
                st = dict(zip(labels, a.get("stats") or []))
                if a.get("didNotPlay") or not st:
                    continue
                box.append([a["athlete"]["id"], a["athlete"]["displayName"], abbr] + [st.get(k, "") for k in BOX])
    plays = []
    for p in summary.get("plays", []):
        kind = p.get("type", {}).get("text", "")
        if not kind or any(s in kind for s in SKIP):
            continue
        who = [x["athlete"]["id"] for x in p.get("participants", []) if x.get("athlete")]
        c = p.get("coordinate") or {}
        x, y = c.get("x"), c.get("y")
        if x is None or abs(x) > 1000 or abs(y) > 1000:   # ESPN marks "no spot" with huge negatives
            x = y = None
        plays.append([p.get("period", {}).get("number"), seconds(p.get("clock", {}).get("displayValue", "0")),
                      teams.get(str((p.get("team") or {}).get("id")), ""), kind.replace("\n", " "),
                      who[0] if who else "", who[1] if len(who) > 1 else "",
                      int(bool(p.get("scoringPlay"))), p.get("scoreValue", 0), p.get("pointsAttempted", 0),
                      int(bool(p.get("shootingPlay"))), x, y])
    return {"event": event, "date": day, "teams": sorted(teams.values()),
            "box_cols": ["id", "name", "team"] + BOX, "box": box,
            "play_cols": ["period", "clock", "team", "type", "p1", "p2", "made", "value", "attempted",
                          "shot", "x", "y"], "plays": plays}


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    index_file = OUT / "index.csv"
    index = list(csv.DictReader(open(index_file))) if index_file.exists() else []
    have = {r["event"] for r in index}
    per_day = {}
    for r in index:
        per_day[r["date"]] = per_day.get(r["date"], 0) + 1
    finished = {}
    for r in csv.DictReader(open(SCHEDULE)):
        if r.get("home_pts") and r["date"] < date.today().isoformat():
            finished[r["date"]] = finished.get(r["date"], 0) + 1
    days = sorted(d for d, n in finished.items() if per_day.get(d, 0) < n)
    if not finished:   # schedule file missing scores: look back two weeks
        days = [(date.today() - timedelta(days=n)).isoformat() for n in range(14, 0, -1)]
    saved, failed = 0, []
    for day in days:
        try:
            events = fetch(SCOREBOARD.format(ymd=day.replace("-", ""))).get("events", [])
        except Exception as e:
            failed.append(f"scoreboard {day} ({type(e).__name__})")
            continue
        for ev in events:
            if ev["id"] in have or not ev.get("status", {}).get("type", {}).get("completed"):
                continue
            try:
                game = compact(fetch(SUMMARY.format(id=ev["id"])), ev["id"], day)
            except Exception as e:
                failed.append(f"game {ev['id']} ({type(e).__name__})")
                continue
            if len(game["plays"]) < 100 or len(game["box"]) < 10:   # not posted yet; try next week
                failed.append(f"game {ev['id']} (only {len(game['plays'])} plays)")
                continue
            with gzip.open(OUT / f"{ev['id']}.json.gz", "wt") as f:
                json.dump(game, f, separators=(",", ":"))
            index.append({"date": day, "event": ev["id"], "teams": " ".join(game["teams"])})
            have.add(ev["id"])
            saved += 1
    with open(index_file, "w", newline="") as f:
        w = csv.DictWriter(f, ["date", "event", "teams"], lineterminator="\n")
        w.writeheader()
        w.writerows(sorted(index, key=lambda r: (r["date"], r["event"])))
    print(f"pbp.py: {saved} new games, {len(index)} saved this season")
    if failed:
        print("::warning::pbp.py skipped: " + "; ".join(failed[:20]))
    if not index:
        sys.exit("pbp.py: no games saved")


if __name__ == "__main__":
    main()
