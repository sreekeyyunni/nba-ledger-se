"""
Trade deadline war room feed: python rumors.py ../data   (writes ../data/rumors.json)

Reads trade news headlines from free, public feeds, one polite request each per run:
  - ESPN's NBA news API (JSON)
  - RealGM Wiretap RSS and CBS Sports NBA RSS
(HoopsHype's feed answers bots with 402, so it isn't used.)
Only the headline, link, time and a short snippet are kept; the page links out to the story.

Each trade item is tagged with the teams and players it names (players matched by full name
against data/trade_values.csv, so a player's team is today's team) and a rough "deal sketch":
who goes where, when the item names exactly two teams. warroom.html grades that sketch with the
same CBA salary rules as the Trade lab and shows the cap math.

Gemini (optional, GEMINI_API_KEY): one Flash-Lite call per run that has new trade items, at most
GEMINI_RUMOR_CALLS_PER_DAY a UTC day (default 3), writes a one-line summary, the report's status
and a cleaner deal sketch. Names it returns are kept only if they are real players on real teams.
No key, or the day's cap reached, means the rule-based tags stand. See docs/GEMINI_BUDGET.md.

Items older than KEEP_DAYS days drop off. A feed that fails keeps its old items.
"""
import hashlib
import html
import json
import os
import re
import sys
import unicodedata
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

import requests

DATA = Path(sys.argv[1] if len(sys.argv) > 1 else "../data")
OUT = DATA / "rumors.json"
KEEP_DAYS = 21
MAX_ITEMS = 200
TIMEOUT = 20
GEMINI_PER_DAY = int(os.environ.get("GEMINI_RUMOR_CALLS_PER_DAY", "3") or 3)
GEMINI_BATCH = 30
UA = {"User-Agent": "SecondApronBot/1.0 (+https://sreekeyyunni.github.io/nba-ledger-se/)"}

SOURCES = [
    ("ESPN", "json", "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/news?limit=50"),
    ("RealGM", "rss", "https://basketball.realgm.com/rss/wiretap/0/0.xml"),
    ("CBS Sports", "rss", "https://www.cbssports.com/rss/headlines/nba/"),
]

TEAMS = {
    "ATL": ["Hawks", "Atlanta"], "BOS": ["Celtics", "Boston"], "BRK": ["Nets", "Brooklyn"],
    "CHO": ["Hornets", "Charlotte"], "CHI": ["Bulls", "Chicago"], "CLE": ["Cavaliers", "Cavs", "Cleveland"],
    "DAL": ["Mavericks", "Mavs", "Dallas"], "DEN": ["Nuggets", "Denver"], "DET": ["Pistons", "Detroit"],
    "GSW": ["Warriors", "Golden State"], "HOU": ["Rockets", "Houston"], "IND": ["Pacers", "Indiana"],
    "LAC": ["Clippers", "LA Clippers"], "LAL": ["Lakers", "LA Lakers"], "MEM": ["Grizzlies", "Memphis"],
    "MIA": ["Heat", "Miami"], "MIL": ["Bucks", "Milwaukee"], "MIN": ["Timberwolves", "Wolves", "Minnesota"],
    "NOP": ["Pelicans", "New Orleans"], "NYK": ["Knicks", "New York"], "OKC": ["Thunder", "Oklahoma City"],
    "ORL": ["Magic", "Orlando"], "PHI": ["76ers", "Sixers", "Philadelphia"], "PHO": ["Suns", "Phoenix"],
    "POR": ["Trail Blazers", "Blazers", "Portland"], "SAC": ["Kings", "Sacramento"], "SAS": ["Spurs", "San Antonio"],
    "TOR": ["Raptors", "Toronto"], "UTA": ["Jazz", "Utah"], "WAS": ["Wizards", "Washington"],
}
# "Heat", "Magic", "Jazz", "Thunder", "Kings" and city names are ordinary words too; they count only capitalized.
TEAM_RE = [(code, re.compile(r"(?<![\w'])(?:" + "|".join(re.escape(n) for n in names) + r")(?![\w'])"))
           for code, names in TEAMS.items()]

