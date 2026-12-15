"""
Phone alerts feed: python push_alerts.py [data dir]   (run from pipeline/)

Builds data/push_alerts.json from files the other jobs already wrote (no network, no Gemini):
  value   a player's game since yesterday moved his trade value by $4M+ (data/live_values.csv: game score vs. his own
          three-week norm, $0.25M a point, the same rule as live.py). One per team per game day, the biggest.
  injury  injury news since our pick moved a game's spread (data/injury_alerts.json from injury_watch.py):
          level "high" (2.5+ points) or a newly ruled-out player. Goes to the hurt team.
  vegas   our model and the betting line disagree by 5+ win-probability points on a game
          (data/edge_notes.json from edge_notes.py). Goes to both teams.

Output: {updated_at, alerts: [{id, team, kind, title, body, url, at}]}. Ids are stable, so reruns never
duplicate; alerts older than 48 hours drop off. The Cloudflare Worker (worker/worker.js) reads this file
every 10 minutes and sends each new alert once to the phones that opted in for that team and kind.
Nothing here knows who subscribed.
"""
import csv
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

DATA = Path(sys.argv[1] if len(sys.argv) > 1 else "../data")
OUT = DATA / "push_alerts.json"
KEEP_HOURS = 48
VALUE_MIN_M = 4.0      # one game's trade-value move, $M
VEGAS_MIN_PTS = 5.0    # model vs. market win probability gap, percentage points
PER_POINT_M, CAP_M = 0.25, 10.0   # live.py's rule
TEAMS = {"ATL", "BOS", "BRK", "CHI", "CHO", "CLE", "DAL", "DEN", "DET", "GSW", "HOU", "IND", "LAC", "LAL", "MEM",
         "MIA", "MIL", "MIN", "NOP", "NYK", "OKC", "ORL", "PHI", "PHO", "POR", "SAC", "SAS", "TOR", "UTA", "WAS"}
ALIAS = {"BKN": "BRK", "CHA": "CHO", "PHX": "PHO", "GS": "GSW", "NY": "NYK", "SA": "SAS", "NO": "NOP",
         "UTAH": "UTA", "WSH": "WAS"}


def team(code):
    c = (code or "").strip().upper()
    c = ALIAS.get(c, c)
    return c if c in TEAMS else None


def load_json(path):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return {}


def money(m):
    return f"${abs(m):.1f}M"


def value_alerts(now):
    out = {}
    try:
        rows = list(csv.DictReader(open(DATA / "live_values.csv")))
    except OSError:
        return []
    recent = (now - timedelta(days=1)).date().isoformat()
    for r in rows:
        t = team(r.get("Team"))
        try:
            move = (float(r["last_gmsc"]) - float(r["norm_gmsc"])) * PER_POINT_M
        except (KeyError, TypeError, ValueError):
            continue
        move = max(-CAP_M, min(CAP_M, move))
        day = r.get("last_date") or ""
        if not t or day < recent or abs(move) < VALUE_MIN_M:
            continue
        key = (t, day)
        if key not in out or abs(move) > abs(out[key][0]):
            out[key] = (move, r)
    alerts = []
    for (t, day), (move, r) in out.items():
        up = move > 0
        alerts.append({
            "id": f"value:{day}:{r['Player']}",
            "team": t, "kind": "value",
            "title": f"{r['Player']} trade value {'up' if up else 'down'} {money(move)}",
            "body": f"{r.get('last_line') or 'Last game'}. {'Well above' if up else 'Well below'} his recent norm.",
            "url": "live.html",
        })
    return alerts


def injury_alerts(now):
    d = load_json(DATA / "injury_alerts.json")
    day = d.get("date") or ""
    alerts = []
    if day < (now - timedelta(days=1)).date().isoformat():
        return alerts   # yesterday's news (the source file only changes on game days)
    for a in d.get("alerts") or []:
        t = team(a.get("team_hurt"))
        out = [str(p) for p in a.get("new_out") or []]
        if not t or not (a.get("level") == "high" or out):
            continue
        who = ", ".join(out[:3])
        title = f"Injury news: {who} out" if who else f"Injury news moves {a.get('matchup', 'tonight')}"
        body = (a.get("note") or "").strip() or f"The spread moved {abs(float(a.get('spread_shift') or 0)):.1f} points."
        alerts.append({
            "id": f"injury:{day}:{a.get('matchup')}:{'|'.join(sorted(out)) or a.get('level')}",
            "team": t, "kind": "injury",
            "title": f"{title} ({a.get('matchup')}, {a.get('time_et', '')})".replace(", )", ")"),
            "body": body[:180], "url": "predict.html",
        })
    return alerts


def vegas_alerts(now):
    d = load_json(DATA / "edge_notes.json")
    day = d.get("date") or ""
    alerts = []
    if day < (now - timedelta(days=1)).date().isoformat():
        return alerts
    for g in d.get("games") or []:
        try:
            edge = float(g.get("model_edge"))
        except (TypeError, ValueError):
            continue
        if abs(edge) < VEGAS_MIN_PTS:
            continue
        home, away = team(g.get("home")), team(g.get("away"))
        likes = home if edge > 0 else away   # model_edge is home win probability, model minus market
        why = (g.get("why_model_disagrees") or "").strip()
        for t in (away, home):
            if not t:
                continue
            alerts.append({
                "id": f"vegas:{day}:{g.get('matchup')}:{t}",
                "team": t, "kind": "vegas",
                "title": f"We disagree with Vegas on {g.get('matchup')} ({g.get('time_et', '')})".replace(" ()", ""),
                "body": (f"Our model likes {likes} {abs(edge):.0f} points more than the line. " + why)[:180],
                "url": "predict.html",
            })
    return alerts


def main(now=None):
    now = now or datetime.now(timezone.utc)
    stamp = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    old = {a["id"]: a for a in load_json(OUT).get("alerts") or [] if a.get("id")}
    cutoff = (now - timedelta(hours=KEEP_HOURS)).strftime("%Y-%m-%dT%H:%M:%SZ")
    merged = {i: a for i, a in old.items() if a.get("at", "") >= cutoff}
    for a in value_alerts(now) + injury_alerts(now) + vegas_alerts(now):
        if a["id"] in old:
            continue   # already published (keep its first time, even if it has aged out)
        merged[a["id"]] = {**a, "at": stamp}
    alerts = sorted(merged.values(), key=lambda a: (a["at"], a["id"]), reverse=True)[:60]
    if alerts == sorted([a for a in old.values() if a.get("at", "") >= cutoff], key=lambda a: (a["at"], a["id"]), reverse=True)[:60] and OUT.exists():
        print(f"push_alerts: no change ({len(alerts)} alerts)")
        return
    OUT.write_text(json.dumps({"updated_at": stamp, "alerts": alerts}, indent=1) + "\n")
    print(f"push_alerts: {len(alerts)} alerts in the last {KEEP_HOURS}h")


if __name__ == "__main__":
    main()
