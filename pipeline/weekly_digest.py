"""
Weekly Substack / X digest: python weekly_digest.py [data dir]

Every Sunday Gemini turns the week's numbers into a ready-to-post newsletter and a 5-post X thread.
It only sees the rows below and must quote them exactly.

Reads  data/movers.csv        trade-value risers and fallers since last week (players and teams)
       data/predictions.csv   the model's record over the last 7 days and the season
       data/transactions.csv  trades, signings and waivers from the last 7 days
Writes data/weekly_digest.md  newsletter (markdown) + the X thread, each post under 280 characters

Needs GEMINI_API_KEY. Without it (or if Gemini fails) it exits 0 and leaves the old file.
"""
import csv
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import gemini_call
from voice import VOICE

DATA = Path(sys.argv[1] if len(sys.argv) > 1 else "../data")
OUT = DATA / "weekly_digest.md"


def rows(name):
    try:
        with open(DATA / name, newline="", encoding="utf-8") as f:
            return list(csv.DictReader(f))
    except FileNotFoundError:
        return []


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def context():
    today = datetime.now(ZoneInfo("America/New_York")).date()
    since = (today - timedelta(days=7)).isoformat()

    mv = []
    for r in rows("movers.csv"):
        v, p = num(r.get("value")), num(r.get("prev_value"))
        if v is not None and p is not None:
            mv.append({**r, "chg": v - p})
    players = sorted((r for r in mv if r["kind"] == "player"), key=lambda r: r["chg"])
    teams = sorted((r for r in mv if r["kind"] == "team"), key=lambda r: r["chg"])
    m = lambda v, sign=False: ("+" if sign and v >= 0 else "-" if v < 0 else "") + f"${abs(v):.1f}M"
    fmt = lambda r: (f"{r['key']}{'' if r['kind'] == 'team' else ' (' + r['team'] + ')'}: {m(float(r['value']))} "
                     f"({m(r['chg'], True)} this week), rank {r['rank']} (was {r['prev_rank']})")

    live = [r for r in rows("predictions.csv") if r.get("mode") == "live" and r.get("status") == "final"]
    wk = [r for r in live if r["date"] >= since]
    rec = lambda rs: f"{sum(r.get('correct') == '1' for r in rs)}-{sum(r.get('correct') == '0' for r in rs)}"
    misses = sorted((r for r in wk if r.get("correct") == "0"), key=lambda r: abs((num(r.get("home_prob")) or 0.5) - 0.5), reverse=True)[:3]

    tx = [r for r in rows("transactions.csv") if r.get("date", "") >= since and r.get("type") != "two_way"]
    tx.sort(key=lambda r: r["date"], reverse=True)

    out = [f"WEEK ENDING {today.isoformat()}",
           "\nTOP 5 PLAYER RISERS (trade value):", *map(fmt, players[::-1][:5]),
           "\nTOP 5 PLAYER FALLERS:", *map(fmt, players[:5]),
           "\nTEAM ASSET SHEET RISER / FALLER:", *map(fmt, teams[::-1][:2]), *map(fmt, teams[:2]),
           f"\nMODEL PICKS: {rec(wk)} this week ({len(wk)} games), {rec(live)} on the season",
           "Biggest misses this week (away @ home, score, our home win prob, our pick):",
           *[f"{r['away']} @ {r['home']}, {r['away_pts']}-{r['home_pts']}, {num(r['home_prob']):.0%}, picked {r['pick']}" for r in misses],
           "\nROSTER MOVES THIS WEEK:", *[f"{r['date']} {r['type']} {r['team']}: {r['description']}" for r in tx[:25]]]
    return "\n".join(out)


SCHEMA = {
    "type": "object",
    "properties": {
        "title": {"type": "string", "description": "Newsletter headline, under 80 characters."},
        "newsletter_md": {"type": "string", "description": "Newsletter body in markdown: a 2-sentence intro, then "
                          "sections '## Risers', '## Fallers', '## How the model did', '## Moves that matter', "
                          "300-450 words in all."},
        "thread": {"type": "array", "minItems": 5, "maxItems": 5,
                   "items": {"type": "string", "description": "One X post, under 270 characters, no hashtags spam (one at most)."}},
    },
    "required": ["title", "newsletter_md", "thread"],
}

SYSTEM = """You write "The Second Apron", a weekly NBA front-office newsletter for busy fans, in the voice of a sharp
cap analyst. Use ONLY the data given; quote numbers exactly, money always as $X.XM. Never invent stats, quotes,
injuries or trades. Be opinionated but fair, and own the model's misses. The X thread is 5 posts: a hook, risers,
fallers, the model's week, and the move that matters most, each standing on its own.
In each section pick the two or three stories that matter and tell them; a fan should finish
the section knowing why, not holding a list of numbers. Don't run through every mover. Open the
newsletter with a hook about this week, not a greeting.

""" + VOICE


def main():
    if not gemini_call.has_key():
        print("No GEMINI_API_KEY; skipping the weekly digest.")
        return
    try:
        out = gemini_call.generate_json(f"This week's data:\n\n{context()}\n\nWrite this week's digest as JSON.", SCHEMA, system=SYSTEM)
    except Exception as e:
        print(f"Weekly digest skipped: {e}")
        return
    thread = [str(t).strip() for t in out.get("thread", []) if str(t).strip()][:5]
    body = str(out.get("newsletter_md", "")).strip()
    if len(thread) < 5 or len(body) < 200:
        print("Weekly digest skipped: incomplete answer")
        return
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    md = [f"# {str(out.get('title', 'This week in the Second Apron')).strip()}", "",
          f"_Written by Gemini from the site's data on {stamp}. AI-generated: check the numbers before you post._", "",
          body, "", "---", "", "## X thread", ""]
    md += [f"{i}/ {t}\n" for i, t in enumerate(thread, 1)]
    OUT.write_text("\n".join(md).rstrip() + "\n", encoding="utf-8")
    print(f"Wrote {OUT}")


if __name__ == "__main__":
    main()
