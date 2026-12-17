"""
"Why they're winning" recap: python recap.py [data dir]

A short card per team for fans who don't have time to watch: how the last two weeks went,
who is driving it, who is in or out, and whether the schedule explains it. Sentences come
from templates filled with numbers from files the nightly job already keeps, so it makes no
network requests and needs no key. Runs Monday, Wednesday and Friday mornings.

Reads  pipeline/data/schedule_2026_27.csv  results and next week's games (ESPN)
       data/game_lines.csv                 three weeks of box scores (live.py, ESPN)
       pipeline/data/injuries.csv          injury notes
       data/team_power.csv                 team ratings, for opponent strength
Writes data/recap.csv: Team, headline, verdict, line1..line3, schedule, l2_w, l2_l, l2_margin,
       opp_rating, season_w, season_l, trend, updated
"""
import csv
import re
import sys
from datetime import date, datetime, timedelta
from pathlib import Path
from statistics import mean

HERE = Path(__file__).parent / "data"
DATA = Path(sys.argv[1] if len(sys.argv) > 1 else "../data")
WINDOW, WEEK, AHEAD = 14, 7, 7
NAMES = {"ATL": "Hawks", "BOS": "Celtics", "BRK": "Nets", "CHO": "Hornets", "CHI": "Bulls", "CLE": "Cavaliers",
         "DAL": "Mavericks", "DEN": "Nuggets", "DET": "Pistons", "GSW": "Warriors", "HOU": "Rockets", "IND": "Pacers",
         "LAC": "Clippers", "LAL": "Lakers", "MEM": "Grizzlies", "MIA": "Heat", "MIL": "Bucks", "MIN": "Timberwolves",
         "NOP": "Pelicans", "NYK": "Knicks", "OKC": "Thunder", "ORL": "Magic", "PHI": "76ers", "PHO": "Suns",
         "POR": "Trail Blazers", "SAC": "Kings", "SAS": "Spurs", "TOR": "Raptors", "UTA": "Jazz", "WAS": "Wizards"}
COLS = ["Team", "headline", "verdict", "line1", "line2", "line3", "schedule", "l2_w", "l2_l", "l2_margin",
        "opp_rating", "season_w", "season_l", "trend", "updated"]


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def rows(path):
    return list(csv.DictReader(open(path))) if Path(path).exists() else []


def ordinal(n):
    return f"{n}{'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"


def last_name(p):
    parts = [w for w in p.split() if w.rstrip(".") not in ("Jr", "Sr", "II", "III", "IV")]
    return parts[-1] if parts else p


def results(sched, team, lo, hi):
    """(date, opp, margin, home) for finished games in [lo, hi)."""
    out = []
    for g in sched:
        if not (lo <= g["date"] < hi) or num(g["home_pts"]) is None or num(g["away_pts"]) is None:
            continue
        m = num(g["home_pts"]) - num(g["away_pts"])
        if g["home"] == team:
            out.append((g["date"], g["away"], m, True))
        elif g["away"] == team:
            out.append((g["date"], g["home"], -m, False))
    return out


def players(lines, team, week_start):
    """Per player: this week's and the two weeks before (games, minutes, points, game score, starts)."""
    by = {}
    for r in lines:
        if r["team"] != team:
            continue
        side = "wk" if r["date"] >= week_start else "base"
        by.setdefault(r["player"], {"wk": [], "base": []})[side].append(r)

    def avg(gs, k):
        v = [num(g.get(k)) for g in gs if num(g.get(k)) is not None]
        return mean(v) if v else 0.0
    out = {}
    for p, d in by.items():
        out[p] = {s: {"g": len(gs), "min": avg(gs, "min"), "pts": avg(gs, "pts"), "gs": avg(gs, "gmsc"),
                      "starts": sum(g.get("starter") == "1" for g in gs),
                      "fg3": sum(num(g.get("fg3")) or 0 for g in gs), "fg3a": sum(num(g.get("fg3a")) or 0 for g in gs),
                      "has3": any(g.get("fg3a", "") != "" for g in gs)}
                  for s, gs in d.items()}
    return out


