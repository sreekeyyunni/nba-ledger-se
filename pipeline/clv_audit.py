"""
Model accountability audit: python clv_audit.py [data dir]

Grades every finished live pick against the result and the betting market, then has Gemini write a
3-bullet calibration and bias diagnosis from those numbers only.

Reads  data/predictions.csv  live picks with results (home_prob, home_margin, pick, correct)
       data/odds.csv         closing lines (kind=close) and the pregame line we saw (kind=pregame)
Writes data/model_audit.json:
  updated_at, windows: {season, last_14_days}: games, record, brier_model, brier_market (closing line),
    ats {w, l, p} (model margin vs. closing spread), clv {n, avg_pts, beat_close_share}
  calibration: [{bucket, games, predicted, actual}] for the picked side's win chance
  diagnosis: 3 bullets (Gemini). Numbers are written even without a key; the bullets need GEMINI_API_KEY.

CLV: the closing-line win chance of the side we picked minus its pregame-line chance when the pick
locked, in percentage points; positive means the market moved our way. Pregame lines are kept only
since Dec 12, 2026, so CLV covers fewer games than the rest.
"""
import csv
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import gemini_call

DATA = Path(sys.argv[1] if len(sys.argv) > 1 else "../data")
OUT = DATA / "model_audit.json"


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


def games():
    close, pre = {}, {}
    for o in rows("odds.csv"):
        k = (o.get("date"), o.get("away"), o.get("home"))
        bucket = close if o.get("kind") == "close" else pre if o.get("kind") == "pregame" else None
        if bucket is not None and (k not in bucket or o.get("fetched_at", "") >= bucket[k].get("fetched_at", "")):
            bucket[k] = o
    out = []
    for r in rows("predictions.csv"):
        if r.get("mode") != "live" or r.get("status") != "final":
            continue
        hp, ap, p, m = num(r.get("home_pts")), num(r.get("away_pts")), num(r.get("home_prob")), num(r.get("home_margin"))
        if None in (hp, ap, p):
            continue
        k = (r["date"], r["away"], r["home"])
        c, g = close.get(k), pre.get(k)
        home_pick = r.get("pick") == r["home"]
        out.append({"date": r["date"], "away": r["away"], "home": r["home"], "p": p, "margin": m,
                    "won": 1.0 if hp > ap else 0.0, "diff": hp - ap, "home_pick": home_pick,
                    "correct": r.get("correct") == "1",
                    "close_p": num(c.get("home_prob")) if c else None, "close_spread": num(c.get("home_spread")) if c else None,
                    "pre_p": num(g.get("home_prob")) if g else None})
    return out


def window(gs):
    n = len(gs)
    if not n:
        return {"games": 0}
    res = {"games": n, "record": f"{sum(g['correct'] for g in gs)}-{sum(not g['correct'] for g in gs)}",
           "brier_model": round(sum((g["p"] - g["won"]) ** 2 for g in gs) / n, 4)}
    mk = [g for g in gs if g["close_p"] is not None]
    if mk:
        res["brier_market"] = round(sum((g["close_p"] - g["won"]) ** 2 for g in mk) / len(mk), 4)
        res["brier_market_games"] = len(mk)
        res["brier_model_same_games"] = round(sum((g["p"] - g["won"]) ** 2 for g in mk) / len(mk), 4)
    w = l = p = 0
    for g in gs:   # against the spread: does the model's margin side cover the closing number?
        if g["close_spread"] is None or g["margin"] is None or g["margin"] == -g["close_spread"]:
            continue
        model_home = g["margin"] > -g["close_spread"]
        cover = g["diff"] + g["close_spread"]
        if cover == 0:
            p += 1
        elif (cover > 0) == model_home:
            w += 1
        else:
            l += 1
    res["ats"] = {"w": w, "l": l, "p": p}
    clv = []
    for g in gs:
        if g["close_p"] is None or g["pre_p"] is None:
            continue
        side = (lambda x: x) if g["home_pick"] else (lambda x: 1 - x)
        clv.append(100 * (side(g["close_p"]) - side(g["pre_p"])))
    res["clv"] = {"n": len(clv), "avg_pts": round(sum(clv) / len(clv), 2) if clv else None,
                  "beat_close_share": round(sum(c > 0 for c in clv) / len(clv), 3) if clv else None}
    return res


def calibration(gs):
    out = []
    for lo, hi in ((0.5, 0.6), (0.6, 0.7), (0.7, 0.8), (0.8, 1.01)):
        b = [g for g in gs if lo <= max(g["p"], 1 - g["p"]) < hi]
        if b:
            out.append({"bucket": f"{int(lo * 100)}-{min(100, int(hi * 100))}%", "games": len(b),
                        "predicted": round(sum(max(g["p"], 1 - g["p"]) for g in b) / len(b), 3),
                        "actual": round(sum(g["correct"] for g in b) / len(b), 3)})
    return out


SCHEMA = {"type": "object", "properties": {"diagnosis": {"type": "array", "minItems": 3, "maxItems": 3,
          "items": {"type": "string", "description": "One bullet, under 40 words, citing exact numbers."}}},
          "required": ["diagnosis"]}

SYSTEM = """You audit an NBA game-prediction model for its fans. From the metrics only, write exactly 3 bullets:
(1) calibration: are its win chances too confident or too timid, citing a bucket; (2) how it compares with the
closing line (Brier vs. market, ATS, CLV), saying plainly when samples are too small to judge; (3) the most
likely bias or blind spot and one concrete fix. Be candid and specific; quote numbers exactly. Plain text."""


def main():
    gs = games()
    if not gs:
        print("No graded live picks yet.")
        return
    today = datetime.now(ZoneInfo("America/New_York")).date()
    since = (today - timedelta(days=14)).isoformat()
    audit = {"updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
             "windows": {"season": window(gs), "last_14_days": window([g for g in gs if g["date"] >= since])},
             "calibration": calibration(gs), "diagnosis": []}
    try:
        old = json.loads(OUT.read_text(encoding="utf-8"))
    except (FileNotFoundError, ValueError):
        old = {}
    if gemini_call.has_key():
        try:
            out = gemini_call.generate_json("Metrics:\n" + json.dumps({k: audit[k] for k in ("windows", "calibration")}, indent=1) +
                                            "\n\nWrite the 3-bullet diagnosis as JSON.", SCHEMA, system=SYSTEM,
                                            models=gemini_call.LITE, max_tokens=2048)
            audit["diagnosis"] = [str(b).strip() for b in out.get("diagnosis", []) if str(b).strip()][:3]
            audit["diagnosis_at"] = audit["updated_at"]
        except Exception as e:
            print(f"Diagnosis skipped: {e}")
    if not audit["diagnosis"] and old.get("diagnosis"):   # keep the last good bullets, marked with their date
        audit["diagnosis"], audit["diagnosis_at"] = old["diagnosis"], old.get("diagnosis_at", old.get("updated_at"))
    OUT.write_text(json.dumps(audit, indent=2) + "\n", encoding="utf-8")
    s = audit["windows"]["season"]
    print(f"Wrote {OUT}: {s['games']} games, Brier {s['brier_model']}, ATS {s['ats']}, CLV {s['clv']}")


if __name__ == "__main__":
    main()
