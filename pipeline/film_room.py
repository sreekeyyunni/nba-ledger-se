"""
Film room: python film_room.py [data dir] [--scan-only]

Reads the NBA's official YouTube feed (one RSS request, same feed as video_scout.py), keeps
highlight clips that name at least one team, and has Gemini watch each one straight from its
YouTube URL and tag the key plays it actually sees: play type, result, players, and why it
worked or failed.

The feed only lists the channel's latest 15 videos, so the workflow scans it every two hours
overnight (--scan-only: no Gemini, just the feed) and keeps the clips it finds in a queue,
pipeline/data/film_queue.json (kept in the Actions cache, not committed). Once a day the full
run tags up to MAX_VIDEOS clips from the queue, picking clips for teams with no tagged clip in the
last 7 days first, then teams with one, so every team gets 1 or 2 clips a week. Clips whose teams
all have 2 already are left alone to save quota.

Writes data/film_room.json: {"updated_at", "plays": [{team, game, play_type, result,
       players_involved, why_it_worked_or_failed, video_url, video_title, published, tagged_at,
       and, when Gemini gives them, action, ts, coverage, screener, shooter, outcome, def_team, confidence}]}
       (the last group is Style lab's film_tags format: site/js/filmtags.js),
newest first, plays from the last KEEP_DAYS days, at most KEEP_PLAYS. Shown per team on recap.html.

Cost guardrails (paid tier, see docs/GEMINI_BUDGET.md): a clip is sent at most once, at most
MAX_VIDEOS clips a day, only the first FILM_MAX_SECONDS of each, on Flash-Lite (Flash only if Lite
fails), about 1.5 cents a clip. A quota (429) or budget error stops the run; the clip stays queued.
Needs GEMINI_API_KEY to tag. Without it (or if the feed or Gemini fails) it exits 0 and leaves the
file (a first run with no plays writes an empty one, so the page and the health check have a file).
Runs from .github/workflows/film-room.yml.
"""
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import gemini_call
from voice import VOICE
from video_scout import HIGHLIGHT, feed, teams_in, video_part

ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
SCAN_ONLY = "--scan-only" in sys.argv
DATA = Path(ARGS[0] if ARGS else "../data")
OUT = DATA / "film_room.json"
QUEUE = Path(__file__).resolve().parent / "data" / "film_queue.json"
MAX_VIDEOS, KEEP_DAYS, KEEP_PLAYS = 6, 14, 600
WEEK_DAYS, TARGET = 7, 2      # each team wants TARGET tagged clips in the last WEEK_DAYS days
# Paid tier: first 5 minutes at 1 fps (~31k tokens) on Flash-Lite, about 1.5 cents a clip, ~$2.50 a month.
FILM_MAX_SECONDS = 300
MODELS = gemini_call.LITE + gemini_call.FLASH[:1]
gemini_call.MAX_CALLS = max(gemini_call.MAX_CALLS, MAX_VIDEOS + 4)
PLAY_TYPES = ["P&R", "transition", "iso", "spot-up", "post", "putback"]
# Finer tags for Style lab, in the data/film_tags.json format agreed with Codex (site/js/filmtags.js reads them).
ACTIONS = ["pnr_ball", "pnr_roll", "iso", "post_up", "spot_up", "handoff", "off_screen", "cut", "transition", "putback"]
COVERAGES = ["drop", "switch", "hedge", "blitz", "zone", "none", "unclear"]
OUTCOMES = ["make", "miss", "foul", "turnover"]

