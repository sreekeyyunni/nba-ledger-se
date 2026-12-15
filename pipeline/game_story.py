"""
"Explain this game": a 60-second story of why each game was won, for fans who didn't watch.
python game_story.py [data dir] [--date YYYY-MM-DD]

For every finished game of the last two days that has no story yet:
  1. the play-by-play (the same compact ESPN file pbp.py keeps in pipeline/data/pbp/2026-27/;
     a game not saved yet is fetched once and saved there, so the Monday pbp.py run skips it)
  2. facts worked out here, not by the model: score by quarter, lead changes, biggest lead, the
     biggest run, when the winner took the lead for good, the score with five minutes left,
     who scored in crunch time, and the stat edges (threes, free throws, points off turnovers,
     second-chance points, points at the rim, rebounds)
  3. context the site already has: our pregame pick and the Vegas line (data/predictions.csv),
     tonight's trade-value moves (data/live_values.csv) and Film room plays from the game
     (data/film_room.json)
  4. Gemini Flash-Lite turns those facts into a headline, a ~120-word story, three "why" bullets
     and the key moment, up to 8 games per call, told to use only the facts given.
     Without a key, or if Gemini fails, a plain template story is written from the same facts,
     so every finished game always has one.

Film room tags arrive later in the day (film-room.yml, 15:30 UTC). Each run links any new Film
room plays to their game, and a run rewrites up to 8 recent stories that gained film or were
left on the template because Gemini was down (one extra call).

Writes data/game_stories.json: {updated_at, games: [...]}, newest first, last 14 days.
Shown on recap.html (each team's latest game) and live.html (each finished game).
Budget: Flash-Lite, at most 3 calls a run (GEMINI_MAX_CALLS), about $0.50 a month
(docs/GEMINI_BUDGET.md).
"""
import csv
import gzip
import json
import os
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

os.environ.setdefault("GEMINI_MAX_CALLS", "3")
import gemini_call  # noqa: E402
import pbp  # noqa: E402

ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
DATA = Path(ARGS[0] if ARGS else "../data")
OUT = DATA / "game_stories.json"
HERE = Path(__file__).parent / "data"
KEEP_DAYS = 14
FACT_DAYS = 3          # days a story keeps its full facts (for rewrites once Film room plays arrive)
LOOKBACK_DAYS = 2      # days of games each run checks for missing stories
BATCH = 8              # games per Gemini call
MAX_REWRITES = 8       # stories rewritten with new Film room plays, per run (one call)
ET = ZoneInfo("America/New_York")

NAMES = {"ATL": "Hawks", "BOS": "Celtics", "BRK": "Nets", "CHO": "Hornets", "CHI": "Bulls", "CLE": "Cavaliers",
         "DAL": "Mavericks", "DEN": "Nuggets", "DET": "Pistons", "GSW": "Warriors", "HOU": "Rockets", "IND": "Pacers",
         "LAC": "Clippers", "LAL": "Lakers", "MEM": "Grizzlies", "MIA": "Heat", "MIL": "Bucks", "MIN": "Timberwolves",
         "NOP": "Pelicans", "NYK": "Knicks", "OKC": "Thunder", "ORL": "Magic", "PHI": "76ers", "PHO": "Suns",
         "POR": "Trail Blazers", "SAC": "Kings", "SAS": "Spurs", "TOR": "Raptors", "UTA": "Jazz", "WAS": "Wizards"}
RIM = ("Layup", "Dunk", "Tip", "Putback", "Finger Roll", "Alley Oop")
QNAME = {1: "first quarter", 2: "second quarter", 3: "third quarter", 4: "fourth quarter"}

SYSTEM = """You write "explain this game in 60 seconds" stories for busy NBA fans who did not watch.
For each game you get facts worked out from the play-by-play and box score, plus our pregame pick,
the Vegas line, trade-value moves and Film room notes when we have them.
Explain WHY the winner won: the stretch that decided it, the stat edge that mattered, and who made it happen.
Rules:
- Use only the facts given. Never invent plays, quotes, injuries, records or numbers. Copy numbers exactly.
- Plain English, like a smart friend catching you up. No hype words, no emojis, no betting advice.
- headline: at most 10 words, says what decided the game (not just who won).
- story: 90-130 words, 4-6 sentences: how it was decided, the turning point, the edge in numbers,
  the star, and what it means for the loser in one clause. Mention the final score once.
- why: exactly 3 short reasons, each at most 16 words, most important first.
- key_moment: one sentence on the single stretch or play that swung it, with the quarter and the score.
- If our pick was wrong or it was an upset by the Vegas line, say so in one short clause.
- If Film room notes are given, use one of them as evidence for a reason.
Return one entry per game, with the same event id."""

