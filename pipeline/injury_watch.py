"""
Pre-tip injury & lineup watch: python injury_watch.py [data dir]   (run from pipeline/)

Runs hourly before tip-off. Pulls ESPN's public injury report (one request), re-rates every team on
today's slate with the predictor's own roster model (predict.team_rating), and compares each team's
injury cost now with what our locked pick already counted (the injuries listed in predictions.csv).
A game is flagged when news since the pick moves the projected spread:
  high  >= 2.5 points (shown in the site banner and sent to Discord if DISCORD_WEBHOOK_URL is set)
  watch >= 1.0 points
Gemini (gemini-3.5-flash-lite, the cheap model) writes one short line per flagged game, only when
something is flagged, so a quiet day costs no Gemini calls.

Writes data/injury_alerts.json: {updated_at, date, active, alerts: [{matchup, away, home, level,
       spread_shift, team_hurt, new_out: [...], pick, note}]}. The file is only rewritten when the
       alerts change, so quiet hours make no commits. Never touches predictions or the picks log.
"""
import csv
import json
import os
import re
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import gemini_call
from voice import VOICE
import predict

DATA = Path(sys.argv[1] if len(sys.argv) > 1 else "../data")
OUT = DATA / "injury_alerts.json"
HIGH, WATCH = 2.5, 1.0
LITE = gemini_call.LITE
LISTED = re.compile(r"([^;(]+?) \((out|questionable), ([\d.]+) pts\)")


def rows(path):
    try:
        with open(path, newline="", encoding="utf-8") as f:
            return list(csv.DictReader(f))
    except FileNotFoundError:
        return []


def slate(day):
    return [r for r in rows(DATA / "predictions.csv")
            if r.get("mode") == "live" and r.get("date") == day and r.get("status") not in ("final", "live")]


def injury_costs(teams, today):
    """Each slate team's injury cost (spread points) from ESPN's report right now, and who is out."""
    tmp = Path("data/injuries_watch.csv")
    predict.INJURY_FILE = tmp            # keep the nightly job's data/injuries.csv untouched
    predict.fetch_injuries_espn()
    avail, status = {}, {}
    for r in rows(tmp):
        s = predict.injury_status(r["note"], today)
        if s < 1:
            k = predict.key(r["player"])
            avail[k] = min(avail.get(k, 1.0), s)
            status[k] = "out" if avail[k] == 0 else "questionable"
    tmp.unlink(missing_ok=True)
    players = predict.load_players()
    out = {}
    for t in teams:
        roster = [p for p in players if p["team"] == t]
        if not roster:
            continue
        full = predict.team_rating(roster)
        cost = (full - predict.team_rating(roster, avail)) * predict.RATING_SPREAD
        hurt = []
        for p in roster:
            if p["player"] in avail:
                c = (full - predict.team_rating(roster, {p["player"]: avail[p["player"]]})) * predict.RATING_SPREAD
                if c >= 0.3:
                    hurt.append((c, p["name"], status[p["player"]]))
        out[t] = {"cost": cost, "hurt": sorted(hurt, reverse=True)}
    return out


def counted(text):
    """Injury cost and names the locked pick already counted, from e.g. 'Jimmy Butler (out, 1.8 pts); ...'."""
    found = LISTED.findall(text or "")
    return sum(float(c) for _, _, c in found), {n.strip() for n, _, _ in found}