SCHEMA = {
    "type": "object",
    "properties": {
        "game": {"type": "string", "description": "The matchup and date as shown, e.g. 'Lakers at Celtics, Dec 12'."},
        "plays": {
            "type": "array",
            "description": "3 to 8 key plays actually shown in the clip, at least 2 for each team when the clip shows them.",
            "items": {
                "type": "object",
                "properties": {
                    "team": {"type": "string", "description": "3-letter code of the team that ran the play: one of {teams}."},
                    "play_type": {"type": "string", "enum": PLAY_TYPES},
                    "result": {"type": "string", "description": "Short outcome, e.g. 'made 3', 'dunk', 'turnover', 'missed layup', 'and-one'."},
                    "players_involved": {"type": "array", "items": {"type": "string"},
                                         "description": "Full names of the players in the action, scorer first."},
                    "why_it_worked_or_failed": {"type": "string", "description": "One sentence, under 25 words, on what made it work or fail."},
                    "action": {"type": "string", "enum": ACTIONS,
                               "description": "Finer play type: pnr_ball (pick-and-roll ball handler scores or shoots), pnr_roll (the screener rolls or pops and scores), iso, post_up, spot_up, handoff, off_screen, cut, transition, putback."},
                    "ts": {"type": "number", "description": "Seconds from the start of this clip where the play begins (when the ball crosses half court or the action starts)."},
                    "coverage": {"type": "string", "enum": COVERAGES,
                                 "description": "Defense's pick-and-roll coverage or scheme on the play; none if no screen; unclear if you can't tell."},
                    "screener": {"type": "string", "description": "Full name of the screener, or empty if none."},
                    "shooter": {"type": "string", "description": "Full name of the player who shot or turned it over, or empty."},
                    "outcome": {"type": "string", "enum": OUTCOMES},
                    "confidence": {"type": "number", "description": "0 to 1: how sure you are of the play type, players and time."},
                },
                "required": ["team", "play_type", "result", "players_involved", "why_it_worked_or_failed",
                             "action", "ts", "coverage", "outcome", "confidence"],
            },
        },
    },
    "required": ["game", "plays"],
}

PROMPT = """You are an NBA film-room analyst. Watch this official highlight clip ({title}) and tag
3 to 8 key plays, at least 2 for each team ({teams}) when the clip shows them. For each: which team ran it ({teams}), the play type (P&R = pick-and-roll,
transition, iso, spot-up, post, putback), the result, the players involved, and in one sentence why it
worked or failed (screen angle, help defense, mismatch, pace...), said the way a film-room analyst
would on a broadcast breakdown: name who got beat and how, e.g. "the big sags on the screen, so the guard walks
into an elbow pull-up." Also give the finer action, the second in the clip where the play starts, the defense's
coverage (drop, switch, hedge, blitz, zone, none, or unclear), the screener and shooter if any, the outcome, and your
confidence from 0 to 1; use a lower confidence rather than guessing. Report only what is shown in the video. Do not guess names you can't see or hear.
Return JSON.

""" + VOICE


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
                    "video_url": v["url"], "video_title": v["title"], "published": v["published"], "tagged_at": now,
                    **extra(p, v, team)})
    return out[:8]


def extra(p, v, team):
    """The Style lab fields (film_tags format), added after the original keys; left out when Gemini didn't give them."""
    o = {}
    if p.get("action") in ACTIONS:
        o["action"] = p["action"]
    try:
        ts = float(p.get("ts"))
        if 0 <= ts <= FILM_MAX_SECONDS + 5:
            o["ts"] = round(ts, 1)
    except (TypeError, ValueError):
        pass
    cov = p.get("coverage")
    if cov in COVERAGES and cov != "unclear":
        o["coverage"] = cov
    for k in ("screener", "shooter"):
        name = str(p.get(k) or "").strip()
        if name:
            o[k] = name
    if p.get("outcome") in OUTCOMES:
        o["outcome"] = p["outcome"]
    others = [t for t in v.get("teams", []) if t != team]
    if len(others) == 1:
        o["def_team"] = others[0]
    try:
        o["confidence"] = round(min(1.0, max(0.0, float(p.get("confidence")))), 2)
    except (TypeError, ValueError):
        pass
    return o


