"""
Player impact for the Lineup lab: python player_impact.py ../data

No network. Reads Basketball Reference's advanced tables that stats.py already saved
(pipeline/data/advanced_2026_27.csv, plus last season's advanced_2025_26.csv) and writes
data/player_impact.csv, one row per player in data/trade_values.csv:

  Player, Team, Pos, MP, OBPM, DBPM, prev_MP, prev_OBPM, prev_DBPM, obpm_est, dbpm_est, bpm_est, usg_pct

obpm_est / dbpm_est blend this season with last season and a below-average prior, so a player
with 150 minutes doesn't project like an All-Star:
  est = (this * MP + last * min(prev_MP, 1500) * 0.5 + prior * 400) / (MP + min(prev_MP, 1500) * 0.5 + 400)
Priors: OBPM -1.0, DBPM -0.5 (a fringe rotation player). Team comes from trade_values.csv, which
trades.py keeps current. Run weekly after stats.py; the page reads the columns by name.
"""
import csv
import re
import sys
import unicodedata
from pathlib import Path

HERE = Path(__file__).parent
CUR = HERE / "data" / "advanced_2026_27.csv"
PREV = HERE / "data" / "advanced_2025_26.csv"
PRIOR = {"OBPM": -1.0, "DBPM": -0.5}
PRIOR_MIN = 400
PREV_CAP = 1500
PREV_W = 0.5
COLS = ["Player", "Team", "Pos", "MP", "OBPM", "DBPM", "prev_MP", "prev_OBPM", "prev_DBPM",
        "obpm_est", "dbpm_est", "bpm_est", "usg_pct"]


def normalize(name):
    name = unicodedata.normalize("NFKD", str(name)).encode("ascii", "ignore").decode()
    name = name.lower().replace(".", "").replace("'", "")
    name = re.sub(r"\b(jr|sr|ii|iii|iv)\b", "", name)
    return re.sub(r"\s+", " ", name).strip()


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def season(path):
    """normalized name -> row; a traded player's season total (2TM/3TM/TOT) wins over team rows."""
    out = {}
    if not path.exists():
        return out
    with open(path, newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if not r.get("Player") or r["Player"] == "Player":
                continue
            k = normalize(r["Player"])
            total = re.match(r"^(\dTM|TOT)$", r.get("Team", ""))
            if k not in out or total:
                out[k] = r
    return out


def main(data_dir):
    data = Path(data_dir)
    cur, prev = season(CUR), season(PREV)
    pos = {}
    if (data / "positions.csv").exists():
        with open(data / "positions.csv", newline="", encoding="utf-8") as f:
            pos = {normalize(r["Player"]): r["Pos"] for r in csv.DictReader(f)}
    with open(data / "trade_values.csv", newline="", encoding="utf-8") as f:
        players = [(r["Player"], r["Team"]) for r in csv.DictReader(f)]
    rows = []
    for name, team in players:
        k = normalize(name)
        c, p = cur.get(k, {}), prev.get(k, {})
        mp, pmp = num(c.get("MP")) or 0.0, num(p.get("MP")) or 0.0
        row = {"Player": name, "Team": team,
               "Pos": (c.get("Pos") or p.get("Pos") or pos.get(k, "")).split("-")[0],
               "MP": int(mp), "prev_MP": int(pmp)}
        for stat in ("OBPM", "DBPM"):
            a, b = num(c.get(stat)), num(p.get(stat))
            wa = mp if a is not None else 0.0
            wb = min(pmp, PREV_CAP) * PREV_W if b is not None else 0.0
            est = ((a or 0) * wa + (b or 0) * wb + PRIOR[stat] * PRIOR_MIN) / (wa + wb + PRIOR_MIN)
            row[stat] = "" if a is None else a
            row["prev_" + stat] = "" if b is None else b
            row[stat.lower() + "_est"] = round(est, 2)
        row["bpm_est"] = round(row["obpm_est"] + row["dbpm_est"], 2)
        u = num(c.get("USG%")) if mp >= 100 else None
        if u is None:
            u = num(p.get("USG%"))
        row["usg_pct"] = "" if u is None else u
        rows.append(row)
    if len(rows) < 100:
        sys.exit(f"Only {len(rows)} players; keeping the old player_impact.csv")
    with open(data / "player_impact.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=COLS)
        w.writeheader()
        w.writerows(rows)
    top = sorted(rows, key=lambda r: -r["bpm_est"])[:5]
    print(f"Wrote {len(rows)} players; top BPM: " + ", ".join(f"{r['Player']} {r['bpm_est']}" for r in top))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "../data")
