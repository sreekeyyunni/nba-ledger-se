"""
Weekly media sentiment: python sentiment.py [data dir]

Replaces the Monday hand step. Gemini searches the web for the last 7 days of NBA coverage
(power rankings first, then team and player news), then a second call turns its notes into
a tone for every team and up to 30 players. The numbers are worked out here, not by Gemini,
with the same formulas as the hand-made files:

  team score  = 30 * week_tone + 20 * preseason_tone      (tones are -2..2 in steps of 0.5)
  team gap    = 50 * (week_tone - preseason_tone)
  player score = 50 * tone
  label       Rolling >= 50, Warm >= 15, Mixed > -15, Cooling > -50, else Gloomy
  change      this week's score minus last week's (rank order for teams is by score)

preseason_tone is carried from the previous file, so it stays the preseason view all season.
Records come from data/team_power.csv (the nightly ESPN run), not from Gemini.

Writes data/sentiment_teams.csv, sentiment_players.csv and sentiment_sources.csv with the
same columns as before, for the Monday of the current week (ET). It writes nothing and exits 0
when there's no GEMINI_API_KEY, when this week is already written, or when Gemini's answer
doesn't cover all 30 teams, so the page keeps last week's files.

  --fake FILE   skip Gemini and use a saved {"notes", "sources", "parsed"} JSON (for testing)
  --force       redo this week even if it's already written
"""
import csv
import json
import re
import sys
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

import gemini_call

argv, FAKE = sys.argv[1:], None
if "--fake" in argv:
    i = argv.index("--fake")
    FAKE = argv[i + 1]
    del argv[i:i + 2]
FORCE = "--force" in argv
args = [a for a in argv if not a.startswith("--")]
DATA = Path(args[0] if args else "../data")

TEAMS_F, PLAYERS_F, SOURCES_F = DATA / "sentiment_teams.csv", DATA / "sentiment_players.csv", DATA / "sentiment_sources.csv"
TEAM_COLS = ["week", "Team", "record", "score", "label", "preseason_tone", "week_tone", "gap",
             "mentions", "storyline", "sources", "rank", "change"]
PLAYER_COLS = ["week", "Player", "Team", "score", "label", "mentions", "note", "sources", "change"]
SOURCE_COLS = ["week", "key", "source"]
MAX_PLAYERS = 30
REC_KEY = "REC"   # the record column's source: the site's own nightly ESPN data

NAMES = {"ATL": "Atlanta Hawks", "BOS": "Boston Celtics", "BRK": "Brooklyn Nets", "CHO": "Charlotte Hornets",
         "CHI": "Chicago Bulls", "CLE": "Cleveland Cavaliers", "DAL": "Dallas Mavericks", "DEN": "Denver Nuggets",
         "DET": "Detroit Pistons", "GSW": "Golden State Warriors", "HOU": "Houston Rockets", "IND": "Indiana Pacers",
         "LAC": "LA Clippers", "LAL": "Los Angeles Lakers", "MEM": "Memphis Grizzlies", "MIA": "Miami Heat",
         "MIL": "Milwaukee Bucks", "MIN": "Minnesota Timberwolves", "NOP": "New Orleans Pelicans",
         "NYK": "New York Knicks", "OKC": "Oklahoma City Thunder", "ORL": "Orlando Magic",
         "PHI": "Philadelphia 76ers", "PHO": "Phoenix Suns", "POR": "Portland Trail Blazers",
         "SAC": "Sacramento Kings", "SAS": "San Antonio Spurs", "TOR": "Toronto Raptors", "UTA": "Utah Jazz",
         "WAS": "Washington Wizards"}

SYSTEM = ("You are an NBA media analyst. Report what the coverage says, not your own opinion. "
          "Only use articles published in the date window you are given.")


def read(path):
    try:
        with open(path, newline="", encoding="utf-8") as f:
            return list(csv.DictReader(f))
    except FileNotFoundError:
        return []


def write(path, cols, rows):
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        w.writerows(rows)


def label(score):
    if score >= 50:
        return "Rolling"
    if score >= 15:
        return "Warm"
    if score > -15:
        return "Mixed"
    if score > -50:
        return "Cooling"
    return "Gloomy"


