"""
balldontlie client, shared by the pipeline scripts. The site pays for the NBA ALL-STAR tier
($9.99 a month, since Dec 15, 2026): 60 requests a minute, with teams, players, games
(free tier), plus game player stats (/v1/stats), active players and player injuries.
Season averages, advanced stats, lineups, box scores, standings, odds and contracts are
GOAT tier ($39.99) and are not used here.

The key comes from the BALLDONTLIE_API_KEY environment variable (a GitHub Actions secret)
or the Mac's .env. It goes to curl on stdin, so it never appears in a command line, a log
line or an error message. Never print it.

    python bdl.py check    # which endpoints the key opens (status codes only)
"""
import json
import os
import subprocess
import sys
import time
from pathlib import Path

BASE = "https://api.balldontlie.io"
PACE_S = 1.1          # 60 requests a minute on ALL-STAR; stay just under it
_last = [0.0]

# balldontlie abbreviations that differ from the site's (Basketball Reference style) codes
CODES = {"BKN": "BRK", "CHA": "CHO", "PHX": "PHO"}


def key():
    """The API key, or None. Never print the return value."""
    if os.environ.get("BALLDONTLIE_API_KEY", "").strip():
        return os.environ["BALLDONTLIE_API_KEY"].strip()
    for env in (Path(".env"), Path(__file__).parent / ".env"):
        if env.exists():
            for line in env.read_text().splitlines():
                if line.startswith("BALLDONTLIE_API_KEY="):
                    return line.split("=", 1)[1].strip() or None
    return None


def team(code):
    return CODES.get(code, code)


def _curl(url, api_key):
    """(HTTP status, body). The key is read by curl from stdin (-H @-)."""
    wait = _last[0] + PACE_S - time.time()
    if wait > 0:
        time.sleep(wait)
    _last[0] = time.time()
    out = subprocess.run(["curl", "-sS", "-m", "30", "-w", "\n%{http_code}", "-H", "@-", url],
                         input=f"Authorization: {api_key}\n", capture_output=True, text=True)
    if out.returncode:
        raise RuntimeError(f"balldontlie request failed (curl exit {out.returncode})")
    body, _, code = out.stdout.rpartition("\n")
    return int(code or 0), body


def get(path, api_key=None, **params):
    """GET one page as JSON. Retries rate limits and server errors; raises on 401/403/404."""
    from urllib.parse import urlencode
    api_key = api_key or key()
    if not api_key:
        raise RuntimeError("no BALLDONTLIE_API_KEY")
    pairs = []
    for k, v in params.items():
        if isinstance(v, (list, tuple)):
            pairs += [(f"{k}[]", x) for x in v]
        elif v is not None:
            pairs.append((k, v))
    url = f"{BASE}{path}" + ("?" + urlencode(pairs) if pairs else "")
    for attempt in range(4):
        status, body = _curl(url, api_key)
        if status == 200:
            return json.loads(body)
        if status in (429, 500, 502, 503, 504):
            time.sleep(15 * (attempt + 1))
            continue
        raise RuntimeError(f"balldontlie {path} answered HTTP {status}")
    raise RuntimeError(f"balldontlie {path} still failing after retries (HTTP {status})")


def get_all(path, api_key=None, max_pages=500, **params):
    """Every row of a cursor-paged endpoint (100 a page)."""
    rows, cursor = [], None
    for _ in range(max_pages):
        data = get(path, api_key, per_page=100, cursor=cursor, **params)
        rows += data.get("data", [])
        cursor = (data.get("meta") or {}).get("next_cursor")
        if not cursor:
            break
    return rows


# endpoint -> tier that should open it
CHECKS = [("/v1/teams", "Free"), ("/v1/games?per_page=1", "Free"), ("/v1/stats?per_page=1", "ALL-STAR"),
          ("/v1/players/active?per_page=1", "ALL-STAR"), ("/v1/player_injuries?per_page=1", "ALL-STAR"),
          ("/v1/box_scores?date=2026-12-01", "GOAT")]


def check():
    """Print which endpoints the key opens. Status codes only, never the key. Exit 1 without a key."""
    api_key = key()
    gh = os.environ.get("GITHUB_ACTIONS") == "true"
    if not api_key:
        msg = "BALLDONTLIE_API_KEY is not set (repo secret BALLDONTLIE2, Settings > Secrets and variables > Actions)"
        print(f"::error::{msg}" if gh else msg)
        return 1
    results = []
    for path, tier in CHECKS:
        status, _ = _curl(BASE + path, api_key)
        results.append(f"{path.split('?')[0]} ({tier}): HTTP {status}")
    opened = {tier for (path, tier), r in zip(CHECKS, results) if r.endswith("200")}
    plan = "GOAT or higher" if "GOAT" in opened else "ALL-STAR" if "ALL-STAR" in opened else "Free" if opened else "none (key rejected)"
    line = f"balldontlie key works; plan looks like {plan}. " + "; ".join(results)
    print(f"::notice title=balldontlie tier::{line}" if gh else line)
    return 0 if opened else 1


if __name__ == "__main__":
    if sys.argv[1:] == ["check"]:
        sys.exit(check())
    print(__doc__)
