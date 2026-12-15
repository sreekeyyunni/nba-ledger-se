"""
Injury history for the ML dataset: python injury_log.py (run from pipeline/)

ESPN's injury report only shows today's list, so nothing remembers who was out on a past
game day. This keeps that memory: each run reads ESPN's league-wide injury feed once and
appends to pipeline/data/injury_history.csv only what changed since the last run:

  * a player newly on the list, or whose status or note changed
  * a player who dropped off the list (status "Cleared")

To know a player's status at a game's tip-off, take his last row logged before tip
(fetched_at is UTC). Run hourly on game days by .github/workflows/injury-log.yml.
Append only: never edit or reorder old rows.
"""
import csv
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import bref
from predict import ESPN_INJURIES, TEAMS

OUT = Path(__file__).parent / "data" / "injury_history.csv"
COLS = ["fetched_at", "date_et", "team", "player", "espn_id", "status", "type", "injury_date", "return_date", "note"]


def current(data):
    by_name = {k.lower(): v for k, v in TEAMS.items()}
    rows = {}
    for team in data.get("injuries", []):
        code = by_name.get(team.get("displayName", "").lower())
        if not code:
            continue
        for inj in team.get("injuries", []):
            ath = inj.get("athlete", {}) or {}
            name = ath.get("displayName", "")
            if not name:
                continue
            details = inj.get("details", {}) or {}
            rows[(code, name)] = {
                "team": code, "player": name, "espn_id": str(ath.get("id", "") or ""),
                "status": inj.get("status", ""),
                "type": details.get("type", "") or (inj.get("type", {}) or {}).get("description", ""),
                "injury_date": (inj.get("date", "") or "")[:10],
                "return_date": (details.get("returnDate", "") or "")[:10],
                "note": " ".join((inj.get("shortComment", "") or "").split()),
            }
    return rows


def last_state(path):
    """(team, player) -> last logged row, players marked Cleared dropped."""
    state = {}
    if path.exists():
        with open(path, newline="", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                state[(r["team"], r["player"])] = r
    return {k: r for k, r in state.items() if r["status"] != "Cleared"}


def main(path=OUT):
    data = json.loads(bref.fetch(ESPN_INJURIES))
    now = current(data)
    if not now:
        sys.exit("ESPN injury feed came back empty; nothing logged")
    stamp = datetime.now(timezone.utc)
    base = {"fetched_at": stamp.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "date_et": stamp.astimezone(ZoneInfo("America/New_York")).date().isoformat()}
    before = last_state(path)
    new = []
    for k, r in sorted(now.items()):
        old = before.get(k)
        if not old or any(old[c] != r[c] for c in ("status", "note", "return_date")):
            new.append({**base, **r})
    for k, old in sorted(before.items()):
        if k not in now:
            new.append({**base, "team": old["team"], "player": old["player"], "espn_id": old["espn_id"],
                        "status": "Cleared", "type": "", "injury_date": "", "return_date": "", "note": ""})
    fresh = not path.exists()
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "a", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=COLS)
        if fresh:
            w.writeheader()
        w.writerows(new)
    print(f"{len(now)} players on ESPN's injury list; logged {len(new)} changes to {path.name}")


if __name__ == "__main__":
    main()