SCHEMA = {
    "type": "object",
    "properties": {"games": {"type": "array", "items": {
        "type": "object",
        "properties": {
            "event": {"type": "string"},
            "headline": {"type": "string"},
            "story": {"type": "string"},
            "why": {"type": "array", "items": {"type": "string"}},
            "key_moment": {"type": "string"},
        },
        "required": ["event", "headline", "story", "why", "key_moment"],
    }}},
    "required": ["games"],
}


# ---------- inputs ----------

def rows(path):
    try:
        with open(path, newline="") as f:
            return list(csv.DictReader(f))
    except FileNotFoundError:
        return []


def num(x, default=0.0):
    try:
        return float(x)
    except (TypeError, ValueError):
        return default


def pair(s):
    try:
        m, a = str(s).split("-")
        return int(m), int(a)
    except ValueError:
        return 0, 0


def load_game(event):
    path = pbp.OUT / f"{event}.json.gz"
    if not path.exists():
        return None
    with gzip.open(path, "rt") as f:
        return json.load(f)


def ensure_day(day, index, have):
    """Make sure every finished game on `day` is in the pbp cache (fetches ESPN once per new game)."""
    saved = 0
    try:
        events = pbp.fetch(pbp.SCOREBOARD.format(ymd=day.replace("-", ""))).get("events", [])
    except Exception as e:
        print(f"::warning::game_story.py: scoreboard {day} failed ({type(e).__name__}); using saved games only")
        return 0
    for ev in events:
        if ev["id"] in have or not ev.get("status", {}).get("type", {}).get("completed"):
            continue
        try:
            game = pbp.compact(pbp.fetch(pbp.SUMMARY.format(id=ev["id"])), ev["id"], day)
        except Exception as e:
            print(f"game_story.py: game {ev['id']} not fetched ({type(e).__name__})")
            continue
        if len(game["plays"]) < 100 or len(game["box"]) < 10:   # not fully posted yet; next run
            continue
        pbp.OUT.mkdir(parents=True, exist_ok=True)
        with gzip.open(pbp.OUT / f"{ev['id']}.json.gz", "wt") as f:
            json.dump(game, f, separators=(",", ":"))
        index.append({"date": day, "event": ev["id"], "teams": " ".join(game["teams"])})
        have.add(ev["id"])
        saved += 1
    return saved


# ---------- facts from the play-by-play ----------

def elapsed(period, clock):
    """Seconds since tip-off."""
    period = int(period or 1)
    if period <= 4:
        return (period - 1) * 720 + (720 - clock)
    return 2880 + (period - 5) * 300 + (300 - clock)


def mmss(t_left):
    t_left = max(0, int(round(t_left)))
    return f"{t_left // 60}:{t_left % 60:02d}"