TRADE = re.compile(r"\b(trade[sd]?|trading|deal|deadline|acquir\w*|rumou?rs?|interest(ed)?|pursu\w*|target\w*|"
                   r"available|shopping|on the block|swap|in talks|discussions?|suitors?|send(s|ing)?|"
                   r"land(s|ed)?|deal(s|t)? for|sweepstakes|move for|market for)\b", re.I)
AGREED = re.compile(r"\b(agreed?|agree to|agrees to|traded|acquired|acquires|finali[sz]\w*|completed?|"
                    r"official(ly)?|sends?|landed|lands)\b", re.I)
TALKS = re.compile(r"\b(talks|talking|discuss\w*|negotiat\w*|engaged|close to|nearing|finalists?|"
                   r"front-?runners?|offers?|offered|exploring|in the mix)\b", re.I)
NOT_TRADE = re.compile(r"\b(fined|suspended|injur\w*|out for|ruled out|questionable|probable|return(s|ing)?|"
                       r"betting|odds|picks? against the spread|fantasy|prediction|coach\w*|TV deal|broadcast\w*|"
                       r"expansion|relocat\w*|stadium|arena|governors|winners and losers|power rankings)\b", re.I)


def norm(s):
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z0-9 ]+", " ", s.replace(".", "").replace("'", ""))
    s = re.sub(r"\b(jr|sr|ii|iii|iv)\b", "", s)
    return re.sub(r"\s+", " ", s).strip()


def clean(s, n=None):
    s = re.sub(r"<[^>]+>", " ", html.unescape(str(s or "")))
    s = re.sub(r"\s+", " ", s).strip()
    if n and len(s) > n:
        s = s[:n].rsplit(" ", 1)[0] + "…"
    return s


