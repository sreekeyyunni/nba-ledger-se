"""
ESPN box scores for the ML dataset: python ml/fetch_boxscores.py (run from pipeline/)

Who played, who sat and why, for every regular-season game since 2021-22 (the seasons with
closing lines) and this season so far. ESPN's public scoreboard (one request a date) finds each
game's id; its summary (one request a game) gives the box score, including players who did not
play and ESPN's reason ("DNP-COACH'S DECISION", injury notes, inactive).

Saved once per game in ml/data/espn_box/<season>.csv.gz (season = the year it ends), one row per
listed player: date, away, home, event, team, home_side, team_pts, opp_pts, player_id, player,
starter, min, pts, gmsc, pm, dnp, reason. Games already saved are never fetched again, so runs
pick up where the last one stopped. Reachable from GitHub Actions (ml-dataset.yml), not from the
Claude container. Polite: one request at a time with a pause.
"""
import argparse
import csv
import gzip
import io
import json
import subprocess
import sys
import time
from collections import defaultdict
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from backtest import load_games  # noqa: E402

OUT = Path("ml/data/espn_box")
FIRST_SEASON = 2022
SCOREBOARD = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates={ymd}&limit=40"
SUMMARY = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event={id}"
CODES = {"BKN": "BRK", "CHA": "CHO", "PHX": "PHO", "GS": "GSW", "NY": "NYK", "NO": "NOP",
         "SA": "SAS", "UTAH": "UTA", "WSH": "WAS"}
COLS = ["date", "away", "home", "event", "team", "home_side", "team_pts", "opp_pts", "player_id", "player",
        "starter", "min", "pts", "gmsc", "pm", "dnp", "reason"]
PAUSE = 0.4
ET = ZoneInfo("America/New_York")


def get(url):
    for attempt in range(3):
        r = subprocess.run(["curl", "-sSf", "-m", "30", "-A", "nba-asset-tracker (personal project)", url],
                           capture_output=True)
        time.sleep(PAUSE)
        if r.returncode == 0:
            return json.loads(r.stdout.decode("utf-8"))
        time.sleep(3 * (attempt + 1))
    raise RuntimeError(f"failed: {url} ({r.stderr.decode().strip()})")


def code(abbr):
    return CODES.get(abbr, abbr)


def num(x):
    try:
        return float(str(x).replace("+", ""))
    except (TypeError, ValueError):
        return 0.0


def pair(x):
    a, _, b = str(x).partition("-")
    return num(a), num(b)


def box_rows(summary, day, away, home, event, pts):
    out = []
    for t in summary.get("boxscore", {}).get("players", []):
        team = code(t["team"]["abbreviation"])
        if team not in (away, home):
            continue
        opp = home if team == away else away
        for block in t.get("statistics", []):
            labels = [str(x).upper() for x in (block.get("labels") or block.get("names") or [])]
            for a in block.get("athletes", []):
                ath = a.get("athlete", {}) or {}
                st = dict(zip(labels, a.get("stats") or []))
                mins = num(st.get("MIN"))
                dnp = bool(a.get("didNotPlay")) or not st or mins <= 0
                fg, fga = pair(st.get("FG"))
                ft, fta = pair(st.get("FT"))
                p, orb, drb = num(st.get("PTS")), num(st.get("OREB")), num(st.get("DREB"))
                gmsc = (p + 0.4 * fg - 0.7 * fga - 0.4 * (fta - ft) + 0.7 * orb + 0.3 * drb + num(st.get("STL"))
                        + 0.7 * num(st.get("AST")) + 0.7 * num(st.get("BLK")) - 0.4 * num(st.get("PF"))
                        - num(st.get("TO")))
                out.append({"date": day, "away": away, "home": home, "event": event, "team": team,
                            "home_side": int(team == home), "team_pts": pts.get(team, ""),
                            "opp_pts": pts.get(opp, ""), "player_id": str(ath.get("id", "")),
                            "player": ath.get("displayName", ""), "starter": int(bool(a.get("starter"))),
                            "min": f"{mins:.0f}", "pts": "" if dnp else f"{p:.0f}",
                            "gmsc": "" if dnp else f"{gmsc:.1f}", "pm": "" if dnp else f"{num(st.get('+/-')):.0f}",
                            "dnp": int(dnp), "reason": " ".join(str(a.get("reason", "") or "").split())})
    return out


