"""
Postgame Film & Presser Intel: python video_scout.py [data dir]

Reads the NBA's public YouTube feed (one RSS request), picks at most MAX_VIDEOS (default 1) new videos about teams
on the recent betting slate (data/odds.csv), preferring postgame press conferences and
interviews over highlights, and has Gemini watch each one straight from its YouTube URL.

Writes data/video_intel.json: {"updated_at", "items": [{title, url, teams, published,
       injury_notes, rotation_shifts, sentiment_signal, analyzed_at}]}, newest first, last 12 kept.
Videos already in the file are never sent again, so each run spends at most MAX_VIDEOS Gemini calls.

Needs GEMINI_API_KEY. Without it (or if the feed or Gemini fails) it exits 0 and leaves the file.
Gemini can only watch public YouTube videos. Cost: see docs/GEMINI_BUDGET.md.
"""
import csv
import json
import os
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from pathlib import Path

import gemini_call

DATA = Path(sys.argv[1] if len(sys.argv) > 1 else "../data")
OUT = DATA / "video_intel.json"
FEED = "https://www.youtube.com/feeds/videos.xml?channel_id=UCWJ2lWNubArHWmf3FIHbfcQ"
# Paid tier: one clip per run (two runs a day) on Flash-Lite, first 8 minutes at 0.5 fps,
# about 25k tokens or under a cent a clip. GEMINI_SCOUT_VIDEOS overrides the count.
MAX_VIDEOS = int(os.environ.get("GEMINI_SCOUT_VIDEOS", "1") or 1)
KEEP, SLATE_DAYS = 12, 1
SCOUT_FPS, SCOUT_MAX_SECONDS = 0.5, 480
NS = {"a": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015",
      "media": "http://search.yahoo.com/mrss/"}
NAMES = {"ATL": ["Hawks", "Atlanta"], "BOS": ["Celtics", "Boston"], "BRK": ["Nets", "Brooklyn"],
         "CHO": ["Hornets", "Charlotte"], "CHI": ["Bulls", "Chicago"], "CLE": ["Cavaliers", "Cavs", "Cleveland"],
         "DAL": ["Mavericks", "Mavs", "Dallas"], "DEN": ["Nuggets", "Denver"], "DET": ["Pistons", "Detroit"],
         "GSW": ["Warriors", "Golden State"], "HOU": ["Rockets", "Houston"], "IND": ["Pacers", "Indiana"],
         "LAC": ["Clippers", "LA Clippers"], "LAL": ["Lakers"], "MEM": ["Grizzlies", "Memphis"],
         "MIA": ["Heat", "Miami"], "MIL": ["Bucks", "Milwaukee"], "MIN": ["Timberwolves", "Wolves", "Minnesota"],
         "NOP": ["Pelicans", "New Orleans"], "NYK": ["Knicks", "New York"], "OKC": ["Thunder", "Oklahoma City"],
         "ORL": ["Magic", "Orlando"], "PHI": ["76ers", "Sixers", "Philadelphia"], "PHO": ["Suns", "Phoenix"],
         "POR": ["Trail Blazers", "Blazers", "Portland"], "SAC": ["Kings", "Sacramento"], "SAS": ["Spurs", "San Antonio"],
         "TOR": ["Raptors", "Toronto"], "UTA": ["Jazz", "Utah"], "WAS": ["Wizards", "Washington"]}
PRESSER = re.compile(r"post.?game|press|presser|interview|media availability|speaks|talks|reacts|mic'?d", re.I)
HIGHLIGHT = re.compile(r"highlight|recap", re.I)


def slate_teams():
    """Teams with a line in data/odds.csv over the last few days (yesterday's games included)."""
    try:
        with open(DATA / "odds.csv", newline="", encoding="utf-8") as f:
            rows = list(csv.DictReader(f))
    except FileNotFoundError:
        return set()
    if not rows:
        return set()
    last = max(r["date"] for r in rows)
    since = (datetime.strptime(last, "%Y-%m-%d") - timedelta(days=SLATE_DAYS)).strftime("%Y-%m-%d")
    return {t for r in rows if r["date"] >= since for t in (r["away"], r["home"])}


def teams_in(title):
    out = []
    for code, names in NAMES.items():
        if any(re.search(r"\b" + re.escape(n) + r"\b", title, re.I) for n in names):
            out.append(code)
    return out