def tone(x):
    """Clamp to -2..2 and round to the nearest 0.5."""
    try:
        return max(-2.0, min(2.0, round(float(x) * 2) / 2))
    except (TypeError, ValueError):
        return 0.0


def this_monday():
    today = datetime.now(ZoneInfo("America/New_York")).date()
    return today - timedelta(days=today.weekday())


def records():
    out = {}
    for r in read(DATA / "team_power.csv"):
        out[r["team"]] = f'{r["wins"]}-{r["losses"]}'
    return out


def known_players():
    """Player -> team from the site's own contract data, so names Gemini gets wrong are dropped."""
    return {r["Player"]: r["Team"] for r in read(DATA / "trade_values.csv") if r.get("Player")}


def source_keys(sources):
    """Short, stable keys from each source's site name (clutchpoints.com -> CLUTCHPOINTS)."""
    keys, used = [], set()
    for s in sources:
        host = (s["title"] if "." in s["title"] and " " not in s["title"] else urlparse(s["uri"]).netloc) or "WEB"
        base = re.sub(r"^www\.", "", host.lower()).split(".")[0].upper()[:12] or "WEB"
        key, n = base, 2
        while key in used:
            key, n = f"{base}{n}", n + 1
        used.add(key)
        keys.append(key)
    return keys


SCHEMA = {
    "type": "object",
    "properties": {
        "sources": {"type": "array", "items": {"type": "object", "properties": {
            "id": {"type": "integer"}, "publisher": {"type": "string"}, "headline": {"type": "string"},
            "date": {"type": "string"}}, "required": ["id", "publisher", "headline"]}},
        "teams": {"type": "array", "items": {"type": "object", "properties": {
            "team": {"type": "string", "enum": sorted(NAMES)},
            "week_tone": {"type": "number"},
            "storyline": {"type": "string"},
            "source_ids": {"type": "array", "items": {"type": "integer"}}},
            "required": ["team", "week_tone", "storyline", "source_ids"]}},
        "players": {"type": "array", "items": {"type": "object", "properties": {
            "player": {"type": "string"}, "team": {"type": "string", "enum": sorted(NAMES)},
            "tone": {"type": "number"}, "note": {"type": "string"},
            "source_ids": {"type": "array", "items": {"type": "integer"}}},
            "required": ["player", "team", "tone", "note", "source_ids"]}},
    },
    "required": ["sources", "teams", "players"],
}


def ask_gemini(week):
    start = week - timedelta(days=7)
    teams = "; ".join(f"{k} = {v}" for k, v in NAMES.items())
    notes, sources = gemini_call.search_text(
        f"Today is {week:%A, %B %-d, %Y}. Search the web for NBA coverage published from {start:%B %-d} "
        f"to {week:%B %-d, %Y}: this week's NBA power rankings from at least two outlets first, then news on "
        f"teams and players. For every one of the 30 teams, write one line on how the media talked about them "
        f"this week (hot, cold, mixed, and why), naming the outlets. Then list up to {MAX_PLAYERS} players the "
        f"coverage was clearly up or down on, one line each with the reason. Teams: {teams}.",
        system=SYSTEM)
    numbered = "\n".join(f"[{i}] {s['title']} {s['uri']}" for i, s in enumerate(sources))
    parsed = gemini_call.generate_json(
        "Turn these notes into JSON.\n"
        "- teams: all 30 teams, using the team codes given. week_tone from -2 (very negative coverage) to 2 "
        "(very positive), in steps of 0.5; 0 is neutral or no real coverage. storyline: one short factual "
        "line, 140 characters or less, from the notes. source_ids: the numbers of the sources below that "
        "back it.\n"
        f"- players: up to {MAX_PLAYERS}, only ones the notes clearly discuss, same tone scale, note of 100 "
        "characters or less, full player name.\n"
        "- sources: for each source number you used, the publisher, the article headline and the date if known.\n"
        f"Team codes: {teams}\n\nSources:\n{numbered}\n\nNotes:\n{notes}",
        SCHEMA, system=SYSTEM)
    return notes, sources, parsed


