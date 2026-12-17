"""
Move traded players to their new teams: python trades.py [data dir]

The weekly contract table (Basketball Reference) can lag a trade by a week or more, so
a player traded on a Thursday kept showing on his old team's roster, trade values and
cap sheet until it caught up. This step reads the trades that already happened and
moves each player to his new team in the site's data:

- official trades: `trade` rows in data/transactions.csv ("X received <player> from Y"),
  used only when the trade is the player's latest transaction (a later waiver or
  signing wins);
- agreed trades: data/agreed_trades.csv, one row per player in a deal reported as agreed
  but not yet official (date, player, from_team, to_team, source, note). The Lead AI adds
  rows when big news breaks; once the trade is official the transactions feed covers it
  and the row can go.

For each move whose player still sits on his old team it changes `Team` in
contracts_clean.csv, contract_value.csv and trade_values.csv, recomputes those teams'
totals in team_summary.csv (same sums as contract_value.py), and shifts each team's
2026-27 payroll in team_cap.csv by his salary. team_cap.csv is carried forward week to
week, so payroll shifts are applied once per player and new team, recorded in
pipeline/data/trades_applied.json. Run it after adjust.py, then rebuild the cap sheet
(scripts/build_cap_sheet.py). Running it twice changes nothing. Standard library only,
no network.
"""
import csv
import json
import re
import sys
import unicodedata
from pathlib import Path

DATA = Path(sys.argv[1] if len(sys.argv) > 1 else "../data")
APPLIED = Path(__file__).parent / "data" / "trades_applied.json"
CAP_M, TAX_M, APRON1_M, APRON2_M = 164.961, 200.428, 209.015, 221.686   # same as trade_value.py
SALARY = "2026-27"
SORT = "blended_surplus_m"
TEAM_SUMS = {"surplus_m": "team_surplus_m", "healthy_surplus_m": "team_healthy_surplus_m",
             "blended_surplus_m": "team_blended_surplus_m", "surplus_new_m": "team_surplus_new_m",
             "healthy_new_m": "team_healthy_new_m", "blended_new_m": "team_blended_new_m",
             "vorp_surplus_m": "team_vorp_surplus_m"}
RECEIVED = re.compile(r" received .+? from (.+?)\.?$")
TEAM_NAMES = {"Atlanta Hawks": "ATL", "Boston Celtics": "BOS", "Brooklyn Nets": "BRK", "Charlotte Hornets": "CHO",
              "Chicago Bulls": "CHI", "Cleveland Cavaliers": "CLE", "Dallas Mavericks": "DAL", "Denver Nuggets": "DEN",
              "Detroit Pistons": "DET", "Golden State Warriors": "GSW", "Houston Rockets": "HOU",
              "Indiana Pacers": "IND", "LA Clippers": "LAC", "Los Angeles Clippers": "LAC",
              "Los Angeles Lakers": "LAL", "Memphis Grizzlies": "MEM", "Miami Heat": "MIA", "Milwaukee Bucks": "MIL",
              "Minnesota Timberwolves": "MIN", "New Orleans Pelicans": "NOP", "New York Knicks": "NYK",
              "Oklahoma City Thunder": "OKC", "Orlando Magic": "ORL", "Philadelphia 76ers": "PHI",
              "Phoenix Suns": "PHO", "Portland Trail Blazers": "POR", "Sacramento Kings": "SAC",
              "San Antonio Spurs": "SAS", "Toronto Raptors": "TOR", "Utah Jazz": "UTA", "Washington Wizards": "WAS"}


