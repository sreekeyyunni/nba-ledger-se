"""Manual Film Room review queue and export. No network, API, or scheduled run.

    python3 pipeline/film_tags.py --prepare /tmp/film-prompts
    python3 pipeline/film_tags.py --reviews /tmp/film-reviews

Supply each prompt with its full, matching clip in a subscription session
that supports GPT-6.3 Astra video. Save its JSON reply as VIDEO_ID.json in
the reviews directory. This script cannot invoke a ChatGPT subscription.
It never treats the short Film Room notes as visual evidence. With no
reviews it reports pending work and only initializes a missing output.
"""

import argparse
import csv
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import re
import unicodedata

# Same title parser as Film Room. Do not import film_room (runs at import).
from video_scout import HIGHLIGHT, teams_in

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
URL = re.compile(r"https://www\.youtube\.com/watch\?v=([\w-]{11})", re.ASCII)
TYPES = "pnr_ball pnr_roll iso post_up spot_up handoff off_screen cut transition putback".split()
COVERAGES = "drop switch hedge blitz zone none".split()
RESULTS = "make miss foul turnover".split()
MODEL = "GPT-6.3 Astra"


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def games_by_date(data):
    games = {}
    with (data / "game_lines.csv").open(encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            key = row["date"], tuple(sorted((row["team"], row["opp"])))
            game = games.setdefault(key, {}).setdefault(row["event"], {})
            game.setdefault(row["team"], []).append(row["player"])
    return games


def queue(data):
    """Only the official feed URLs already selected by Film Room are eligible."""
    games = games_by_date(data)
    clips = {}
    for note in read(data / "film_room.json")["plays"]:
        url, title = note["video_url"], note["video_title"]
        match = URL.fullmatch(url)
        if not match or not HIGHLIGHT.search(title):
            continue
        video_id = match[1]
        if video_id in clips:
            continue
        try:
            date = datetime.strptime(title.split("|")[-1].strip(), "%B %d, %Y").date().isoformat()
        except ValueError:
            print(f"Unmatched game date, skipped {url}")
            continue
        teams = tuple(sorted(teams_in(title)))
        matches = games.get((date, teams), {})
        if len(matches) != 1:
            print(f"Unmatched or ambiguous game, skipped {url}")
            continue
        game_id, roster = next(iter(matches.items()))
        if not game_id or len(teams) != 2 or set(roster) != set(teams):
            print(f"Incomplete roster, skipped {url}")
            continue
        clips[video_id] = dict(clip_url=url, game_id=game_id, date=date, roster=roster)
    return clips


def prompt(clip):
    return f"""Watch the entire attached official NBA highlight clip. Check the URL and game.
{json.dumps(clip, ensure_ascii=False)}
If any part is inaccessible, return only {{"complete":false}}. Do not use notes,
a box score, or the title to infer a play. Use the roster only to check names.
Tag every distinct play shown, skipping replays, crowd shots and uncertain plays.
Use the first visible second of the action in the clip, never the game clock.
Choose the scoring action, pnr_ball if the ball handler finishes and pnr_roll
if the screener rolls to finish. A putback is a separate action. Use none
when no listed coverage applies. If uncertain about the action, coverage,
participants or outcome, skip it. Minimum overall confidence is 0.6.
Return only a JSON object with these fields:
model = "{MODEL}", complete = true, clip_url = "{clip['clip_url']}",
duration_s = full duration in seconds, plays = array of objects containing:
ts (seconds), off_team and def_team (roster codes), player (primary offensive
player), screener (name or null), shooter (name or null if no shot),
play_type (one of {' | '.join(TYPES)}), coverage (one of {' | '.join(COVERAGES)}),
result (one of {' | '.join(RESULTS)}), confidence (number from 0 to 1).
"""


def key(name):
    return "".join(c for c in unicodedata.normalize("NFKD", name).casefold() if c.isalnum())


def canonical(name, roster):
    if not isinstance(name, str) or not name.strip():
        raise ValueError("missing player")
    if name in roster:
        return name
    matches = [p for p in roster if key(name) == key(p)]
    if len(matches) != 1:
        raise ValueError(f"unknown or ambiguous offensive player: {name}")
    return matches[0]


def number(value):
    if type(value) not in (int, float) or not math.isfinite(value):
        raise ValueError("expected a finite number")
    return value


def validate(clip, review):
    if (review["clip_url"] != clip["clip_url"] or review["model"] != MODEL
            or review["complete"] is not True or not isinstance(review["plays"], list)):
        raise ValueError("expected a complete, matching Astra clip review")
    duration = number(review["duration_s"])
    if duration <= 0:
        raise ValueError("invalid clip duration")
    accepted = {}
    for p in review["plays"]:
        confidence = number(p["confidence"])
        if not 0 <= confidence <= 1:
            raise ValueError("confidence outside 0–1")
        if confidence < 0.6:
            continue
        ts = number(p["ts"])
        if not 0 <= ts < duration:
            raise ValueError("timestamp outside clip")
        off, defense = p["off_team"], p["def_team"]
        if {off, defense} != set(clip["roster"]):
            raise ValueError("wrong teams")
        if (p["play_type"] not in TYPES or p["coverage"] not in COVERAGES
                or p["result"] not in RESULTS):
            raise ValueError("unknown play type, coverage or result")
        roster = clip["roster"][off]
        names = {"player": canonical(p["player"], roster)}
        for field in ("screener", "shooter"):
            names[field] = None if p[field] is None else canonical(p[field], roster)
        if not names["shooter"] and p["result"] in ("make", "miss"):
            raise ValueError("a shot needs a shooter")
        if p["play_type"] in ("pnr_ball", "pnr_roll", "off_screen") and not names["screener"]:
            raise ValueError("screen action needs a screener")
        row = dict(clip_url=clip["clip_url"], game_id=clip["game_id"], date=clip["date"],
                   ts=ts, off_team=off, def_team=defense, play_type=p["play_type"],
                   coverage=p["coverage"], **names, result=p["result"], confidence=confidence)
        if ts in accepted and accepted[ts] != row:
            raise ValueError(f"conflicting plays at {ts}s")
        accepted[ts] = row
    return [accepted[t] for t in sorted(accepted)]


def run(data, prepare=None, reviews=None):
    clips = queue(data)
    if not clips:
        raise ValueError("no Film Room clips matched box scores, leaving output unchanged")
    if prepare:
        prepare.mkdir(parents=True, exist_ok=True)
        for video_id, clip in clips.items():
            (prepare / f"{video_id}.txt").write_text(prompt(clip), encoding="utf-8")
    output = data / "film_tags.json"
    existing = read(output)["plays"] if output.exists() else []
    by_url = {}
    for row in existing:
        by_url.setdefault(row["clip_url"], []).append(row)
    if reviews:
        if not reviews.is_dir():
            raise ValueError(f"review folder not found: {reviews}")
        files = sorted(reviews.glob("*.json"))
        if not files:
            raise ValueError("no reviews found, leaving output unchanged")
        for path in files:
            if path.stem not in clips:
                raise ValueError(f"{path.name} is not in the Film Room queue")
            clip = clips[path.stem]
            try:
                rows = validate(clip, read(path))
            except (KeyError, TypeError, ValueError) as e:
                raise ValueError(f"{path.name}: {e}") from e
            if not rows and by_url.get(clip["clip_url"]):
                raise ValueError(f"{path.name}: refusing to replace previous tags with no plays")
            by_url[clip["clip_url"]] = rows
    plays = [p for clip in clips.values() for p in by_url.get(clip["clip_url"], [])]
    tagged = len({p["clip_url"] for p in plays})
    print(f"{len(clips)} eligible clips, {tagged} with tags, {len(plays)} plays")
    if not output.exists() or (reviews and plays != existing):
        payload = {"updated": datetime.now(timezone.utc).date().isoformat(), "plays": plays}
        temp = output.with_suffix(".json.tmp")
        temp.write_text(json.dumps(payload, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
                        encoding="utf-8")
        temp.replace(output)
    for p in plays[:5]:
        print(f"{p['clip_url']}&t={int(p['ts'])}s {p['player']} {p['play_type']} {p['result']}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prepare", type=Path)
    parser.add_argument("--reviews", type=Path)
    args = parser.parse_args()
    try:
        run(DATA, args.prepare, args.reviews)
    except (ValueError, OSError, KeyError, TypeError) as error:
        parser.error(str(error))