def build(week, sources, parsed):
    """Return (team_rows, player_rows, source_rows), or None if the answer is incomplete."""
    wk = week.isoformat()
    prev_teams = {r["Team"]: r for r in read(TEAMS_F)}
    prev_players = {r["Player"]: r for r in read(PLAYERS_F)}
    rec = records()

    teams = {}
    for t in parsed.get("teams", []):
        if t.get("team") in NAMES and t["team"] not in teams:
            teams[t["team"]] = t
    missing = sorted(set(NAMES) - set(teams))
    if missing:
        print(f"Gemini left out {len(missing)} teams ({', '.join(missing)}); keeping last week's files")
        return None

    keys = source_keys(sources)
    meta = {s.get("id"): s for s in parsed.get("sources", [])}
    used = set()

    def cite(ids):
        out = []
        for i in ids or []:
            if isinstance(i, int) and 0 <= i < len(keys) and keys[i] not in out:
                out.append(keys[i])
                used.add(i)
        return out

    team_rows = []
    for code, t in teams.items():
        wt = tone(t.get("week_tone"))
        pre = tone(prev_teams[code]["preseason_tone"]) if code in prev_teams else wt
        score = round(30 * wt + 20 * pre)
        cited = cite(t.get("source_ids"))
        old = prev_teams.get(code)
        team_rows.append({
            "week": wk, "Team": code, "record": rec.get(code, ""), "score": score, "label": label(score),
            "preseason_tone": f"{pre:.1f}", "week_tone": f"{wt:.1f}", "gap": round(50 * (wt - pre)),
            "mentions": len(cited), "storyline": (t.get("storyline") or "").strip()[:160],
            "sources": " ".join(cited + [REC_KEY]),
            "change": score - int(float(old["score"])) if old and old.get("score") else 0})
    team_rows.sort(key=lambda r: (-r["score"], r["Team"]))
    for i, r in enumerate(team_rows, 1):
        r["rank"] = i

    roster = known_players()
    player_rows, seen = [], set()
    for p in parsed.get("players", []):
        name = (p.get("player") or "").strip()
        if name not in roster or name in seen:
            continue   # not a player in the site's data, or a repeat
        seen.add(name)
        score = round(50 * tone(p.get("tone")))
        cited = cite(p.get("source_ids"))
        old = prev_players.get(name)
        player_rows.append({
            "week": wk, "Player": name, "Team": roster[name], "score": score, "label": label(score),
            "mentions": len(cited), "note": (p.get("note") or "").strip()[:120], "sources": " ".join(cited),
            "change": score - int(float(old["score"])) if old and old.get("score") else 0})
        if len(player_rows) >= MAX_PLAYERS:
            break
    player_rows.sort(key=lambda r: (-r["score"], r["Player"]))

    source_rows = []
    for i in sorted(used):
        m = meta.get(i, {})
        bits = [m.get("publisher") or sources[i]["title"], m.get("headline", "")]
        text = ", ".join(b.strip() for b in bits if b and b.strip())
        if m.get("date"):
            text += f" ({m['date']})"
        source_rows.append({"week": wk, "key": keys[i], "source": f"{text} {sources[i]['uri']}".strip()})
    source_rows.append({"week": wk, "key": REC_KEY,
                        "source": "Records from the site's nightly ESPN scores (data/team_power.csv)"})
    return team_rows, player_rows, source_rows


def main():
    week = this_monday()
    current = read(TEAMS_F)
    if current and current[0].get("week") == week.isoformat() and not FORCE:
        print(f"Sentiment for the week of {week} is already written")
        return
    if FAKE:
        saved = json.load(open(FAKE, encoding="utf-8"))
        sources, parsed = saved["sources"], saved["parsed"]
    else:
        if not gemini_call.has_key():
            print("No GEMINI_API_KEY; keeping last week's sentiment")
            return
        try:
            _, sources, parsed = ask_gemini(week)
        except Exception as e:   # outage, quota, retired model: keep last week's files
            print(f"Gemini failed ({e}); keeping last week's sentiment")
            return
    out = build(week, sources, parsed)
    if not out:
        return
    teams, players, srcs = out
    write(TEAMS_F, TEAM_COLS, teams)
    write(PLAYERS_F, PLAYER_COLS, players)
    write(SOURCES_F, SOURCE_COLS, srcs)
    print(f"Sentiment for the week of {week}: 30 teams, {len(players)} players, {len(srcs)} sources")


if __name__ == "__main__":
    main()