def feed():
    req = urllib.request.Request(FEED, headers={"User-Agent": "nba-asset-tracker/1.0 (GitHub Actions)"})
    with urllib.request.urlopen(req, timeout=30) as r:
        root = ET.fromstring(r.read())
    vids = []
    for e in root.findall("a:entry", NS):
        vid = e.findtext("yt:videoId", default="", namespaces=NS)
        title = e.findtext("a:title", default="", namespaces=NS)
        if vid and title:
            vids.append({"url": f"https://www.youtube.com/watch?v={vid}", "title": title,
                         "published": e.findtext("a:published", default="", namespaces=NS)})
    return vids


SCHEMA = {
    "type": "object",
    "properties": {
        "title": {"type": "string", "description": "Short title for the clip, e.g. 'Knicks postgame: Brunson on the comeback'."},
        "injury_notes": {"type": "array", "items": {"type": "string"},
                         "description": "Injury or availability news said or shown in the video, with player names. Empty if none."},
        "rotation_shifts": {"type": "array", "items": {"type": "string"},
                            "description": "Lineup, minutes or role changes mentioned or visible. Empty if none."},
        "sentiment_signal": {"type": "string", "enum": ["positive", "neutral", "negative"],
                             "description": "Overall mood of the team/coach/players in this clip."},
        "sentiment_note": {"type": "string", "description": "One sentence on why, quoting or paraphrasing the video."},
    },
    "required": ["title", "injury_notes", "rotation_shifts", "sentiment_signal", "sentiment_note"],
}

PROMPT = """You are an NBA front-office video scout. Watch this clip ({title}) and report only what is
actually said or shown: injuries and availability, rotation or role changes, and the mood of the
team. Do not guess. Keep each note under 25 words. Return JSON."""


def video_part(url, fps=SCOUT_FPS, max_seconds=SCOUT_MAX_SECONDS):
    return gemini_call.video_part(url, fps=fps, max_seconds=max_seconds)


def main():
    if not gemini_call.has_key():
        print("No GEMINI_API_KEY; skipping the video scout (site keeps the last file).")
        return
    try:
        old = json.loads(OUT.read_text(encoding="utf-8")).get("items", [])
    except (FileNotFoundError, ValueError):
        old = []
    seen = {x.get("url") for x in old}
    slate = slate_teams()
    try:
        vids = feed()
    except Exception as e:
        print(f"Video scout skipped: YouTube feed failed ({e})")
        return

    picks = []
    for v in vids:
        if v["url"] in seen:
            continue
        ts = teams_in(v["title"])
        if not ts or (slate and not set(ts) & slate):
            continue
        rank = 0 if PRESSER.search(v["title"]) else 1 if HIGHLIGHT.search(v["title"]) else 2
        picks.append((rank, v["published"], {**v, "teams": ts}))
    picks.sort(key=lambda x: x[1], reverse=True)   # newest first...
    picks.sort(key=lambda x: x[0])                  # ...with pressers ahead of highlights
    picks = [p[2] for p in picks[:MAX_VIDEOS]]
    print(f"{len(vids)} videos in the feed, slate teams {sorted(slate)}, analyzing {len(picks)}")

    from google.genai import types
    new = []
    for v in picks:
        try:
            out = gemini_call.generate_json(
                types.Content(role="user", parts=[video_part(v["url"]), types.Part(text=PROMPT.format(title=v["title"]))]),
                SCHEMA, models=gemini_call.LITE, max_tokens=2048)
        except gemini_call.BudgetError as e:
            print(f"Stopping: {e}")
            break
        except Exception as e:
            print(f"Skipped {v['url']}: {e}")
            continue
        sig = out.get("sentiment_signal") if out.get("sentiment_signal") in ("positive", "neutral", "negative") else "neutral"
        new.append({"title": str(out.get("title") or v["title"]).strip(), "url": v["url"], "teams": v["teams"],
                    "video_title": v["title"], "published": v["published"],
                    "injury_notes": [str(x) for x in out.get("injury_notes", []) if str(x).strip()][:5],
                    "rotation_shifts": [str(x) for x in out.get("rotation_shifts", []) if str(x).strip()][:5],
                    "sentiment_signal": sig, "sentiment_note": str(out.get("sentiment_note", "")).strip(),
                    "analyzed_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")})
    if not new:
        print("No new video intel.")
        return
    items = sorted(new + old, key=lambda x: x.get("published", ""), reverse=True)[:KEEP]
    OUT.write_text(json.dumps({"updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                               "items": items}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {OUT} with {len(new)} new clip(s)")


if __name__ == "__main__":
    main()