def now_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def ago(days):
    return (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")


def load_queue():
    try:
        q = json.loads(QUEUE.read_text(encoding="utf-8"))
        return q.get("clips", []), dict(q.get("done", {}))
    except (FileNotFoundError, ValueError, TypeError):
        return [], {}


def save_queue(clips, done):
    """done: clip URL -> day it was sent to Gemini (kept two weeks so the feed can't re-queue it)."""
    cutoff = ago(14)
    done = {u: d for u, d in done.items() if u and d >= cutoff}
    QUEUE.parent.mkdir(parents=True, exist_ok=True)
    QUEUE.write_text(json.dumps({"updated_at": now_iso(), "clips": clips, "done": done}, indent=1) + "\n",
                     encoding="utf-8")


def scan(clips, done):
    """Add new highlight clips from the feed to the queue; drop clips older than a week."""
    try:
        vids = feed()
    except Exception as e:
        print(f"YouTube feed failed ({e}); using the queue as is")
        vids = []
    have = {c["url"] for c in clips}
    added = 0
    for v in vids:
        if v["url"] in have or v["url"] in done or not HIGHLIGHT.search(v["title"]):
            continue
        ts = teams_in(v["title"])
        if ts:
            clips.append({**v, "teams": ts})
            added += 1
    cutoff = ago(WEEK_DAYS)
    clips = [c for c in clips if (c.get("published") or "")[:10] >= cutoff]
    print(f"{len(vids)} videos in the feed, {added} new highlight clip(s) queued, {len(clips)} waiting")
    return clips


def coverage(plays):
    """Team -> number of distinct clips tagged for it in the last week."""
    cutoff, n = ago(WEEK_DAYS), {}
    for t, url in {(p["team"], p.get("video_url")) for p in plays if (p.get("published") or "")[:10] >= cutoff}:
        n[t] = n.get(t, 0) + 1
    return n


def choose(clips, cov, k):
    """Greedy: each pick is the clip that helps the most under-covered teams, newest first on ties."""
    cov, left, out = dict(cov), list(clips), []
    while left and len(out) < k:
        def gain(c):
            return (sum(1 for t in c["teams"] if cov.get(t, 0) == 0),
                    sum(1 for t in c["teams"] if cov.get(t, 0) < TARGET), c.get("published", ""))
        best = max(left, key=gain)
        if gain(best)[1] == 0:
            break           # every team in the remaining clips already has TARGET clips this week
        out.append(best)
        left.remove(best)
        for t in best["teams"]:
            cov[t] = cov.get(t, 0) + 1
    return out


def main():
    try:
        old = json.loads(OUT.read_text(encoding="utf-8")).get("plays", [])
    except (FileNotFoundError, ValueError):
        old = []
    clips, done = load_queue()
    for p in old:
        done.setdefault(p.get("video_url"), (p.get("tagged_at") or now_iso())[:10])
    clips = scan([c for c in clips if c["url"] not in done], done)
    if SCAN_ONLY or not gemini_call.has_key():
        if not SCAN_ONLY:
            print("No GEMINI_API_KEY; queued clips only (site keeps the last file).")
        save_queue(clips, done)
        return

    cov = coverage(old)
    picks = choose(clips, cov, MAX_VIDEOS)
    print(f"Teams with a clip this week: {len(cov)}/30; tagging {len(picks)} clip(s): "
          + "; ".join("/".join(v["teams"]) for v in picks))

    from google.genai import types
    new = []
    for v in picks:
        try:
            raw = gemini_call.generate_json(
                types.Content(role="user", parts=[video_part(v["url"], fps=None, max_seconds=FILM_MAX_SECONDS),
                                                  types.Part(text=PROMPT.format(title=v["title"], teams=", ".join(v["teams"])))]),
                schema_for(v["teams"]), models=MODELS, max_tokens=4096)
        except Exception as e:
            print(f"Skipped {v['url']}: {str(e)[:200]}")
            if isinstance(e, gemini_call.BudgetError) or "429" in str(e) or "RESOURCE_EXHAUSTED" in str(e):
                print("Gemini quota or budget hit; stopping this run (the clip stays queued).")
                break
            done[v["url"]] = now_iso()[:10]    # unwatchable clip: don't spend quota on it again
            continue
        done[v["url"]] = now_iso()[:10]
        plays = clean(raw, v, now_iso())
        print(f"{v['title']}: {len(plays)} play(s)")
        new += plays
    save_queue([c for c in clips if c["url"] not in done], done)
    if not new:
        print("No new film room plays.")
        if not OUT.exists():   # first run: start the file so the page and health check have one
            OUT.write_text(json.dumps({"updated_at": now_iso(), "plays": []}, indent=2) + "\n", encoding="utf-8")
        return
    cutoff = ago(KEEP_DAYS)
    plays = [p for p in new + old if (p.get("published") or "")[:10] >= cutoff]
    plays.sort(key=lambda p: p.get("published", ""), reverse=True)
    OUT.write_text(json.dumps({"updated_at": now_iso(), "plays": plays[:KEEP_PLAYS]}, indent=2, ensure_ascii=False) + "\n",
                   encoding="utf-8")
    after = coverage(plays)
    print(f"Wrote {OUT}: {len(new)} new play(s), {min(len(plays), KEEP_PLAYS)} kept; "
          f"teams with a clip this week: {len(after)}/30")


if __name__ == "__main__":
    main()