def reasons(team, pl, wk_games, base_games, inj, l2, moved, arrived, gone):
    """Candidate lines, each (sign, weight, text): sign +1 helps, -1 hurts."""
    out = []
    n_wk = len(wk_games)
    for p, d in pl.items():
        w, b = d["wk"], d["base"]
        name = p
        if w["g"] and b["g"] >= 2 and w["min"] >= 18:
            diff = w["gs"] - b["gs"]
            up = w["pts"] - b["pts"]
            if diff >= 4 and (up >= 3 or diff >= 5) and up > 0:
                out.append((1, diff / 2 + up / 2 + w["pts"] / 5,
                            f"{name} {'is on a heater' if up >= 5 else 'is playing his best ball'}: {w['pts']:.0f} points a game "
                            f"this week, up from {b['pts']:.0f}."))
            elif diff <= -4 and b["gs"] >= 8 and b["pts"] >= 8 and b["pts"] - w["pts"] >= 3:
                out.append((-1, -diff / 2 - up / 2 + b["pts"] / 5,
                            f"{name} has cooled off: {w['pts']:.0f} a game this week, down from {b['pts']:.0f}."))
        if w["g"] and b["g"] >= 2 and w["min"] - b["min"] >= 5 and w["min"] >= 18 and w["pts"] - b["pts"] >= 4:
            out.append((1, 3 + (w["pts"] - b["pts"]) / 3,
                        f"{name} has earned a bigger role: {w['min']:.0f} minutes and {w['pts']:.0f} points a game, "
                        f"up from {b['min']:.0f} and {b['pts']:.0f}."))
        if not w["g"] and b["g"] >= 3 and b["min"] >= 24 and n_wk >= 2 and moved.get(p, team) == team:
            note = inj.get(p, "")
            why = f" ({note})" if note else ""
            out.append((-1, 4 + b["pts"] / 4,
                        f"{name} missed {'both' if n_wk == 2 else f'all {n_wk}'} games this week{why}. "
                        f"He was giving them {b['pts']:.0f} a game."))
        if p in gone and b["g"] >= 2 and b["min"] >= 20:
            out.append((-1, 4 + b["pts"] / 4, f"{name} is gone, now with the {NAMES.get(gone[p], gone[p])}. "
                                              f"He was giving them {b['pts']:.0f} a game."))
        if w["g"] and b["g"] <= 1 and len(base_games) >= 3 and w["min"] >= 20:
            sign = 1 if w["gs"] >= 8 else 0
            per = f"{w['pts']:.0f} points in {w['min']:.0f} minutes" + (" a game so far." if w["g"] > 1 else " in his first game.")
            if p in arrived:
                out.append((sign, 5, f"New arrival: {name} came over from {NAMES.get(arrived[p], arrived[p])} and has {per}"))
            else:
                out.append((sign, 5, f"{name} is back in the lineup: " + per.replace("first game", "first game back")))
        if w["starts"] and not b["starts"] and b["g"] >= 2:
            out.append((0, 2.5, f"New starter: {name} has started {w['starts']} of {n_wk} games this week."))

    # team shooting from three, once the box scores carry it
    wk3 = [d["wk"] for d in pl.values() if d["wk"]["has3"]]
    b3 = [d["base"] for d in pl.values() if d["base"]["has3"]]
    a_w, a_b = sum(x["fg3a"] for x in wk3), sum(x["fg3a"] for x in b3)
    if a_w >= 40 and a_b >= 60:
        pw, pb = sum(x["fg3"] for x in wk3) / a_w, sum(x["fg3"] for x in b3) / a_b
        if abs(pw - pb) >= 0.05:
            hot = pw > pb
            out.append((1 if hot else -1, abs(pw - pb) * 100,
                        f"{'Hot' if hot else 'Cold'} from three: {pw:.0%} this week, {'up' if hot else 'down'} from {pb:.0%}."))

    close = [g for g in l2 if abs(g[2]) <= 5]
    if len(close) >= 2:
        cw = sum(g[2] > 0 for g in close)
        if cw >= len(close) - 0 and cw >= 2:
            out.append((1, 3 + cw, f"They're closing tight games: {cw}-0 in games decided by 5 or fewer."))
        elif cw == 0:
            out.append((-1, 3 + len(close), f"They keep losing close ones: 0-{len(close)} in games decided by 5 or fewer."))
    blow = [g for g in wk_games if abs(g[2]) >= 25]
    for g in blow[-1:]:
        out.append((1 if g[2] > 0 else -1, 4,
                    f"{'Won' if g[2] > 0 else 'Lost'} by {abs(g[2]):.0f} {'against' if g[3] else 'at'} {NAMES.get(g[1], g[1])} "
                    f"on {datetime.strptime(g[0], '%Y-%m-%d'):%b %-d}."))
    best = {}                                   # one line per player: keep the strongest
    for c in out:
        who = next((p for p in pl if c[2].startswith(p) or f" {p} " in c[2]), c[2])
        if who not in best or c[1] > best[who][1]:
            best[who] = c
    return list(best.values())


def movement(lines):
    """Latest team per player, and players whose earlier games were for another team."""
    latest, first = {}, {}
    for r in sorted(lines, key=lambda r: r["date"]):
        first.setdefault(r["player"], r["team"])
        latest[r["player"]] = r["team"]
    return latest, {p: first[p] for p in latest if first[p] != latest[p]}