def load_players():
    """{normalized full name: (name, team)} from trade_values.csv (today's teams)."""
    import csv
    out = {}
    with open(DATA / "trade_values.csv", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r.get("Player") and r.get("Team"):
                out[norm(r["Player"])] = (r["Player"], r["Team"])
    return out


def fetch(name, kind, url):
    r = requests.get(url, headers=UA, timeout=TIMEOUT)
    r.raise_for_status()
    items = []
    if kind == "json":
        for a in r.json().get("articles", []):
            link = (((a.get("links") or {}).get("web") or {}).get("href")) or ""
            if a.get("headline") and link:
                items.append({"title": a["headline"], "url": link, "published": a.get("published", ""),
                              "snippet": a.get("description", "")})
    else:
        root = ET.fromstring(r.content)
        for it in root.iter("item"):
            title, link = it.findtext("title") or "", (it.findtext("link") or "").strip()
            pub = it.findtext("pubDate") or ""
            try:
                pub = parsedate_to_datetime(pub).astimezone(timezone.utc).isoformat()
            except (TypeError, ValueError):
                pub = ""
            if title and link:
                items.append({"title": title, "url": link, "published": pub, "snippet": it.findtext("description") or ""})
    for x in items:
        x["source"] = name
        x["title"] = clean(x["title"], 200)
        x["snippet"] = clean(x["snippet"], 280)
    return items


def tag(item, players):
    """Teams, players, status and a rough deal sketch from the headline and snippet."""
    text = f"{item['title']}. {item['snippet']}"
    if not TRADE.search(text) or (NOT_TRADE.search(item["title"]) and not re.search(r"\btrade", item["title"], re.I)):
        return None
    flat = " " + norm(text) + " "
    found = []
    for key, (name, team) in players.items():
        if len(key) > 5 and f" {key} " in flat and name not in [p["name"] for p in found]:
            found.append({"name": name, "team": team})
    hits = [(m.start(), code) for code, rx in TEAM_RE for m in [rx.search(text)] if m]
    teams = [code for _, code in sorted(hits)]   # in the order the story names them
    for p in found:
        if p["team"] not in teams:
            teams.append(p["team"])
    if not teams:
        return None
    t = item["title"]
    kind = "agreed" if AGREED.search(t) and not re.search(r"\b(could|would|might|may|should|if)\b", t, re.I) \
        else "talks" if TALKS.search(text) else "rumor"
    deal = None
    if len(teams) == 2 and found:
        moves = [{"player": p["name"], "from": p["team"], "to": teams[1] if p["team"] == teams[0] else teams[0]}
                 for p in found if p["team"] in teams]
        if moves:
            deal = {"teams": teams, "moves": moves, "picks": ""}
    return {**item, "kind": kind, "teams": teams, "players": found, "deal": deal, "summary": "", "by": "rules"}


SCHEMA = {
    "type": "object",
    "properties": {"items": {"type": "array", "items": {"type": "object", "properties": {
        "id": {"type": "string", "description": "Exactly as given."},
        "is_trade_news": {"type": "boolean", "description": "True only if it is about a possible or done NBA trade."},
        "summary": {"type": "string", "description": "One plain sentence, under 25 words, no hype."},
        "kind": {"type": "string", "enum": ["rumor", "talks", "agreed"],
                 "description": "rumor = interest or speculation; talks = teams reported negotiating; agreed = deal agreed or done."},
        "moves": {"type": "array", "items": {"type": "object", "properties": {
            "player": {"type": "string", "description": "Full player name as in the roster list."},
            "from": {"type": "string", "description": "Team code the player leaves."},
            "to": {"type": "string", "description": "Team code the player joins."}},
            "required": ["player", "from", "to"]}},
        "picks": {"type": "string", "description": "Draft picks mentioned, e.g. 'two firsts from LAL', or empty."}},
        "required": ["id", "is_trade_news", "summary", "kind", "moves", "picks"]}}},
    "required": ["items"],
}

SYSTEM = """You read NBA trade-news headlines and tag them for a trade deadline tracker. Use only what each
headline and snippet say. For each item: is it about a possible or completed NBA trade? Write a one-sentence
plain summary. Mark the status: rumor (interest, speculation, a player 'available'), talks (teams reported in
negotiations), agreed (a deal agreed or completed). List the player moves the report describes, using the
team codes given and the players' current teams from the roster hints; if a report only says a team wants a
player, list that player moving from his team to that team. Never invent players, picks or teams. No markdown."""


def gemini_pass(new, players, state):
    """Refine new trade items with one Flash-Lite call, within the daily cap. Returns calls made."""
    sys.path.insert(0, str(Path(__file__).parent))
    import gemini_call
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    used = state.get(today, 0)
    if not new or not gemini_call.has_key() or used >= GEMINI_PER_DAY:
        print(f"Gemini pass skipped (new={len(new)}, key={gemini_call.has_key()}, used today={used}/{GEMINI_PER_DAY})")
        return 0
    batch = new[:GEMINI_BATCH]
    lines = []
    for x in batch:
        hint = "; ".join(f"{p['name']} ({p['team']})" for p in x["players"]) or "none matched"
        lines.append(f"id={x['id']} | {x['title']} | {x['snippet'][:220]} | teams named: {', '.join(x['teams'])} | roster hints: {hint}")
    prompt = ("Team codes: " + ", ".join(f"{c}={v[0]}" for c, v in TEAMS.items()) +
              "\n\nItems:\n" + "\n".join(lines) + "\n\nReturn one entry per item as JSON.")
    state[today] = used + 1   # counted even if it fails: a failed call can still bill
    try:
        out = gemini_call.generate_json(prompt, SCHEMA, system=SYSTEM, models=gemini_call.LITE, max_tokens=3000)
    except Exception as e:
        print(f"Gemini pass failed, keeping rule tags: {e}")
        return 1
    by_name = {v[0]: v[1] for v in players.values()}
    got = {g.get("id"): g for g in out.get("items", [])}
    for x in batch:
        g = got.get(x["id"])
        if not g:
            continue
        if not g.get("is_trade_news"):
            x["drop"] = True
            continue
        x["summary"] = clean(g.get("summary", ""), 200)
        if g.get("kind") in ("rumor", "talks", "agreed"):
            x["kind"] = g["kind"]
        moves = []
        for m in g.get("moves", []):
            p, to = m.get("player", ""), m.get("to", "")
            if p in by_name and to in TEAMS and to != by_name[p]:
                moves.append({"player": p, "from": by_name[p], "to": to})   # always the player's real current team
        if moves:
            teams = sorted({t for m in moves for t in (m["from"], m["to"])}, key=lambda t: x["teams"].index(t) if t in x["teams"] else 99)
            x["deal"] = {"teams": teams, "moves": moves, "picks": clean(g.get("picks", ""), 120)}
            for m in moves:
                if m["player"] not in [p["name"] for p in x["players"]]:
                    x["players"].append({"name": m["player"], "team": m["from"]})
            x["teams"] = list(dict.fromkeys(x["teams"] + teams))
        elif x.get("deal"):
            x["deal"]["picks"] = clean(g.get("picks", ""), 120)
        x["by"] = "gemini"
    return 1


def key_of(x):
    return hashlib.sha1(x["url"].split("?")[0].encode()).hexdigest()[:12]


def main():
    players = load_players()
    try:
        old = json.loads(OUT.read_text(encoding="utf-8"))
    except (FileNotFoundError, ValueError):
        old = {}
    known = {x["id"]: x for x in old.get("items", [])}
    seen_titles = {norm(x["title"]) for x in known.values()}
    status, new = [], []
    for name, kind, url in SOURCES:
        try:
            got = fetch(name, kind, url)
        except Exception as e:
            print(f"{name}: failed ({str(e)[:160]}); keeping its old items")
            status.append({"name": name, "ok": False, "items": 0})
            continue
        kept = 0
        for it in got:
            it["id"] = key_of(it)
            if it["id"] in known or norm(it["title"]) in seen_titles:
                continue
            t = tag(it, players)
            if t:
                new.append(t)
                seen_titles.add(norm(t["title"]))
                kept += 1
        status.append({"name": name, "ok": True, "items": kept})
        print(f"{name}: {len(got)} headlines, {kept} new trade items")
    if not any(s["ok"] for s in status) and old:
        print("Every feed failed; leaving rumors.json as it was.")
        return
    calls = dict(old.get("gemini_calls", {}))
    gemini_pass(new, players, calls)
    new = [x for x in new if not x.pop("drop", False)]
    now = datetime.now(timezone.utc)
    stamp = now.isoformat(timespec="seconds")
    for x in new:
        x["seen_at"] = stamp
        if not x["published"]:
            x["published"] = stamp
    cutoff = (now - timedelta(days=KEEP_DAYS)).isoformat()
    items = [x for x in list(known.values()) + new if (x.get("published") or "") >= cutoff[:10]]
    items.sort(key=lambda x: x.get("published", ""), reverse=True)
    week = (now - timedelta(days=7)).isoformat()
    if not new and [x["id"] for x in items[:MAX_ITEMS]] == [x["id"] for x in old.get("items", [])]:
        print("No new trade items; rumors.json unchanged.")
        return
    calls = {d: n for d, n in calls.items() if d >= (now - timedelta(days=7)).strftime("%Y-%m-%d")}
    out = {"updated_at": stamp, "deadline": "2027-02-11T20:00:00Z", "sources": status,
           "gemini_calls": calls, "items": items[:MAX_ITEMS]}
    OUT.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"rumors.json: {len(out['items'])} items ({len(new)} new, "
          f"{sum(1 for x in out['items'] if x.get('published', '') >= week)} this week)")


if __name__ == "__main__":
    main()