def read_season(path):
    if not path.exists():
        return []
    with gzip.open(path, "rt", newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def write_season(path, rows):
    rows.sort(key=lambda r: (r["date"], r["home"], r["team"], -int(r["starter"]), -num(r["min"]), r["player"]))
    buf = io.StringIO()
    w = csv.DictWriter(buf, COLS, lineterminator="\n")
    w.writeheader()
    w.writerows(rows)
    path.parent.mkdir(parents=True, exist_ok=True)
    with gzip.GzipFile(path, "wb", mtime=0) as f:      # mtime=0: same bytes for the same rows
        f.write(buf.getvalue().encode("utf-8"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--minutes", type=float, default=150, help="stop and save after this long")
    ap.add_argument("--first-season", type=int, default=FIRST_SEASON)
    ap.add_argument("--season", type=int, help="only this season")
    args = ap.parse_args()
    start = time.time()
    today = datetime.now(ET).date()
    games = [g for g in load_games() if g["season"] >= args.first_season and g["home_pts"] not in ("", None)
             and date.fromisoformat(g["date"]) < today and (args.season is None or g["season"] == args.season)]
    by_season = defaultdict(list)
    for g in games:
        by_season[g["season"]].append(g)
    missing_total = 0
    for season in sorted(by_season):
        path = OUT / f"{season}.csv.gz"
        rows = read_season(path)
        done = {(r["date"], r["away"], r["home"]) for r in rows}
        todo = [g for g in by_season[season] if (g["date"], g["away"], g["home"]) not in done]
        print(f"season {season}: {len(by_season[season])} games, {len(done)} saved, {len(todo)} to fetch", flush=True)
        dates = defaultdict(list)
        for g in todo:
            dates[g["date"]].append(g)
        added = missing = n_dates = 0
        for d in sorted(dates):
            if (time.time() - start) / 60 > args.minutes:
                break
            want = {(g["away"], g["home"]): g for g in dates[d]}
            try:
                events = get(SCOREBOARD.format(ymd=d.replace("-", ""))).get("events", [])
            except Exception as e:
                print(f"::warning::scoreboard {d}: {e}")
                continue
            found = {}
            for ev in events:
                comp = ev["competitions"][0]
                side = {c["homeAway"]: c for c in comp["competitors"]}
                k = (code(side["away"]["team"]["abbreviation"]), code(side["home"]["team"]["abbreviation"]))
                if k in want:
                    found[k] = (ev["id"], {k[0]: side["away"].get("score", ""), k[1]: side["home"].get("score", "")})
            for k, g in want.items():
                if k not in found:
                    missing += 1
                    continue
                ev, pts = found[k]
                try:
                    new = box_rows(get(SUMMARY.format(id=ev)), d, k[0], k[1], ev, pts)
                except Exception as e:
                    print(f"::warning::box score {d} {k}: {e}")
                    continue
                if not new:
                    missing += 1
                    continue
                rows += new
                added += 1
                if added == 1:
                    print(f"  first game {d} {k}: {len(new)} players, {sum(r['dnp'] for r in new)} did not play",
                          flush=True)
            if not added and missing >= 30:
                sys.exit(f"season {season}: the first {missing} games all failed; check ESPN's format")
            n_dates += 1
            if n_dates % 25 == 0:          # checkpoint, so a cancelled run keeps its work
                write_season(path, rows)
        write_season(path, rows)
        missing_total += missing
        print(f"  saved {added} new games, {missing} not found on ESPN", flush=True)
        if (time.time() - start) / 60 > args.minutes:
            print("time budget used up; the next run continues from here")
            break
    print(f"done in {(time.time() - start) / 60:.0f} min; {missing_total} games not found")


if __name__ == "__main__":
    main()
