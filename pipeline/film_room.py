"""
Film room: python film_room.py [data dir]

Reads the NBA's official YouTube feed (one RSS request, same feed as video_scout.py), keeps only
highlight clips that name at least one team, and has Gemini watch each one straight from its
YouTube URL and tag the key plays it actually sees: play type, result, players, and why it
worked or failed.

Writes data/film_room.json: {"updated_at", "plays": [{team, game, play_type, result,
       players_involved, why_it_worked_or_failed, video_url, video_title, published, tagged_at}]},
newest first, plays from the last 21 days, at most 400. Shown per team on recap.html.

Free-tier guardrails: clips already in the file are never sent again, at most 10 clips a run,
and a quota error (429) stops the run instead of spending the fallback model too.
Needs GEMINI_API_KEY. Without it (or if the feed or Gemini fails) it exits 0 and leaves the file
(a first run with no plays writes an empty one, so the page and the health check have a file).
Runs Sundays from .github/workflows/film-room.yml.
"""
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import gemini_call
from video_scout import HIGHLIGHT, feed, teams_in, video_part

DATA = Path(sys.argv[1] if len(sys.argv) > 1 else "../data")
OUT = DATA / "film_room.json"
MAX_VIDEOS, KEEP_DAYS, KEEP_PLAYS = 10, 21, 400
MODELS = ["gemini-3.8-flash", "gemini-3.6-flash"]
PLAY_TYPES = ["P&R", "transition", "iso", "spot-up", "post", "putback"]

SCHEMA = {
    "type": "object",
    "properties": {
        "game": {"type": "string", "description": "The matchup and date as shown, e.g. 'Lakers at Celtics, Dec 12'."},
        "plays": {
            "type": "array",
            "description": "3 to 8 key plays actually shown in the clip.",
            "items": {
                "type": "object",
                "properties": {
                    "team": {"type": "string", "description": "3-letter code of the team that ran the play: one of {teams}."},
                    "play_type": {"type": "string", "enum": PLAY_TYPES},
                    "result": {"type": "string", "description": "Short outcome, e.g. 'made 3', 'dunk', 'turnover', 'missed layup', 'and-one'."},
                    "players_involved": {"type": "array", "items": {"type": "string"},
                                         "description": "Full names of the players in the action, scorer first."},
                    "why_it_worked_or_failed": {"type": "string", "description": "One sentence, under 25 words, on what made it work or fail."},
                },
                "required": ["team", "play_type", "result", "players_involved", "why_it_worked_or_failed"],
            },
        },
    },
    "required": ["game", "plays"],
}

PROMPT = """You are an NBA film-room analyst. Watch this official highlight clip ({title}) and tag
3 to 8 key plays. For each: which team ran it ({teams}), the play type (P&R = pick-and-roll,
transition, iso, spot-up, post, putback), the result, the players involved, and in one sentence why it
worked or failed (screen angle, help defense, mismatch, pace...). Report only what is shown in the
video. Do not guess names you can't see or hear. Return JSON."""


def schema_for(teams):
    s = json.loads(json.dumps(SCHEMA))
    item = s["properties"]["plays"]["items"]["properties"]["team"]
    item["description"] = item["description"].format(teams=", ".join(teams))
    item["enum"] = list(teams)
    return s


def clean(raw, v, now):
    out = []
    for p in raw.get("plays", []) or []:
        team = str(p.get("team", "")).strip().upper()
        ptype = str(p.get("play_type", "")).strip()
        why = str(p.get("why_it_worked_or_failed", "")).strip()
        if team not in v["teams"] or ptype not in PLAY_TYPES or not why:
            continue
        out.append({"team": team, "game": str(raw.get("game") or v["title"]).strip(), "play_type": ptype,
                    "result": str(p.get("result", "")).strip(),
                    "players_involved": [str(x).strip() for x in p.get("players_involved", []) if str(x).strip()][:4],
                    "why_it_worked_or_failed": why,
                    "video_url": v["url"], "video_title": v["title"], "published": v["published"], "tagged_at": now})
    return out[:8]


def main():
    if not gemini_call.has_key():
        print("No GEMINI_API_KEY; skipping the film room (site keeps the last file).")
        return
    try:
        old = json.loads(OUT.read_text(encoding="utf-8")).get("plays", [])
    except (FileNotFoundError, ValueError):
        old = []
    seen = {p.get("video_url") for p in old}
    try:
        vids = feed()
    except Exception as e:
        print(f"Film room skipped: YouTube feed failed ({e})")
        return

    picks = []
    for v in vids:
        if v["url"] in seen or not HIGHLIGHT.search(v["title"]):
            continue
        ts = teams_in(v["title"])
        if ts:
            picks.append({**v, "teams": ts})
    picks.sort(key=lambda v: v["published"], reverse=True)
    picks = picks[:MAX_VIDEOS]
    print(f"{len(vids)} videos in the feed, tagging {len(picks)} new highlight clip(s)")

    from google.genai import types
    new = []
    for v in picks:
        try:
            raw = gemini_call.generate_json(
                types.Content(role="user", parts=[video_part(v["url"]),
                                                  types.Part(text=PROMPT.format(title=v["title"], teams=", ".join(v["teams"])))]),
                schema_for(v["teams"]), models=MODELS)
        except Exception as e:
            print(f"Skipped {v['url']}: {str(e)[:200]}")
            if "429" in str(e) or "RESOURCE_EXHAUSTED" in str(e):
                print("Gemini quota hit; stopping this run.")
                break
            continue
        plays = clean(raw, v, datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))
        print(f"{v['title']}: {len(plays)} play(s)")
        new += plays
    if not new:
        print("No new film room plays.")
        if not OUT.exists():   # first run: start the file so the page and health check have one
            OUT.write_text(json.dumps({"updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                                       "plays": []}, indent=2) + "\n", encoding="utf-8")
        return
    cutoff = (datetime.now(timezone.utc) - timedelta(days=KEEP_DAYS)).strftime("%Y-%m-%d")
    plays = [p for p in new + old if (p.get("published") or "")[:10] >= cutoff]
    plays.sort(key=lambda p: p.get("published", ""), reverse=True)
    OUT.write_text(json.dumps({"updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                               "plays": plays[:KEEP_PLAYS]}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {OUT}: {len(new)} new play(s), {min(len(plays), KEEP_PLAYS)} kept")


if __name__ == "__main__":
    main()
