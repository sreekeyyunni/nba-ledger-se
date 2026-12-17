"""Site health check: are the data files the pages read fresh and non-empty, did the
scheduled jobs succeed, and do the site and the AI GM Worker answer?

Run by .github/workflows/health-check.yml. Writes health_report.md and exits 1 when
anything is wrong. Standard library only. Usage:
    python scripts/health_check.py [--no-network]
"""
import csv
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

HOUR = 3600
DAY = 24 * HOUR
NOW = time.time()

# File -> (max age, schedule). Age is the last commit that changed the file on main,
# so only files whose content changes on every run (timestamps, new games) get a limit.
FRESH = {
    # Nightly data, twice a day
    "data/predictions.csv": (36 * HOUR, "nightly"),
    "data/team_power.csv": (36 * HOUR, "nightly"),
    "data/sim_data.json": (36 * HOUR, "nightly"),
    "data/odds.csv": (36 * HOUR, "nightly"),
    "data/live_values.csv": (36 * HOUR, "nightly"),
    "data/contract_value.csv": (3 * DAY, "nightly"),
    "data/trade_values.csv": (3 * DAY, "nightly"),
    "data/team_summary.csv": (3 * DAY, "nightly"),
    "data/transactions.csv": (5 * DAY, "nightly (quiet days happen)"),
    # Gemini files, written by the nightly job
    "data/daily_recap.json": (2 * DAY, "nightly, Gemini"),
    "data/video_intel.json": (2 * DAY, "nightly, Gemini"),
    "data/edge_notes.json": (2 * DAY, "nightly, Gemini"),
    "data/model_audit.json": (2 * DAY, "nightly"),
    # Recap Mon/Wed/Fri on the 2am ET run (Fri to Mon is the longest gap)
    "data/recap.csv": (4 * DAY, "Mon/Wed/Fri recap"),
    # Hourly 21:00-03:00 UTC
    "data/injury_alerts.json": (30 * HOUR, "hourly injury watch"),
    # Injury history for the ML dataset, hourly on game days, committed only when the list changes
    "pipeline/data/injury_history.csv": (3 * DAY, "injury log, on change"),
    # Sunday digest
    "data/weekly_digest.md": (8 * DAY, "Sunday digest"),
    # Daily film room tagging (a quiet day with no new clips leaves the file as is)
    "data/film_room.json": (3 * DAY, "daily film room, Gemini"),
    # Trade rumors every two hours; commits only with new trade headlines
    "data/rumors.json": (3 * DAY, "trade rumors, every two hours"),
    # Monday sentiment (Gemini with search); one missed Monday is fine
    "data/sentiment_teams.csv": (15 * DAY, "Monday sentiment, Gemini"),
    # Monday weekly refresh (these change every week; the rest may not)
    "data/movers.csv": (9 * DAY, "Monday weekly"),
    "pipeline/data/advanced_2026_27.csv": (9 * DAY, "Monday weekly"),
    "data/player_styles.csv": (7 * DAY, "nightly 2am ET (ESPN play-by-play), Monday backup; no change on days without games"),
    "data/team_styles.csv": (7 * DAY, "nightly 2am ET (ESPN play-by-play), Monday backup; no change on days without games"),
    "data/team_styles_league.csv": (7 * DAY, "nightly 2am ET (ESPN play-by-play), Monday backup; no change on days without games"),
    "pipeline/data/pbp/2026-27/index.csv": (9 * DAY, "Monday weekly (ESPN play-by-play)"),
}

# Minimum data rows for files that have one row per team.
MIN_ROWS = {"data/team_power.csv": 30, "data/team_summary.csv": 30, "data/team_cap.csv": 30,
            "data/trade_values.csv": 300, "data/contract_value.csv": 300}

# Scheduled workflows: file -> max hours since the last successful run on main (scheduled or manual).
WORKFLOWS = {"nightly-data.yml": 30, "injury-watch.yml": 30, "injury-log.yml": 30,
             "weekly-data.yml": 8 * 24, "weekly-digest.yml": 8 * 24,
             "film-room.yml": 30, "sentiment.yml": 8 * 24,
             "rumors.yml": 8, "deploy-site.yml": 30}

SITE = "https://sreekeyyunni.github.io/nba-ledger-se/"
WORKER = "https://nba-gm-proxy.sreekar-e.workers.dev"