def card(team, sched, lines, inj, power, today, moved, arrived):
    lo = (today - timedelta(days=WINDOW)).isoformat()
    wk = (today - timedelta(days=WEEK)).isoformat()
    t = today.isoformat()
    season = results(sched, team, "0", t)
    l2 = results(sched, team, lo, t)
    wk_games = [g for g in l2 if g[0] >= wk]
    base_games = results(sched, team, (today - timedelta(days=21)).isoformat(), wk)
    sw, sl = sum(g[2] > 0 for g in season), sum(g[2] < 0 for g in season)
    w, l = sum(g[2] > 0 for g in l2), sum(g[2] < 0 for g in l2)
    margin = mean(g[2] for g in l2) if l2 else 0.0
    rating = lambda x: num(power.get(x, {}).get("rating")) or 0.0
    opp = mean(rating(g[1]) for g in l2) if l2 else 0.0
    nick = NAMES.get(team, team)
    head = f"{nick}: {sw}-{sl}, {w}-{l} in the last two weeks ({margin:+.1f} a game)"
    streak = 0
    for g in reversed(season):
        if streak == 0 or (g[2] > 0) == (streak > 0):
            streak += 1 if g[2] > 0 else -1
        else:
            break
    trend = "up" if l2 and w / len(l2) >= 0.6 else "down" if l2 and w / len(l2) <= 0.4 else "even"
    if trend != "up" and streak >= 2:
        trend = "turning"

    cands = reasons(team, players(lines, team, wk), wk_games, base_games, inj, l2, moved,
                    {p: t0 for p, t0 in arrived.items() if moved.get(p) == team},
                    {p: moved[p] for p, t0 in arrived.items() if t0 == team})
    want = 1 if trend in ("up", "turning") else -1 if trend == "down" else 0
    cands.sort(key=lambda c: -c[1])
    lead = next((c for c in cands if c[0] == want), None) if want else (cands[0] if cands else None)
    intro = {"turning": f"Won the last {streak}", "up": "Why they're winning",
             "down": "Why they're losing", "even": "A mixed two weeks"}[trend]
    if lead:
        verdict = f"{intro}: {lead[2]}"
    elif not l2:
        verdict = "No games in the last two weeks."
    else:
        verdict = f"{intro}: " + ("nobody is far off their usual level, so it's a team-wide thing."
                                  if trend != "even" else "no big swings, the usual guys at their usual level.")
    rest = [c[2] for c in cands if c is not lead][:3]
    if not any(c[0] == -1 for c in cands if c[2] in rest) and trend in ("up", "turning"):
        outs = [c for c in cands if c[0] == -1 and c is not lead]
        if outs and len(rest) == 3:
            rest[-1] = "Worry: " + outs[0][2]

    # schedule check and next week
    if not l2:
        sched_txt = ""
    elif opp >= 2:
        sched_txt = "Schedule check: a tough stretch, against mostly good teams."
    elif opp <= -2:
        sched_txt = "Schedule check: a soft stretch, so the record flatters them a bit." if trend != "down" \
            else "Schedule check: not the excuse. These were mostly weaker teams."
    else:
        sched_txt = "Schedule check: about average opponents, so the record is mostly real."
    ahead = [g for g in sched if t <= g["date"] < (today + timedelta(days=AHEAD)).isoformat()
             and num(g["home_pts"]) is None and team in (g["home"], g["away"])]
    if ahead:
        bits = []
        for g in ahead:
            o = g["away"] if g["home"] == team else g["home"]
            rk = power.get(o, {}).get("rank")
            tag = f" ({ordinal(int(rk))})" if rk and (int(rk) <= 5 or int(rk) >= 26) else ""
            bits.append(("" if g["home"] == team else "at ") + o + tag)
        road = sum(g["away"] == team for g in ahead)
        extra = f", {road} on the road" if road >= 3 else ""
        sched_txt += f" Next: {', '.join(bits)}{extra}."
    sched_txt = sched_txt.strip()
    rest += [""] * (3 - len(rest))
    return {"Team": team, "headline": head, "verdict": verdict, "line1": rest[0], "line2": rest[1],
            "line3": rest[2], "schedule": sched_txt, "l2_w": w, "l2_l": l, "l2_margin": f"{margin:.1f}",
            "opp_rating": f"{opp:.1f}", "season_w": sw, "season_l": sl, "trend": trend}


def short_note(note):
    """'Out - Anunoby (hamstring) is questionable ...' -> 'hamstring, questionable'"""
    m = re.search(r"\(([^)]+)\)", note)
    status = note.split(" - ")[0].strip().lower()
    status = "day-to-day" if status.startswith("day") else status
    return f"{m.group(1)}, {status}" if m else status


def main(today=None):
    today = today or date.today()
    sched = rows(HERE / "schedule_2026_27.csv")
    lines = rows(DATA / "game_lines.csv")
    inj = {r["player"]: short_note(r["note"]) for r in rows(HERE / "injuries.csv")}
    power = {r["team"]: r for r in rows(DATA / "team_power.csv")}
    teams = sorted(power or NAMES, key=lambda x: NAMES.get(x, x))
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M")
    moved, arrived = movement(lines)
    out = [{**card(t, sched, lines, inj, power, today, moved, arrived), "updated": stamp} for t in teams]
    with open(DATA / "recap.csv", "w", newline="") as f:
        w = csv.DictWriter(f, COLS, lineterminator="\n")
        w.writeheader()
        w.writerows(out)
    print(f"::notice::recap.py: {len(out)} team cards")


if __name__ == "__main__":
    d = date.fromisoformat(sys.argv[2]) if len(sys.argv) > 2 else None
    main(d)
