"""
Betting lines for the game predictor: python odds.py

Writes pipeline/data/odds.csv, one row per game and kind:
  kind=pregame  the line the predictor uses, taken on game day before tip-off.
                Source: The Odds API (median of US sportsbooks, needs ODDS_API_KEY,
                one call a day = 2 credits of the free 500 a month). If the key is
                missing or the call fails, ESPN's DraftKings line (free, no key).
  kind=close    ESPN's DraftKings closing line, filled in after the game. It is the
                free history the backtest uses (pipeline/ml/odds_backtest.py).

Columns: date, away, home, kind, source, books, home_spread, total, home_prob,
fetched_at. home_prob is the home team's win chance from the moneylines with the
bookmaker's margin taken out. home_spread is from the home side (-5.5 = home favored).

Options: --date YYYY-MM-DD treats that day as today; --no-api skips The Odds API
(ESPN only); --backfill-from YYYY-MM-DD fills closing lines from that date on
(one ESPN scoreboard request a day plus one odds request a game; run once).
"""
import argparse
import csv
import json
import os
import statistics
import subprocess
import sys
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from predict import TEAMS, espn_team, read_csv

ODDS_FILE = Path("data/odds.csv")
COLUMNS = ["date", "away", "home", "kind", "source", "books", "home_spread", "total", "home_prob", "fetched_at"]
ODDS_API = ("https://api.the-odds-api.com/v4/sports/basketball_nba/odds"
            "?regions=us&markets=h2h,spreads&oddsFormat=american&dateFormat=iso")
ESPN_SCOREBOARD = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates={ymd}"
ESPN_ODDS = ("https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/events/{id}"
             "/competitions/{id}/odds")
ET = ZoneInfo("America/New_York")
SEASON_START = date(2026, 10, 20)
PAUSE = 0.5   # seconds between ESPN requests


def get(url, headers=None):
    cmd = ["curl", "-sSf", "-m", "30", "-A", "nba-asset-tracker (personal project)"]
    if headers is not None:
        cmd += ["-D", "-"]
    r = subprocess.run(cmd + [url], capture_output=True, check=True)
    text = r.stdout.decode("utf-8")
    if headers is not None:
        head, _, text = text.partition("\r\n\r\n")
        while text.startswith("HTTP/"):          # proxies can add a second header block
            head, _, text = text.partition("\r\n\r\n")
        for line in head.splitlines()[1:]:
            k, _, v = line.partition(":")
            headers[k.strip().lower()] = v.strip()
    return json.loads(text)


def american_to_prob(ml):
    ml = float(ml)
    return 100 / (ml + 100) if ml > 0 else -ml / (-ml + 100)


def no_vig(home_ml, away_ml):
    h, a = american_to_prob(home_ml), american_to_prob(away_ml)
    return h / (h + a)


def load():
    rows = read_csv(ODDS_FILE) if ODDS_FILE.exists() else []
    return {(r["date"], r["away"], r["home"], r["kind"]): r for r in rows}


def save(rows):
    ODDS_FILE.parent.mkdir(exist_ok=True)
    with open(ODDS_FILE, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=COLUMNS)
        w.writeheader()
        for k in sorted(rows):
            w.writerow({c: rows[k].get(c, "") for c in COLUMNS})


def now():
    return datetime.now(timezone.utc).astimezone(ET).isoformat(timespec="minutes")


# ---------- The Odds API (pregame, consensus of US books) ----------

def odds_api_pregame(today, api_key):
    """One call returns every upcoming NBA game; keep today's (ET). Costs 2 credits."""
    headers = {}
    data = get(ODDS_API + "&apiKey=" + api_key, headers)
    print(f"  The Odds API: {headers.get('x-requests-last', '?')} credits used, "
          f"{headers.get('x-requests-remaining', '?')} left this month")
    out = []
    for ev in data:
        tip = datetime.fromisoformat(ev["commence_time"].replace("Z", "+00:00")).astimezone(ET)
        if tip.date() != today:
            continue
        home, away = TEAMS.get(ev["home_team"]), TEAMS.get(ev["away_team"])
        if not home or not away:
            continue
        probs, spreads = [], []
        for b in ev.get("bookmakers", []):
            for m in b.get("markets", []):
                price = {o["name"]: o for o in m.get("outcomes", [])}
                if ev["home_team"] not in price or ev["away_team"] not in price:
                    continue
                if m["key"] == "h2h":
                    probs.append(no_vig(price[ev["home_team"]]["price"], price[ev["away_team"]]["price"]))
                elif m["key"] == "spreads" and "point" in price[ev["home_team"]]:
                    spreads.append(float(price[ev["home_team"]]["point"]))
        if not probs:
            continue
        out.append({"date": today.isoformat(), "away": away, "home": home, "kind": "pregame",
                    "source": "the-odds-api", "books": len(probs),
                    "home_spread": f"{statistics.median(spreads):.1f}" if spreads else "",
                    "total": "", "home_prob": f"{statistics.median(probs):.4f}", "fetched_at": now()})
    return out