def age_text(sec):
    return f"{sec / HOUR:.0f}h" if sec < 2 * DAY else f"{sec / DAY:.1f} days"


def last_commit(path):
    out = subprocess.run(["git", "log", "-1", "--format=%ct", "--", path],
                         capture_output=True, text=True).stdout.strip()
    return int(out) if out else None


def check_file(path):
    """Return a problem string, or None."""
    if not os.path.exists(path):
        return "missing"
    if os.path.getsize(path) == 0:
        return "empty file"
    try:
        if path.endswith(".csv"):
            with open(path, newline="", encoding="utf-8") as f:
                rows = sum(1 for r in csv.reader(f) if any(c.strip() for c in r)) - 1
            if rows < MIN_ROWS.get(path, 1):
                return f"only {max(rows, 0)} data rows"
        elif path.endswith(".json"):
            with open(path, encoding="utf-8") as f:
                if not json.load(f):
                    return "empty JSON"
    except (ValueError, csv.Error, UnicodeDecodeError) as e:
        return f"can't be read ({e.__class__.__name__})"
    return None


def http(url, data=None, timeout=60):
    req = urllib.request.Request(url, data=data, headers={
        "User-Agent": "second-apron-health-check", "Content-Type": "application/json",
        "Origin": "https://sreekeyyunni.github.io",
        **({"Authorization": f"Bearer {os.environ['GITHUB_TOKEN']}"}
           if url.startswith("https://api.github.com") and os.environ.get("GITHUB_TOKEN") else {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, r.read()


def check_workflows(problems, lines):
    repo = os.environ.get("GITHUB_REPOSITORY", "sreekeyyunni/nba-ledger-se")
    for wf, max_h in WORKFLOWS.items():
        base = f"https://api.github.com/repos/{repo}/actions/workflows/{wf}/runs?branch=main&exclude_pull_requests=true&per_page=1"
        try:
            last = json.loads(http(base + "&status=completed")[1])["workflow_runs"]
            ok = json.loads(http(base + "&status=success")[1])["workflow_runs"]
        except Exception as e:
            if getattr(e, "code", None) == 404 and os.environ.get("GITHUB_EVENT_NAME") == "pull_request":
                lines.append(f"| `{wf}` | not on main yet (added by this pull request) | - |")
                continue
            problems.append(f"Workflow `{wf}`: couldn't read its runs ({e})")
            continue
        if not last and os.environ.get("GITHUB_EVENT_NAME") == "pull_request":
            lines.append(f"| `{wf}` | not on main yet (added by this pull request) | - |")
            continue
        if last and last[0]["conclusion"] != "success":
            problems.append(f"Workflow `{wf}`: last run on main ended `{last[0]['conclusion']}` "
                            f"([run]({last[0]['html_url']}))")
        if not ok:
            problems.append(f"Workflow `{wf}`: no successful run on main found")
            continue
        when = datetime.fromisoformat(ok[0]["updated_at"].replace("Z", "+00:00")).timestamp()
        if NOW - when > max_h * HOUR:
            problems.append(f"Workflow `{wf}`: last success was {age_text(NOW - when)} ago "
                            f"(expected within {age_text(max_h * HOUR)})")
        lines.append(f"| `{wf}` | {age_text(NOW - when)} ago | {last[0]['conclusion'] if last else '?'} |")


def check_site_and_worker(problems):
    try:
        code, body = http(SITE)
        if code != 200 or len(body) < 500:
            problems.append(f"Site: {SITE} returned {code}, {len(body)} bytes")
    except Exception as e:
        problems.append(f"Site: {SITE} didn't load ({e})")
    q = {"userPrompt": "In one sentence: is a $30M salary for a 20-point scorer fair?",
         "teamContext": "Health check. Team: Washington Wizards."}
    try:
        code, body = http(WORKER, json.dumps(q).encode(), timeout=90)
        reply = json.loads(body).get("reply", "")
        if code != 200 or len(reply) < 40 or reply.startswith("No "):
            problems.append(f"AI GM Worker: HTTP {code}, reply looks empty: {reply[:120]!r}")
    except urllib.error.HTTPError as e:
        # 503 with "limit" = the Worker's Gemini spend guard is doing its job (daily or monthly cap reached)
        body = e.read()
        if not (e.code == 503 and b'"limit"' in body):
            problems.append(f"AI GM Worker: HTTP {e.code} {body[:120]!r}")
    except Exception as e:
        problems.append(f"AI GM Worker: request failed ({e})")


ESPN_SCOREBOARD = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard"


def check_espn_live(problems):
    """live.html reads ESPN's public scoreboard and game summaries straight from the browser,
    so the feed must answer and keep allowing other sites (CORS)."""
    try:
        req = urllib.request.Request(ESPN_SCOREBOARD, headers={
            "Origin": "https://sreekeyyunni.github.io", "User-Agent": "second-apron-health-check"})
        with urllib.request.urlopen(req, timeout=30) as r:
            cors = r.headers.get("Access-Control-Allow-Origin", "")
            body = json.loads(r.read().decode())
        if "events" not in body:
            problems.append("Live games: ESPN scoreboard answered without an `events` list")
        if cors not in ("*", "https://sreekeyyunni.github.io"):
            problems.append(f"Live games: ESPN scoreboard no longer allows the site (CORS header {cors!r}), so live.html can't load")
    except Exception as e:
        problems.append(f"Live games: ESPN scoreboard didn't answer ({e})")


def check_ungraded(problems):
    """Recent games still not final after the morning run mean the grading run never happened."""
    from datetime import timedelta
    try:
        from zoneinfo import ZoneInfo
        now = datetime.now(ZoneInfo("America/New_York"))
    except Exception:
        now = datetime.now(timezone.utc) - timedelta(hours=5)
    today = now.date()
    # last night's games are graded by the morning run (backups until about 6:40am ET)
    cutoff = (today if now.hour >= 7 else today - timedelta(days=1)).isoformat()
    floor = (today - timedelta(days=4)).isoformat()   # older leftovers are postponed games, not a missed run
    try:
        with open("data/predictions.csv", newline="", encoding="utf-8") as f:
            stuck = [r for r in csv.DictReader(f)
                     if r.get("mode") == "live" and floor <= r.get("date", "") < cutoff and r.get("status") != "final"]
    except OSError:
        return
    if stuck:
        days = sorted({r["date"] for r in stuck})
        problems.append(f"Ungraded games: {len(stuck)} picks from {', '.join(days)} are still not final "
                        "(the morning Nightly data run didn't happen; run it by hand)")


def main():
    network = "--no-network" not in sys.argv
    problems, wf_lines = [], []

    files = sorted(set(FRESH) | {p for p in (f"data/{n}" for n in os.listdir("data"))
                                 if os.path.isfile(p) and p.endswith((".csv", ".json", ".md"))})
    file_lines = []
    for path in files:
        bad = check_file(path)
        ts = last_commit(path)
        age = NOW - ts if ts else None
        limit, sched = FRESH.get(path, (None, "no age limit"))
        if bad:
            problems.append(f"`{path}`: {bad}")
        elif limit and age is not None and age > limit:
            problems.append(f"`{path}`: last updated {age_text(age)} ago "
                            f"(expected within {age_text(limit)}, {sched})")
        file_lines.append(f"| `{path}` | {sched} | {age_text(age) if age is not None else '?'} | "
                          f"{'⚠️' if bad or (limit and age and age > limit) else 'ok'} |")

    check_ungraded(problems)
    if network:
        check_workflows(problems, wf_lines)
        check_site_and_worker(problems)
        check_espn_live(problems)

    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    out = [f"Checked {stamp}.", ""]
    if problems:
        out += ["## Problems", ""] + [f"- {p}" for p in problems] + [""]
    else:
        out += ["All checks pass.", ""]
    if wf_lines:
        out += ["## Scheduled jobs", "", "| Workflow | Last success | Last run |", "|---|---|---|"] + wf_lines + [""]
    out += ["## Data files", "", "| File | Schedule | Last changed | |", "|---|---|---|---|"] + file_lines
    with open("health_report.md", "w", encoding="utf-8") as f:
        f.write("\n".join(out) + "\n")
    # what is broken (not the ages, which change every run), so the workflow only
    # comments on the issue when something new breaks
    keys = sorted({p.split(":")[0] for p in problems})
    with open("health_problems.txt", "w", encoding="utf-8") as f:
        f.write("\n".join(keys) + ("\n" if keys else ""))
    print("\n".join(out))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