def key(name):
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[.,']", "", s)
    return re.sub(r"\s+(jr|sr|ii|iii|iv)$", "", s.strip())


def read(name):
    path = DATA / name
    if not path.exists():
        return None, []
    with open(path, newline="", encoding="utf-8") as f:
        r = csv.DictReader(f)
        return r.fieldnames, list(r)


def write(name, fields, rows):
    with open(DATA / name, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return 0.0


def moves():
    """player key -> (to_team, from_team or "", date, label), latest first wins."""
    latest = {}
    _, tx = read("transactions.csv")
    for r in tx:
        if not r.get("player"):
            continue
        k = key(r["player"])
        if k not in latest or r["date"] > latest[k]["date"]:
            latest[k] = r
    out = {}
    for k, r in latest.items():
        if r["type"] != "trade":
            continue
        m = RECEIVED.search(r.get("description", ""))
        out[k] = (r["team"], TEAM_NAMES.get(m.group(1), "") if m else "", r["date"], f'official {r["date"]}')
    _, agreed = read("agreed_trades.csv")
    for r in agreed:
        k = key(r["player"])
        if k in latest and latest[k]["date"] > r["date"]:
            continue   # a later official move already covers him
        out[k] = (r["to_team"], r["from_team"], r["date"], f'agreed {r["date"]}')
    return out


def status(p):
    return ("under cap" if p <= CAP_M else "over cap" if p <= TAX_M else "over tax"
            if p <= APRON1_M else "over 1st apron" if p <= APRON2_M else "over 2nd apron")


def main():
    mv = moves()
    cfields, contracts = read("contracts_clean.csv")
    moved = {}   # player key -> (from, to, salary)
    for r in contracts:
        k = key(r["Player"])
        if k in mv and r["Team"] != mv[k][0] and (not mv[k][1] or r["Team"] == mv[k][1]):
            moved[k] = (r["Team"], mv[k][0], num(r.get(SALARY)))
            print(f'{r["Player"]}: {r["Team"]} -> {mv[k][0]} ({mv[k][3]})')
            r["Team"] = mv[k][0]
    if not moved:
        print("trades.py: every traded player is already on his new team")
        return
    write("contracts_clean.csv", cfields, contracts)

    touched = set()
    for name in ("contract_value.csv", "trade_values.csv"):
        fields, rows = read(name)
        for r in rows:
            k = key(r["Player"])
            if k in moved and r["Team"] == moved[k][0]:
                r["Team"] = moved[k][1]
                touched |= {moved[k][0], moved[k][1]}
        write(name, fields, rows)

    # team totals, the same sums contract_value.py makes (rows with a value only)
    _, players = read("contract_value.csv")
    tfields, teams = read("team_summary.csv")
    for t in teams:
        if t["Team"] not in touched:
            continue
        ranked = sorted((p for p in players if p["Team"] == t["Team"] and p.get(SORT, "") != ""),
                        key=lambda p: -num(p[SORT]))
        if not ranked:
            continue
        for col, tcol in TEAM_SUMS.items():
            if tcol in t:
                t[tcol] = f"{sum(num(p.get(col)) for p in ranked):.1f}"
        if "team_ex_rookie_m" in t:
            t["team_ex_rookie_m"] = f'{sum(num(p[SORT]) for p in ranked if p.get("rookie_scale") != "True"):.1f}'
        t["players"] = str(len(ranked))
        t["rookie_scale_players"] = str(sum(p.get("rookie_scale") == "True" for p in ranked))
        t["best_contract"], t["worst_contract"] = ranked[0]["Player"], ranked[-1]["Player"]
        t["net_m"] = f'{num(t["team_blended_surplus_m"]) - num(t["dead_m"]):.1f}'
    write("team_summary.csv", tfields, teams)

    # payroll: once per player and new team (team_cap.csv carries forward)
    applied = json.loads(APPLIED.read_text()) if APPLIED.exists() else {}
    cfields2, caps = read("team_cap.csv")
    cap = {r["Team"]: r for r in caps}
    for k, (old, new, sal) in moved.items():
        tag = f"{k}|{new}"
        if tag in applied or old not in cap or new not in cap:
            continue
        for team, sign in ((old, -1), (new, 1)):
            cap[team]["payroll_m"] = f'{num(cap[team]["payroll_m"]) + sign * sal:.2f}'
            cap[team]["status"] = status(num(cap[team]["payroll_m"]))
        applied[tag] = {"from": old, "to": new, "salary_m": round(sal, 3), "move": mv[k][3]}
    write("team_cap.csv", cfields2, caps)
    APPLIED.write_text(json.dumps(applied, indent=1, sort_keys=True) + "\n")
    print(f"trades.py: moved {len(moved)} players")


if __name__ == "__main__":
    main()
