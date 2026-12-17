"""
Daily Front-Office Briefing: python briefing.py [data dir]

Three podcast-style front-office takes a day, written by Gemini from the numbers the site
already keeps. Gemini only sees the rows below and is told to cite them exactly, so every
dollar figure and win probability in the card comes from our files.

Reads  data/movers.csv         biggest weekly trade-value moves (players and teams)
       data/predictions.csv    tonight's picks with win probability and the latest results
       data/transactions.csv   the newest trades and signings
       data/trade_values.csv   contract details for players named above
Writes data/daily_recap.json   {headline, bullets[3], updated_at}

Needs GEMINI_API_KEY. Without it (or if Gemini fails) it exits 0 and leaves the old file.
Not to be confused with recap.py, the template-built "Why they're winning" cards.
"""
import csv
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import gemini_call
from voice import VOICE

DATA = Path(sys.argv[1] if len(sys.argv) > 1 else "../data")
OUT = DATA / "daily_recap.json"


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


def money(x):
    """-96.36 -> '-$96.36M' (not '$-96.36M'); text that isn't a number passes through."""
    v = num(x)
    return f"{'-' if v < 0 else ''}${abs(v):g}M" if v is not None else f"${x}M"


def context():
    tv = {r["Player"]: r for r in rows("trade_values.csv")}

    movers = []
    for r in rows("movers.csv"):
        v, p = num(r.get("value")), num(r.get("prev_value"))
        if v is None or p is None:
            continue
        movers.append({**r, "change": round(v - p, 2)})
    movers.sort(key=lambda r: abs(r["change"]), reverse=True)
    movers = movers[:10]

    preds = [r for r in rows("predictions.csv") if r.get("mode") == "live"]
    upcoming = [r for r in preds if r.get("status") != "final"]
    finals = [r for r in preds if r.get("status") == "final"]
    last_day = max((r["date"] for r in finals), default=None)
    recent = [r for r in finals if r["date"] == last_day]
    today = datetime.now(ZoneInfo("America/New_York")).strftime("%Y-%m-%d")
    next_day = min((r["date"] for r in upcoming if r["date"] >= today), default=None)
    tonight = [r for r in upcoming if r["date"] == next_day]

    tx = sorted(rows("transactions.csv"), key=lambda r: r.get("date", ""), reverse=True)[:12]

    named = {r["key"] for r in movers if r.get("kind") == "player"} | {r["player"] for r in tx if r.get("player")}
    contracts = []
    for n in sorted(named):
        r = tv.get(n)
        if r:
            contracts.append(f"{n} (team on file {r['Team']}, may predate a trade): {money(r['salary_2026_27_m'])} this season, {r['years_left']} yrs, "
                             f"{money(r['total_salary_m'])} total left, trade value {money(r['trade_value_m'])}")

    lines = ["TRADE VALUE MOVERS THIS WEEK (kind | player or team | team | value $M | last week $M | change $M | rank | last rank):"]
    lines += [f"{r['kind']} | {r['key']} | {r['team']} | {r['value']} | {r['prev_value']} | {r['change']:+} | {r['rank']} | {r['prev_rank']}"
              for r in movers]
    if not tonight:
        lines.append("\nTONIGHT'S PICKS: no games on the slate today.")
    else:
        lines.append(f"\nTONIGHT'S PICKS ({next_day}) (away @ home | home win prob | pick | injuries):")
    lines += [f"{r['away']} @ {r['home']} | {float(r['home_prob']):.0%} | {r['pick']} | "
              f"{'; '.join(f'{t}: {x}' for t, x in ((r['away'], r.get('away_injuries')), (r['home'], r.get('home_injuries'))) if x) or 'none'}" for r in tonight]
    lines.append(f"\nLAST RESULTS ({last_day}) (away @ home | score | our home win prob | pick | right?):")
    lines += [f"{r['away']} @ {r['home']} | {r['away_pts']}-{r['home_pts']} | {float(r['home_prob']):.0%} | {r['pick']} | "
              f"{'yes' if r.get('correct') == '1' else 'no'}" for r in recent]
    lines.append("\nNEWEST TRANSACTIONS (date | type | team | description):")
    lines += [f"{r['date']} | {r['type']} | {r['team']} | {r['description']}" for r in tx]
    lines.append("\nCONTRACTS OF PLAYERS NAMED ABOVE:")
    lines += contracts or ["none"]
    return "\n".join(lines)


SCHEMA = {
    "type": "object",
    "properties": {
        "headline": {"type": "string", "description": "One hooky line with a point of view, under 90 characters; not a list of stories."},
        "bullets": {"type": "array", "minItems": 3, "maxItems": 3, "items": {"type": "string"}},
    },
    "required": ["headline", "bullets"],
}

SYSTEM = """You write the Daily Front-Office Briefing: three quick takes for busy fans who didn't watch.
Use ONLY the data given: every number you cite (contract $M, trade value $M, change $M, win probability %,
scores) must appear in it exactly. Always write money with a dollar sign and M, e.g. "+$17.7M to $37.17M
of trade value", never a bare number. Never invent players, trades or stats. Each bullet is 1-2
sentences, under 50 words: open with the take, back it with one or two exact numbers, end on what it
means (the decision it forces, who wins the deal, why tonight's game matters). Cover three different
stories: e.g. a value mover, a transaction and its contract, and tonight's most interesting pick.
The headline is a hook a fan would click, not a list of three stories. Plain text, no markdown.

""" + VOICE


def main():
    if not gemini_call.has_key():
        print("No GEMINI_API_KEY; skipping the daily briefing (site keeps the last one).")
        return
    ctx = context()
    try:
        out = gemini_call.generate_json(
            f"Today's data:\n\n{ctx}\n\nWrite today's briefing as JSON.", SCHEMA, system=SYSTEM)
    except Exception as e:  # keep yesterday's card rather than failing the nightly job
        print(f"Briefing skipped: {e}")
        return
    bullets = [str(b).strip() for b in out.get("bullets", []) if str(b).strip()][:3]
    headline = str(out.get("headline", "")).strip()
    if not headline or len(bullets) < 3:
        print(f"Briefing skipped: incomplete answer {out}")
        return
    rec = {"headline": headline, "bullets": bullets,
           "updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
    OUT.write_text(json.dumps(rec, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {OUT}: {headline}")


if __name__ == "__main__":
    main()