# ---------- ESPN (DraftKings line; free, no key) ----------

def espn_events(day):
    data = get(ESPN_SCOREBOARD.format(ymd=day.strftime("%Y%m%d")))
    time.sleep(PAUSE)
    for ev in data.get("events", []):
        comp = ev["competitions"][0]
        side = {c["homeAway"]: c for c in comp["competitors"]}
        tip = datetime.fromisoformat(ev["date"].replace("Z", "+00:00")).astimezone(ET)
        done = ev.get("status", {}).get("type", {}).get("completed", False)
        try:
            yield (ev["id"], tip.date().isoformat(), espn_team(side["away"]["team"]["abbreviation"]),
                   espn_team(side["home"]["team"]["abbreviation"]), done)
        except ValueError:      # All-Star and exhibition teams
            continue


def espn_line(event_id, kind):
    """kind='close' reads the closing numbers, 'pregame' the current ones."""
    data = get(ESPN_ODDS.format(id=event_id))
    time.sleep(PAUSE)
    items = sorted(data.get("items", []), key=lambda i: i.get("provider", {}).get("priority", 99))
    for it in items:
        h, a = it.get("homeTeamOdds", {}), it.get("awayTeamOdds", {})
        if kind == "close" and "close" in h and "close" in a:
            try:
                hml = h["close"]["moneyLine"]["american"]
                aml = a["close"]["moneyLine"]["american"]
                spread = h["close"].get("pointSpread", {}).get("american", "")
            except KeyError:
                continue
        else:
            hml, aml = h.get("moneyLine"), a.get("moneyLine")
            spread = it.get("spread")
            if spread not in (None, ""):
                spread = -abs(float(spread)) if h.get("favorite") else abs(float(spread))
        if hml in (None, "") or aml in (None, ""):
            continue
        spread = "" if spread in (None, "") else f"{float(str(spread).replace('+', '')):.1f}"
        return {"source": "espn-" + it.get("provider", {}).get("name", "book").lower().replace(" ", ""),
                "books": 1, "home_spread": spread,
                "total": it.get("overUnder", "") if it.get("overUnder") is not None else "",
                "home_prob": f"{no_vig(hml, aml):.4f}", "fetched_at": now()}
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--date")
    ap.add_argument("--no-api", action="store_true")
    ap.add_argument("--backfill-from")
    args = ap.parse_args()
    today = date.fromisoformat(args.date) if args.date else datetime.now(ET).date()
    rows = load()

    # 1) closing lines for finished games that don't have one yet (last 3 days, or a backfill)
    start = date.fromisoformat(args.backfill_from) if args.backfill_from else today - timedelta(days=3)
    start = max(start, SEASON_START)
    added = 0
    d = start
    while d < today:
        try:
            for eid, gd, away, home, done in espn_events(d):
                if done and (gd, away, home, "close") not in rows:
                    line = espn_line(eid, "close")
                    if line:
                        rows[(gd, away, home, "close")] = {"date": gd, "away": away, "home": home,
                                                           "kind": "close", **line}
                        added += 1
        except Exception as e:      # one bad day shouldn't stop the rest
            print(f"  ESPN closing lines for {d} failed: {e}")
        d += timedelta(days=1)
    print(f"  closing lines added: {added}")

    # 2) tonight's lines, once a day (the evening run); the morning run has nothing to add
    have_tonight = any(k[0] == today.isoformat() and k[3] == "pregame" for k in rows)
    if not have_tonight:
        new = []
        key = os.environ.get("ODDS_API_KEY", "").strip()
        if key and not args.no_api:
            try:
                new = odds_api_pregame(today, key)
            except Exception as e:
                print(f"  The Odds API failed ({e}); using ESPN")
        if not new:
            try:
                for eid, gd, away, home, done in espn_events(today):
                    if gd == today.isoformat() and not done:
                        line = espn_line(eid, "pregame")
                        if line:
                            new.append({"date": gd, "away": away, "home": home, "kind": "pregame", **line})
            except Exception as e:
                print(f"  ESPN lines for tonight failed: {e}")
        for r in new:
            rows[(r["date"], r["away"], r["home"], "pregame")] = r
        print(f"  tonight's lines: {len(new)} games")
    else:
        print("  tonight's lines already saved")
    save(rows)


if __name__ == "__main__":
    sys.exit(main())
