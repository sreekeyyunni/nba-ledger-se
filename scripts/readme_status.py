"""Keep the live status block in README.md current.

Rewrites only the text between <!-- status:start --> and <!-- status:end -->:
the pages on the site, the model's record on live picks, and when each data feed last changed.
Everything else in README.md is written by hand (or by an AI through a pull request).

Run by .github/workflows/readme-status.yml after the data jobs, and on page changes.
Standard library only, no network. Usage:
    python scripts/readme_status.py            # rewrite README.md
    python scripts/readme_status.py --check    # exit 1 if README.md is out of date
"""
import csv
import glob
import os
import re
import subprocess
import sys
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

README = "README.md"
START, END = "<!-- status:start -->", "<!-- status:end -->"
ET = ZoneInfo("America/New_York")

# Data feeds to report: (label, file, schedule). Keep in step with FRESH in scripts/health_check.py.
FEEDS = [
    ("Predictions", "data/predictions.csv", "twice daily"),
    ("Live trade values", "data/live_values.csv", "twice daily"),
    ("Betting lines", "data/odds.csv", "twice daily"),
    ("Transactions", "data/transactions.csv", "twice daily"),
    ("Trade rumors", "data/rumors.json", "every two hours"),
    ("Daily briefing (Gemini)", "data/daily_recap.json", "twice daily"),
    ("Injury alerts", "data/injury_alerts.json", "hourly, evenings"),
    ("Contract and trade values", "data/trade_values.csv", "Mondays, adjusted nightly"),
    ("Player stats", "pipeline/data/advanced_2026_27.csv", "Mondays"),
    ("Weekly digest", "data/weekly_digest.md", "Sundays"),
    ("Film room (Gemini)", "data/film_room.json", "Sundays"),
    ("Media sentiment (Gemini)", "data/sentiment_teams.csv", "Mondays"),
    ("Play styles", "data/player_styles.csv", "Mondays"),
]

# Not pages people visit from the menu.
SKIP_PAGES = {"index.html"}


def last_commit(path):
    out = subprocess.run(["git", "log", "-1", "--format=%ct", "--", path],
                         capture_output=True, text=True).stdout.strip()
    return datetime.fromtimestamp(int(out), timezone.utc) if out else None


def when(dt):
    return dt.astimezone(ET).strftime("%b %-d, %-I:%M%p ET") if dt else "never"


def pages():
    rows = []
    for path in sorted(glob.glob("site/*.html")):
        name = os.path.basename(path)
        if name in SKIP_PAGES or name == "404.html":
            continue
        with open(path, encoding="utf-8") as f:
            m = re.search(r"<title>([^<$]+)</title>", f.read())
        title = "Home" if name == "home.html" else (m.group(1).split("·")[0].strip() if m else name)
        rows.append(f"[{title}]({path})")
    return rows


def record():
    """Season record on live picks (backtest rows excluded)."""
    path = "data/predictions.csv"
    if not os.path.exists(path):
        return None
    won = lost = 0
    with open(path, newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r.get("mode") == "live" and r.get("status") == "final" and r.get("correct") in ("0", "1"):
                won += r["correct"] == "1"
                lost += r["correct"] == "0"
    return won, lost


def block():
    lines = [START, "", "## Live status", "",
             "_Written automatically by `scripts/readme_status.py` after each data run. "
             "Don't edit inside this block._", ""]
    rec = record()
    if rec and sum(rec):
        w, l = rec
        lines.append(f"**Model record (live picks this season):** {w}-{l}, {w / (w + l):.1%} correct.")
        lines.append("")
    pg = pages()
    lines.append(f"**Pages ({len(pg)}):** " + " · ".join(pg))
    lines += ["", "| Data | Updates | Last changed |", "|---|---|---|"]
    for label, path, sched in FEEDS:
        if os.path.exists(path):
            lines.append(f"| {label} | {sched} | {when(last_commit(path))} |")
    lines += ["", END]
    return "\n".join(lines)


def main():
    with open(README, encoding="utf-8") as f:
        text = f.read()
    new = block()
    if START in text and END in text:
        out = re.sub(re.escape(START) + r".*?" + re.escape(END), lambda _: new, text, flags=re.S)
    else:
        out = text.rstrip() + "\n\n" + new + "\n"
    # The status block itself has no timestamp of its own, so an unchanged repo gives an unchanged file.
    if "--check" in sys.argv:
        sys.exit(0 if out == text else 1)
    if out != text:
        with open(README, "w", encoding="utf-8") as f:
            f.write(out)
        print("README.md status updated")
    else:
        print("README.md already current")


if __name__ == "__main__":
    main()