def when(t):
    """'4:12 left in the third quarter' from seconds since tip-off."""
    if t < 2880:
        q = int(t // 720) + 1
        return f"{mmss(q * 720 - t)} left in the {QNAME[q]}"
    ot = int((t - 2880) // 300) + 1
    return f"{mmss(2880 + ot * 300 - t)} left in {'overtime' if ot == 1 else f'overtime {ot}'}"


def period_name(p):
    return QNAME.get(p) or ("overtime" if p == 5 else f"overtime {p - 4}")


def game_score(r):
    fgm, fga = pair(r["FG"])
    ftm, fta = pair(r["FT"])
    n = lambda k: num(r.get(k))
    return round(n("PTS") + 0.4 * fgm - 0.7 * fga - 0.4 * (fta - ftm) + 0.7 * n("OREB") + 0.3 * n("DREB")
                 + n("STL") + 0.7 * n("AST") + 0.7 * n("BLK") - 0.4 * n("PF") - n("TO"), 1)


def facts(g, away, home):
    """Everything the story needs, from one compact pbp game. away/home are site team codes."""
    box = [dict(zip(g["box_cols"], r)) for r in g["box"]]
    names = {r["id"]: r["name"] for r in box}
    C = {k: i for i, k in enumerate(g["play_cols"])}
    other = {away: home, home: away}
    score = {away: 0, home: 0}
    by_q = {away: {}, home: {}}
    extra = {t: {"to": 0, "oreb": 0, "rim": 0} for t in (away, home)}
    origin = {away: None, home: None}
    events = []          # (t, team, pts, player, home lead after)
    lead_changes = ties = 0
    last_sign = 0
    at5 = None
    for p in g["plays"]:
        team, kind = p[C["team"]], p[C["type"]]
        if team not in score:
            continue
        t = elapsed(p[C["period"]], p[C["clock"]])
        if at5 is None and t >= 2580:
            at5 = (score[away], score[home])
        opp = other[team]
        if "Turnover" in kind:
            origin[opp], origin[team] = "to", None
        elif kind == "Offensive Rebound":
            origin[team] = origin[team] or "oreb"
        elif kind == "Defensive Rebound":
            origin[team] = origin[opp] = None
        made, val = p[C["made"]], int(p[C["value"]] or 0)
        if not (made and val):
            continue
        score[team] += val
        per = int(p[C["period"]] or 1)
        by_q[team][per] = by_q[team].get(per, 0) + val
        if origin[team]:
            extra[team][origin[team]] += val
        if p[C["shot"]] and any(k in kind for k in RIM):
            extra[team]["rim"] += val
        is_ft = "Free Throw" in kind
        if not is_ft or kind.rstrip().endswith(("2 of 2", "1 of 1", "3 of 3")):
            origin[team] = None
        origin[opp] = None
        lead = score[home] - score[away]
        sign = (lead > 0) - (lead < 0)
        if sign and last_sign and sign != last_sign:
            lead_changes += 1
        if not sign and t > 0:
            ties += 1
        if sign:
            last_sign = sign
        events.append((t, team, val, names.get(p[C["p1"]], ""), lead))
    if not events:
        return None
    end_t = max(2880, events[-1][0])
    if at5 is None:
        at5 = (score[away], score[home])
    winner = home if score[home] > score[away] else away
    loser = other[winner]
    w_sign = 1 if winner == home else -1

    # biggest lead for each side
    max_lead = {away: (0, 0), home: (0, 0)}
    for t, _, _, _, lead in events:
        for team, s in ((home, 1), (away, -1)):
            if s * lead > max_lead[team][0]:
                max_lead[team] = (s * lead, t)

    # the winner took the lead for good after the last moment the loser led or it was tied
    for_good = None
    for i in range(len(events) - 1, -1, -1):
        if w_sign * events[i][4] <= 0:
            if i + 1 < len(events):
                nxt = events[i + 1]
                for_good = {"when": when(nxt[0]), "by": nxt[3],
                            "score": score_at(events, i + 1, away, home)}
            break
    wire = for_good is None and all(w_sign * e[4] > 0 for e in events)

    # biggest unanswered run and best 6-minute stretch for each side
    runs = {away: None, home: None}
    i = 0
    while i < len(events):
        j, team, pts, who = i, events[i][1], 0, {}
        while j < len(events) and events[j][1] == team:
            pts += events[j][2]
            who[events[j][3]] = who.get(events[j][3], 0) + events[j][2]
            j += 1
        if pts > (runs[team] or {}).get("pts", 0):
            runs[team] = {"pts": pts, "start": when(events[i][0]), "end": when(events[j - 1][0]),
                          "from": score_at(events, i - 1, away, home) if i else "tied 0-0",
                          "to": score_at(events, j - 1, away, home),
                          "led_by": max(who, key=who.get) if who else ""}
        i = j
    stretch = {away: None, home: None}
    for i in range(len(events)):
        tally = {away: 0, home: 0}
        for j in range(i, len(events)):
            if events[j][0] - events[i][0] > 360:
                break
            tally[events[j][1]] += events[j][2]
            for team in (away, home):
                d = tally[team] - tally[other[team]]
                if d > (stretch[team] or {}).get("diff", 0):
                    stretch[team] = {"diff": d, "for": tally[team], "against": tally[other[team]],
                                     "start": when(events[i][0]), "end": when(events[j][0]),
                                     "to": score_at(events, j, away, home)}

    # crunch time: last five minutes of regulation plus overtime
    clutch = {}
    for t, team, pts, who, _ in events:
        if t >= 2580 and who:
            clutch.setdefault(team, {})
            clutch[team][who] = clutch[team].get(who, 0) + pts
    close_late = abs(at5[1] - at5[0]) <= 6

    # team totals from the box score
    tot = {}
    for team in (away, home):
        rs = [r for r in box if r["team"] == team]
        s = lambda k: int(sum(num(r.get(k)) for r in rs))
        fg = [sum(pair(r["FG"])[i] for r in rs) for i in (0, 1)]
        fg3 = [sum(pair(r["3PT"])[i] for r in rs) for i in (0, 1)]
        ft = [sum(pair(r["FT"])[i] for r in rs) for i in (0, 1)]
        tot[team] = {"fg": f"{fg[0]}-{fg[1]}", "fg_pct": round(100 * fg[0] / fg[1], 1) if fg[1] else None,
                     "threes": f"{fg3[0]}-{fg3[1]}", "ft": f"{ft[0]}-{ft[1]}",
                     "rebounds": s("OREB") + s("DREB"), "off_rebounds": s("OREB"), "assists": s("AST"),
                     "turnovers": s("TO"), "points_off_turnovers": extra[team]["to"],
                     "second_chance_points": extra[team]["oreb"], "points_at_rim": extra[team]["rim"],
                     "_3m": fg3[0], "_ftm": ft[0]}
    W, L = tot[winner], tot[loser]
    edges = [
        (3 * (W["_3m"] - L["_3m"]), f"{NAMES[winner]} made {W['_3m']} threes to {L['_3m']}"),
        (W["_ftm"] - L["_ftm"], f"{NAMES[winner]} made {W['_ftm']} free throws to {L['_ftm']}"),
        (W["points_off_turnovers"] - L["points_off_turnovers"],
         f"{W['points_off_turnovers']}-{L['points_off_turnovers']} in points off turnovers "
         f"({L['turnovers']} {NAMES[loser]} turnovers, {W['turnovers']} for {NAMES[winner]})"),
        (W["second_chance_points"] - L["second_chance_points"],
         f"{W['second_chance_points']}-{L['second_chance_points']} in second-chance points "
         f"({W['off_rebounds']} offensive rebounds to {L['off_rebounds']})"),
        (W["points_at_rim"] - L["points_at_rim"],
         f"{W['points_at_rim']}-{L['points_at_rim']} in points at the rim (layups and dunks)"),
    ]
    edges = [e for e in sorted(edges, key=lambda e: -e[0]) if e[0] >= 4][:3]
    for team in tot:
        tot[team] = {k: v for k, v in tot[team].items() if not k.startswith("_")}

    # stars
    def line(r):
        out = f"{int(num(r['PTS']))} pts, {int(num(r['OREB']) + num(r['DREB']))} reb, {int(num(r['AST']))} ast"
        fgm, fga = pair(r["FG"])
        out += f" on {fgm}-{fga} shooting"
        m3, a3 = pair(r["3PT"])
        if m3 >= 3:
            out += f", {m3}-{a3} from three"
        return out
    stars = {}
    for team in (away, home):
        rs = sorted((r for r in box if r["team"] == team), key=lambda r: -game_score(r))[:2]
        stars[team] = [{"name": r["name"], "line": line(r), "game_score": game_score(r),
                        "minutes": int(num(r["MIN"]))} for r in rs]

    periods = sorted(set(by_q[away]) | set(by_q[home]))
    quarters = [{"period": period_name(p), away: by_q[away].get(p, 0), home: by_q[home].get(p, 0)} for p in periods]
    best_q = max((q for q in quarters), key=lambda q: q[winner] - q[loser])
    return {
        "away": away, "home": home, "winner": winner, "loser": loser,
        "final": {away: score[away], home: score[home]}, "margin": abs(score[home] - score[away]),
        "overtimes": max(0, len([p for p in periods if p > 4])),
        "quarters": quarters,
        "best_quarter_for_winner": {"period": best_q["period"], "score": f"{best_q[winner]}-{best_q[loser]}"},
        "lead_changes": lead_changes, "ties": ties, "wire_to_wire": wire,
        "biggest_lead": {t: {"points": max_lead[t][0], "at": when(max_lead[t][1]) if max_lead[t][0] else ""}
                         for t in (away, home)},
        "winner_took_lead_for_good": for_good,
        "score_with_5_min_left": {away: at5[0], home: at5[1]}, "close_late": close_late,
        "crunch_time_points": {t: dict(sorted(v.items(), key=lambda kv: -kv[1])[:3]) for t, v in clutch.items()},
        "biggest_run": {t: runs[t] for t in (away, home) if runs[t] and runs[t]["pts"] >= 8},
        "best_6_minute_stretch": {t: stretch[t] for t in (away, home) if stretch[t] and stretch[t]["diff"] >= 8},
        "stat_edges_for_winner": [e[1] for e in edges],
        "team_stats": tot, "stars": stars, "game_seconds": end_t,
    }


def score_at(events, i, away, home):
    """The score after scoring event i, leader first: 'Pelicans 25, Kings 20' (or 'tied 20-20')."""
    a = h = 0
    for t, team, pts, _, _ in events[: i + 1]:
        if team == home:
            h += pts
        else:
            a += pts
    return say_score({away: a, home: h})


def say_score(sc):
    (t1, s1), (t2, s2) = sorted(sc.items(), key=lambda kv: -kv[1])
    return f"tied {s1}-{s2}" if s1 == s2 else f"{NAMES[t1]} {s1}, {NAMES[t2]} {s2}"


# ---------- context the site already has ----------

def pick_for(preds, day, away, home, winner):
    r = preds.get((day, away, home))
    if not r or r.get("home_prob") in ("", None):
        return None
    hp = num(r["home_prob"], 0.5)
    pick = home if hp >= 0.5 else away
    out = {"pick": pick, "prob": round(100 * max(hp, 1 - hp)), "right": pick == winner}
    if r.get("market_spread") not in ("", None):
        ms = num(r["market_spread"])   # home spread: negative means the home team was favored
        fav = home if ms < 0 else away
        out["vegas"] = "pick'em" if abs(ms) < 0.5 else f"{fav} -{abs(ms):.1f}"
        out["upset"] = abs(ms) >= 3 and fav != winner
    return out


def value_moves(lv, day, teams):
    out = []
    for r in lv:
        if r.get("last_date") != day or r.get("Team") not in teams:
            continue
        move = round((num(r.get("last_gmsc")) - num(r.get("norm_gmsc"))) * 0.25, 2)
        out.append({"player": r["Player"], "team": r["Team"], "move_m": move, "line": r.get("last_line", "")})
    out.sort(key=lambda x: -abs(x["move_m"]))
    return [m for m in out if abs(m["move_m"]) >= 0.5][:3]


def film_for(film, day, teams):
    d = date.fromisoformat(day)
    tag = f"{d:%b} {d.day}"
    out = []
    for p in film:
        if p.get("team") in teams and tag in (p.get("game") or ""):
            out.append({k: p.get(k) for k in ("team", "play_type", "result", "players_involved",
                                               "why_it_worked_or_failed", "video_url")})
    return out[:4]


# ---------- writing ----------

def template(f, ctx):
    """A plain story from the facts, used when Gemini is unavailable."""
    w, l = f["winner"], f["loser"]
    W, L = NAMES[w], NAMES[l]
    sw, sl = f["final"][w], f["final"][l]
    m = f["margin"]
    verb = "edge" if m <= 5 else "beat" if m < 15 else "roll past"
    ot = " in overtime" if f["overtimes"] == 1 else f" in {f['overtimes']} overtimes" if f["overtimes"] else ""
    s5 = f["score_with_5_min_left"]
    sent, why = [], []
    run = f["biggest_run"].get(w)
    if f["close_late"]:
        ct = f["crunch_time_points"].get(w, {})
        who = next(iter(ct), "")
        sent.append(f"It was {say_score(s5).replace('tied', 'tied at')} with five minutes left, and {W} closed it out"
                    + (f" behind {who}, who scored {ct[who]} down the stretch." if who else "."))
        key = f"{W} won the last five minutes" + (f", led by {who}." if who else ".")
    else:
        bq = f["best_quarter_for_winner"]
        sent.append(f"{W} took control in the {bq['period']}, winning it {bq['score']}"
                    + (f", including {'an' if run['pts'] in (8, 11, 18) else 'a'} {run['pts']}-0 run"
                       if run and bq["period"] in run["start"] else "") + ".")
        st = f["best_6_minute_stretch"].get(w)
        key = (f"A {st['for']}-{st['against']} {W} stretch ({st['start']} to {st['end']}) made it {st['to']}."
               if st else f"{W} won the {bq['period']} {bq['score']}.")
    if f["wire_to_wire"]:
        sent.append(f"{W} led the whole way, by as many as {f['biggest_lead'][w]['points']}.")
    elif f["biggest_lead"][w]["points"]:
        lc = f["lead_changes"]
        sent.append((f"The lead changed hands {lc} time{'s' if lc != 1 else ''}; " if lc else "")
                    + f"{W} led by as many as {f['biggest_lead'][w]['points']}.")
    if f["stat_edges_for_winner"]:
        sent.append("The difference: " + " and ".join(f["stat_edges_for_winner"][:2]) + ".")
        why += f["stat_edges_for_winner"]
    sw_star, sl_star = (f["stars"][w] or [{}])[0], (f["stars"][l] or [{}])[0]
    if sw_star:
        sent.append(f"{sw_star['name']} led {W} with {sw_star['line']}"
                    + (f"; {sl_star['name']} had {sl_star['line']} for {L}." if sl_star else "."))
        why.append(f"{sw_star['name']}: {sw_star['line']}")
    pk = ctx.get("pick")
    if pk:
        if pk.get("upset"):
            sent.append(f"An upset: Vegas had {pk['vegas']}.")
        elif not pk["right"]:
            sent.append(f"Our model had {NAMES[pk['pick']]} ({pk['prob']}%).")
    if run:
        why.append(f"{run['pts']}-0 run from {run['start']} to {run['end']}")
    return {"headline": f"{W} {verb} {L} {sw}-{sl}{ot}", "story": " ".join(sent),
            "why": why[:3], "key_moment": key}


def gemini_input(entry):
    f = entry["facts"]
    named = lambda d: {NAMES.get(k, k): v for k, v in d.items()}
    return {
        "event": entry["event"], "date": entry["date"],
        "matchup": f"{NAMES[f['away']]} at {NAMES[f['home']]}",
        "final": named(f["final"]), "winner": NAMES[f["winner"]], "overtimes": f["overtimes"],
        "quarters": [{"period": q["period"], **named({k: v for k, v in q.items() if k != "period"})} for q in f["quarters"]],
        **{k: (named(f[k]) if isinstance(f[k], dict) and set(f[k]) <= set(NAMES) else f[k]) for k in (
            "best_quarter_for_winner", "lead_changes", "ties", "wire_to_wire", "biggest_lead",
            "winner_took_lead_for_good", "score_with_5_min_left", "close_late", "crunch_time_points",
            "biggest_run", "best_6_minute_stretch", "stat_edges_for_winner", "team_stats", "stars")},
        "our_pick": entry.get("pick"), "trade_value_moves_m": entry.get("value_moves"),
        "film_room": [{k: p[k] for k in ("team", "play_type", "result", "players_involved", "why_it_worked_or_failed")}
                      for p in entry.get("film", [])],
    }


def write_with_gemini(entries):
    """Fill headline/story/why/key_moment on entries, BATCH games per call. Returns how many Gemini wrote."""
    if not entries or not gemini_call.has_key():
        return 0
    done = 0
    for i in range(0, len(entries), BATCH):
        chunk = entries[i:i + BATCH]
        try:
            out = gemini_call.generate_json(
                "Write the stories for these games:\n" + json.dumps([gemini_input(e) for e in chunk], ensure_ascii=False),
                SCHEMA, system=SYSTEM, models=gemini_call.LITE, thinking="low", max_tokens=700 * len(chunk) + 800)
        except gemini_call.BudgetError as e:
            print(f"::warning::game_story.py: {e}")
            break
        except Exception as e:
            print(f"::warning::game_story.py: Gemini failed ({str(e)[:200]}); keeping template stories")
            continue
        by = {str(g.get("event")): g for g in out.get("games", [])}
        for e in chunk:
            g = by.get(e["event"])
            if not g or not str(g.get("story", "")).strip():
                continue
            why = [str(x).strip() for x in (g.get("why") or []) if str(x).strip()][:3]
            e.update({"headline": str(g["headline"]).strip()[:120], "story": str(g["story"]).strip()[:1200],
                      "why": why or e.get("why", []), "key_moment": str(g.get("key_moment", "")).strip()[:300],
                      "source": "gemini", "film_used": len(e.get("film", [])),
                      "written_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")})
            done += 1
    return done


def main():
    days_arg = [a.split("=", 1)[1] for a in sys.argv[1:] if a.startswith("--date=")]
    today = datetime.now(ET).date()
    days = days_arg or [(today - timedelta(days=n)).isoformat() for n in range(LOOKBACK_DAYS, 0, -1)]
    old = {}
    if OUT.exists():
        try:
            old = {g["event"]: g for g in json.loads(OUT.read_text()).get("games", [])}
        except (json.JSONDecodeError, KeyError):
            old = {}

    index_file = pbp.OUT / "index.csv"
    index = rows(index_file)
    have = {r["event"] for r in index}
    fetched = 0
    for day in days:
        fetched += ensure_day(day, index, have)
    if fetched:
        with open(index_file, "w", newline="") as f:
            w = csv.DictWriter(f, ["date", "event", "teams"], lineterminator="\n")
            w.writeheader()
            w.writerows(sorted(index, key=lambda r: (r["date"], r["event"])))

    sched = {}
    for r in rows(HERE / "schedule_2026_27.csv"):
        sched[(r["date"], frozenset((r["away"], r["home"])))] = (r["away"], r["home"])
    preds = {(r["date"], r["away"], r["home"]): r for r in rows(DATA / "predictions.csv")}
    lv = rows(DATA / "live_values.csv")
    try:
        film = json.loads((DATA / "film_room.json").read_text()).get("plays", [])
    except (FileNotFoundError, json.JSONDecodeError):
        film = []

    new = []
    for r in index:
        if r["date"] not in days or r["event"] in old:
            continue
        g = load_game(r["event"])
        if not g:
            continue
        teams = frozenset(g["teams"])
        away, home = sched.get((r["date"], teams), (None, None))
        if not away:
            pr = [k for k in preds if k[0] == r["date"] and {k[1], k[2]} == teams]
            away, home = (pr[0][1], pr[0][2]) if pr else (None, None)
        if not away or away not in NAMES or home not in NAMES:
            print(f"game_story.py: {r['event']} skipped (home/away unknown for {sorted(teams)})")
            continue
        f = facts(g, away, home)
        if not f:
            continue
        e = {"event": r["event"], "date": r["date"], "away": away, "home": home,
             "away_pts": f["final"][away], "home_pts": f["final"][home], "ot": f["overtimes"],
             "winner": f["winner"], "quarters": f["quarters"], "lead_changes": f["lead_changes"],
             "stars": {t: v[:1] for t, v in f["stars"].items()}, "facts": f,
             "pick": pick_for(preds, r["date"], away, home, f["winner"]),
             "value_moves": value_moves(lv, r["date"], teams), "film": film_for(film, r["date"], teams)}
        e.update(template(f, e))
        e.update({"source": "template", "film_used": 0,
                  "written_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")})
        new.append(e)
    wrote = write_with_gemini(new)

    # attach Film room plays that arrived since; rewrite a few stories that gained film
    regain = []
    old = json.loads(json.dumps(old))   # keep an untouched copy for the change check
    before_old = json.loads(json.dumps(list(old.values())))
    for e in old.values():
        teams = {e["away"], e["home"]}
        e["film"] = film_for(film, e["date"], teams) or e.get("film", [])
        if "facts" in e and (e.get("source") != "gemini" or (e["film"] and e.get("film_used", 0) < len(e["film"]))):
            regain.append(e)   # gained Film room plays, or Gemini was down when it was first written
    regain.sort(key=lambda e: e["date"], reverse=True)
    rewrote = write_with_gemini(regain[:MAX_REWRITES]) if gemini_call.has_key() else 0

    cutoff = (today - timedelta(days=KEEP_DAYS)).isoformat()
    games = [e for e in list(old.values()) + new if e["date"] >= cutoff]
    keep_facts = (today - timedelta(days=FACT_DAYS)).isoformat()
    for e in games:
        if e["date"] < keep_facts:
            e.pop("facts", None)   # only needed for a same-day rewrite with Film room plays; keeps the file small
    games.sort(key=lambda e: (e["date"], e["event"]), reverse=True)
    before = sorted(before_old, key=lambda e: (e["date"], e["event"]), reverse=True)
    if OUT.exists() and json.dumps(games, sort_keys=True) == json.dumps(before, sort_keys=True):
        print(f"game_story.py: nothing new ({fetched} games fetched)")
        return
    OUT.write_text(json.dumps({"updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                               "games": games}, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"game_story.py: {len(new)} new stories ({wrote} by Gemini), {rewrote} rewritten with film, "
          f"{fetched} games fetched, {len(games)} kept; Gemini ~${gemini_call.spent:.4f}")


if __name__ == "__main__":
    main()
