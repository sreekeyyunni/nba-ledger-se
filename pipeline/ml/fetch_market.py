"""
Past NBA closing lines for the odds backtest: python ml/fetch_market.py (run from pipeline/)

Source: Bet Better's "Closing odds vs results" open dataset on Mendeley Data
(doi:10.17632/5mygfmbjsj.1, CC BY 4.0, credit Bet Better, betbetter.world/studies).
Each game's closing home win probability with the books' margin removed, 3+ books averaged.
Downloaded once and cached as ml/data/market_history.csv (dates converted to US Eastern,
teams to Basketball Reference codes).
"""
import csv
import io
import json
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from predict import TEAMS  # noqa: E402

OUT = Path("ml/data/market_history.csv")
FILES = "https://data.mendeley.com/public-api/datasets/5mygfmbjsj/files?folder_id=root&version=1"
ALIASES = {"LA Clippers": "LAC", "Los Angeles Clippers": "LAC", "Charlotte Bobcats": "CHO",
           "New Jersey Nets": "BRK", "New Orleans Hornets": "NOP", "Seattle SuperSonics": "OKC"}
CODES = set(TEAMS.values())


def get(url):
    return subprocess.run(["curl", "-sSfL", "-m", "60", "-A", "nba-asset-tracker (personal project)", url],
                          capture_output=True, check=True).stdout.decode("utf-8")


def team(name):
    name = name.strip()
    if name in CODES:
        return name
    return TEAMS.get(name) or ALIASES.get(name)


def main():
    if OUT.exists():
        print(f"{OUT} already cached")
        return
    files = json.loads(get(FILES))
    nba = [f for f in files if f["filename"].lower().startswith("nba")]
    if not nba:
        sys.exit("no NBA file in the dataset: " + ", ".join(f["filename"] for f in files))
    print("downloading", nba[0]["filename"])
    rows = list(csv.DictReader(io.StringIO(get(nba[0]["content_details"]["download_url"]))))
    print("columns:", list(rows[0]))
    out, unknown = [], set()
    for r in rows:
        h, a = team(r["home_team"]), team(r["away_team"])
        if not h or not a:
            unknown.update(x for x, c in ((r["home_team"], h), (r["away_team"], a)) if not c)
            continue
        ts = r["date_utc"].strip().replace("Z", "+00:00")
        timed = "T" in ts or " " in ts
        if timed:        # a full timestamp: convert to the US date of the game
            dt = datetime.fromisoformat(ts)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=ZoneInfo("UTC"))
            day = dt.astimezone(ZoneInfo("America/New_York")).date().isoformat()
        else:            # a UTC date only: the US date is that day or the day before (matched both ways later)
            day = ts[:10]
        out.append([day, int(timed), a, h, r["home_no_vig_close_prob"], r.get("n_books", "")])
    if unknown:
        print("skipped unknown teams:", sorted(unknown))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["date", "has_time", "away", "home", "home_prob", "books"])
        w.writerows(out)
    print(f"saved {len(out)} games to {OUT}")


if __name__ == "__main__":
    main()
