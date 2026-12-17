"""
Move traded players to their new teams: python trades.py [data dir]

The weekly contract table (Basketball Reference) can lag a trade by a week or more, so
a player traded on a Thursday kept showing on his old team's roster, trade values and
cap sheet until it caught up. This step reads the trades that already happened and
moves each player to his new team in the site's data:

- official trades: `trade` rows in data/transactions.csv ("X received <player> from Y"),
  used only when the trade is the player's latest transaction (a later waiver or
  signing wins);
- reported trades: deals data/rumors.json marks as agreed (rumors.py reads ESPN's news
  feed, where the insiders' scoops land, plus RealGM and CBS every two hours), from the
  last 10 days. A deal that isn't official by then drops out and is undone;
- data/agreed_trades.csv (date, player, from_team, to_team, source, note, status): deals
  entered by hand, and status "off" to cancel a reported deal that fell through.

Official trades beat reports from the same day or earlier; a later report wins.

For each move it puts the player on his new team in `Team` in
contracts_clean.csv, contract_value.csv and trade_values.csv, recomputes those teams'
totals in team_summary.csv (same sums as contract_value.py), and shifts each team's
2026-27 payroll in team_cap.csv by his salary. team_cap.csv is carried forward week to
week, so payroll shifts are applied once per player and new team, recorded in
pipeline/data/trades_applied.json; a dropped report shifts it back. Run it after adjust.py, then rebuild the cap sheet
(scripts/build_cap_sheet.py). Running it twice changes nothing. Standard library only,
no network.
"""
import csv
import json
from datetime import datetime, timedelta, timezone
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
CODES = set(TEAM_NAMES.values())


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


RUMOR_DAYS = 10   # a reported deal that isn't official after this long stops counting


def moves(today=None):
    """player key -> (to_team, from_team or "", date, label); the latest report wins,
    and an official trade beats a report from the same day."""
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

    def report(k, to, frm, day, label):
        if to not in CODES or frm not in CODES or to == frm:
            return
        if k in latest and latest[k]["date"] >= day:
            return   # a later (or same-day) official move covers him
        if k in out and out[k][2] > day:
            return
        out[k] = (to, frm, day, label)

    # deals the rumor feed (ESPN news, RealGM, CBS; see rumors.py) reports as agreed
    today = today or datetime.now(timezone.utc).date()
    cutoff = (today - timedelta(days=RUMOR_DAYS)).isoformat()
    path = DATA / "rumors.json"
    items = json.loads(path.read_text()).get("items", []) if path.exists() else []
    for it in sorted(items, key=lambda x: x.get("published", "")):
        day = it.get("published", "")[:10]
        if it.get("kind") != "agreed" or day < cutoff:
            continue
        for mv in (it.get("deal") or {}).get("moves", []):
            report(key(mv.get("player", "")), mv.get("to", ""), mv.get("from", ""), day,
                   f'reported {day} ({it.get("source", "")})')
    # hand-entered deals; status "off" cancels a reported deal that fell through
    _, agreed = read("agreed_trades.csv")
    for r in agreed:
        k = key(r["player"])
        if r.get("status", "").strip().lower() == "off":
            if k in out and not out[k][3].startswith("official") and out[k][0] == r["to_team"]:
                del out[k]
            continue
        report(k, r["to_team"], r["from_team"], r["date"], f'agreed {r["date"]}')
    return out


def status(p):
    return ("under cap" if p <= CAP_M else "over cap" if p <= TAX_M else "over tax"
            if p <= APRON1_M else "over 1st apron" if p <= APRON2_M else "over 2nd apron")


def relabel(rows, mv, undo):
    """Put each moved player on his new team; put players from dropped reports back."""
    changed = set()
    for r in rows:
        k = key(r["Player"])
        if k in mv:
            to, frm = mv[k][0], mv[k][1]
            if r["Team"] != to and (r["Team"] == frm or not frm):
                changed |= {r["Team"], to}
                r["Team"] = to
        elif k in undo and r["Team"] == undo[k][1]:
            changed |= {undo[k][0], undo[k][1]}
            r["Team"] = undo[k][0]
    return changed


def main():
    mv = moves()
    applied = json.loads(APPLIED.read_text()) if APPLIED.exists() else {}
    # reports that no longer stand (fell through, cancelled, or never went official): undo them
    undo = {}
    for tag, a in list(applied.items()):
        k, new = tag.rsplit("|", 1)
        if not a["move"].startswith("official") and (k not in mv or mv[k][0] != new):
            undo[k] = (a["from"], new, a["salary_m"], tag)

    cfields, contracts = read("contracts_clean.csv")
    stale = {key(r["Player"]): r["Team"] for r in contracts}   # before this run's moves
    salary = {key(r["Player"]): num(r.get(SALARY)) for r in contracts}
    relabel(contracts, mv, undo)
    write("contracts_clean.csv", cfields, contracts)

    touched = set()
    for name in ("contract_value.csv", "trade_values.csv"):
        fields, rows = read(name)
        touched |= relabel(rows, mv, undo)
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

    # payroll: team_cap.csv carries forward week to week, so each move shifts it once
    # (recorded in trades_applied.json), and only for a player the contract table still
    # had on his old team; an undone report shifts it back
    cfields2, caps = read("team_cap.csv")
    cap = {r["Team"]: r for r in caps}

    def shift(old, new, sal):
        if old in cap and new in cap:
            for team, sign in ((old, -1), (new, 1)):
                cap[team]["payroll_m"] = f'{num(cap[team]["payroll_m"]) + sign * sal:.2f}'
                cap[team]["status"] = status(num(cap[team]["payroll_m"]))

    for k, (old, new, sal, tag) in undo.items():
        shift(new, old, sal)
        del applied[tag]
        print(f"{k}: back {new} -> {old} (report dropped)")
    for k, (new, frm, _, label) in mv.items():
        tag = f"{k}|{new}"
        old = stale.get(k)
        if tag in applied or old is None or old == new or (frm and old != frm):
            continue
        shift(old, new, salary[k])
        applied[tag] = {"from": old, "to": new, "salary_m": round(salary[k], 3), "move": label}
        print(f"{k}: {old} -> {new} ({label})")
    write("team_cap.csv", cfields2, caps)
    APPLIED.write_text(json.dumps(applied, indent=1, sort_keys=True) + "\n")
    print(f"trades.py: {len(mv)} trades on file, teams touched: {', '.join(sorted(touched)) or 'none'}")


if __name__ == "__main__":
    main()