def main():
    today = datetime.now(ZoneInfo("America/New_York")).date()
    day = today.isoformat()
    games = slate(day)
    if not games:
        print(f"No games left to tip on {day}.")
        alerts = []
    else:
        teams = {t for g in games for t in (g["away"], g["home"])}
        try:
            now = injury_costs(teams, today)
        except Exception as e:
            print(f"Injury watch skipped: ESPN injury report failed ({e})")
            return
        alerts = []
        for g in games:
            a, h = g["away"], g["home"]
            if a not in now or h not in now:
                continue
            ca, na = counted(g.get("away_injuries"))
            ch, nh = counted(g.get("home_injuries"))
            da, dh = now[a]["cost"] - ca, now[h]["cost"] - ch      # extra cost since the pick
            shift = round(da - dh, 1)                              # + means the home side gained
            if abs(shift) < WATCH:
                continue
            hurt_team = a if da > dh else h
            known = na if hurt_team == a else nh
            new = [f"{n} ({s}, {c:.1f} pts)" for c, n, s in now[hurt_team]["hurt"] if n not in known][:4]
            alerts.append({"matchup": f"{a} @ {h}", "away": a, "home": h, "time_et": g.get("time_et", ""),
                           "level": "high" if abs(shift) >= HIGH else "watch", "spread_shift": shift,
                           "team_hurt": hurt_team, "new_out": new, "pick": g.get("pick", ""), "note": ""})
        alerts.sort(key=lambda x: -abs(x["spread_shift"]))

    try:
        old = json.loads(OUT.read_text(encoding="utf-8"))
    except (FileNotFoundError, ValueError):
        old = {}
    strip = lambda al: [{k: v for k, v in x.items() if k != "note"} for x in al]
    if old.get("date") == day and strip(old.get("alerts", [])) == strip(alerts):
        print(f"No change: {len(alerts)} alert(s).")
        return

    if alerts and gemini_call.has_key():
        prompt = ("Injury news since our locked NBA picks. For each game write ONE line under 25 words for fans: who is "
                  "newly out and what it does to the game, citing the spread shift in points. Use only these facts.\n" +
                  VOICE + "\n\n" +
                  "\n".join(f"{x['matchup']}: {x['team_hurt']} hurt, spread moves {abs(x['spread_shift'])} pts toward "
                            f"{x['home'] if x['spread_shift'] > 0 else x['away']}; newly out: {', '.join(x['new_out']) or 'injury statuses changed'}; our pick {x['pick']}"
                            for x in alerts))
        schema = {"type": "object", "properties": {"notes": {"type": "array", "items": {"type": "object", "properties": {
            "matchup": {"type": "string"}, "note": {"type": "string"}}, "required": ["matchup", "note"]}}}, "required": ["notes"]}
        try:
            got = gemini_call.generate_json(prompt, schema, models=LITE, max_tokens=1024)
            notes = {n.get("matchup", "").replace(" ", ""): str(n.get("note", "")).strip() for n in got.get("notes", [])}
            for x in alerts:
                x["note"] = notes.get(x["matchup"].replace(" ", ""), "")
        except Exception as e:
            print(f"Notes skipped: {e}")

    OUT.write_text(json.dumps({"updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "date": day,
                               "active": any(x["level"] == "high" for x in alerts), "alerts": alerts}, indent=2) + "\n",
                   encoding="utf-8")
    print(f"Wrote {OUT}: {len(alerts)} alert(s)")

    hook = os.environ.get("DISCORD_WEBHOOK_URL", "").strip()
    seen = {x["matchup"] for x in old.get("alerts", []) if old.get("date") == day and x.get("level") == "high"}
    fresh = [x for x in alerts if x["level"] == "high" and x["matchup"] not in seen]
    if hook and fresh:
        text = "\n".join(f"🚨 **{x['matchup']}** {x['time_et']}: spread moves {abs(x['spread_shift'])} pts. "
                         f"{x['note'] or ', '.join(x['new_out'])}" for x in fresh)
        try:
            req = urllib.request.Request(hook, data=json.dumps({"content": text[:1900]}).encode(),
                                         headers={"Content-Type": "application/json", "User-Agent": "second-apron-injury-watch"})
            urllib.request.urlopen(req, timeout=15)
            print(f"Discord: sent {len(fresh)} alert(s)")
        except Exception as e:
            print(f"Discord failed: {e}")


if __name__ == "__main__":
    main()
