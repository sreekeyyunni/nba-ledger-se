"""
Model edge explainer: python edge_notes.py [data dir]

For the next slate of games, compares our pick (data/predictions.csv) with the betting market
(data/odds.csv, the latest pregame line), takes the 5 games where we disagree most, and has
Gemini write one sharp sentence per game on why the model sees it differently. It may only use
the numbers given: team ratings, injuries the model counted, the spread, and any injury or
rotation notes from data/video_intel.json for those teams.

Writes data/edge_notes.json: {updated_at, date, games: [{matchup, away, home, model_prob,
       market_prob, model_edge, model_margin, market_spread, why_model_disagrees}]}
       model_prob / market_prob are the home team's win chances; model_edge = model - market,
       in percentage points for the home team.
Needs GEMINI_API_KEY. Without it (or if Gemini fails) it exits 0 and leaves the old file.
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
OUT = DATA / "edge_notes.json"
TOP = 5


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


def slate():
    today = datetime.now(ZoneInfo("America/New_York")).strftime("%Y-%m-%d")
    preds = [r for r in rows("predictions.csv") if r.get("mode") == "live" and r.get("status") != "final"]
    day = min((r["date"] for r in preds if r["date"] >= today), default=None)
    if not day:
        return None, []
    lines = {}
    for o in rows("odds.csv"):                      # latest pregame line per game wins
        if o.get("date") == day and o.get("kind") == "pregame":
            k = (o["away"], o["home"])
            if k not in lines or o.get("fetched_at", "") >= lines[k].get("fetched_at", ""):
                lines[k] = o
    games = []
    for r in preds:
        if r["date"] != day:
            continue
        o = lines.get((r["away"], r["home"]))
        model = num(r.get("formula_prob")) or num(r.get("home_prob"))
        market = num(r.get("market_prob")) or (num(o.get("home_prob")) if o else None)
        if model is None or market is None:
            continue
        spread = num(r.get("market_spread")) if r.get("market_spread") else (num(o.get("home_spread")) if o else None)
        games.append({"r": r, "model": model, "market": market, "spread": spread,
                      "edge": model - market, "margin": num(r.get("home_margin"))})
    games.sort(key=lambda g: abs(g["edge"]), reverse=True)
    return day, games[:TOP]


def film_notes(teams):
    try:
        items = json.loads((DATA / "video_intel.json").read_text(encoding="utf-8")).get("items", [])
    except (FileNotFoundError, ValueError):
        return []
    out = []
    for v in items:
        hit = set(v.get("teams", [])) & teams
        for n in v.get("injury_notes", []) + v.get("rotation_shifts", []):
            if hit:
                out.append(f"{'/'.join(sorted(hit))} (film, {v.get('published', '')[:10]}): {n}")
    return out[:12]


SCHEMA = {
    "type": "object",
    "properties": {"notes": {"type": "array", "items": {"type": "object", "properties": {
        "matchup": {"type": "string", "description": "Exactly as given, e.g. 'MIN @ PHO'."},
        "why_model_disagrees": {"type": "string", "description": "One sentence with a point of view, under 35 words."}},
        "required": ["matchup", "why_model_disagrees"]}}},
    "required": ["notes"],
}

SYSTEM = """You are a sharp NBA betting-market analyst explaining where a simple power-rating model disagrees
with the Vegas line. For each game write ONE sentence (under 35 words) on the most likely reason, using only
the facts given: team ratings and form, injuries the model counted, the spread, and film notes. Cite one exact
number. Point to a concrete driver: the rating gap, the model's margin vs. the spread, an injury the model
counted (or a film note it may be missing), or a star listed out whose value the model may under- or over-weight.
Use the generic "market likely knows something the model doesn't" explanation for at most ONE game, and vary
your wording across games: never open two notes the same way (not "The market..." every time). No markdown,
no betting advice.

""" + VOICE


def main():
    if not gemini_call.has_key():
        print("No GEMINI_API_KEY; skipping edge notes (site keeps the last file).")
        return
    day, games = slate()
    if not games:
        print("No upcoming games with both a model pick and a market line; keeping the old file.")
        return
    teams = {t for g in games for t in (g["r"]["away"], g["r"]["home"])}
    lines = []
    for g in games:
        r = g["r"]
        lines.append(
            f"{r['away']} @ {r['home']} | model: {r['home']} {g['model']:.0%} to win, margin {g['margin']:+.1f} | "
            f"market: {r['home']} {g['market']:.0%}, spread {r['home']} {g['spread']:+.1f} | "
            f"edge {100 * g['edge']:+.1f} pts for {r['home']} | ratings {r['away']} {r.get('away_rating')} vs {r['home']} {r.get('home_rating')} | "
            f"injuries the model counted: {r['away']}: {r.get('away_injuries') or 'none'}; {r['home']}: {r.get('home_injuries') or 'none'}"
            if g["spread"] is not None else
            f"{r['away']} @ {r['home']} | model {r['home']} {g['model']:.0%} | market {g['market']:.0%} | edge {100 * g['edge']:+.1f} pts | "
            f"injuries: {r.get('away_injuries') or 'none'}; {r.get('home_injuries') or 'none'}")
    film = film_notes(teams)
    prompt = (f"Games on {day}, biggest model-vs-market gaps first:\n" + "\n".join(lines) +
              "\n\nFilm notes (from postgame videos):\n" + ("\n".join(film) or "none") +
              "\n\nReturn one note per game as JSON.")
    try:
        out = gemini_call.generate_json(prompt, SCHEMA, system=SYSTEM)
    except Exception as e:
        print(f"Edge notes skipped: {e}")
        return
    why = {str(n.get("matchup", "")).replace(" ", ""): str(n.get("why_model_disagrees", "")).strip()
           for n in out.get("notes", [])}
    res = []
    for g in games:
        r = g["r"]
        m = f"{r['away']} @ {r['home']}"
        res.append({"matchup": m, "away": r["away"], "home": r["home"], "time_et": r.get("time_et", ""),
                    "model_prob": round(g["model"], 3), "market_prob": round(g["market"], 3),
                    "model_edge": round(100 * g["edge"], 1), "model_margin": g["margin"],
                    "market_spread": g["spread"], "pick": r.get("pick", ""),
                    "why_model_disagrees": why.get(m.replace(" ", ""), "")})
    if not any(x["why_model_disagrees"] for x in res):
        print(f"Edge notes skipped: no notes in {out}")
        return
    OUT.write_text(json.dumps({"updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                               "date": day, "games": res}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {OUT}: {len(res)} games on {day}")


if __name__ == "__main__":
    main()
