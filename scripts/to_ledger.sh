#!/usr/bin/env bash
# Build the Contract Ledger artifact's files from this repo (the repo is the source of truth).
# Usage: scripts/to_ledger.sh <out folder>
# Writes: <out>/contract-ledger.html (the artifact's main page, from index.html) plus the
# other pages, js/*.js, js/pages/*.js, js/vendor/*.js, data/*.csv, data/*.json and img/badges/*.svg (the site/ layout), with site-only tweaks undone.
set -euo pipefail
out="${1:?usage: scripts/to_ledger.sh <out folder>}"
repo="$(cd "$(dirname "$0")/.." && pwd)"
LEDGER_URL="https://claude.ai/artifact/N3ebKmu62fS6TdqjXyLyNX"
site="$repo/site"
mkdir -p "$out/data" "$out/js/pages" "$out/js/vendor" "$out/img/badges"

cp "$site"/*.html "$out/"
rm -f "$out/404.html"
cp "$site"/js/*.js "$out/js/"
cp "$site"/js/pages/*.js "$out/js/pages/"
cp "$site"/js/vendor/*.js "$out/js/vendor/"
rm -f "$out/index.html"
cp "$repo"/data/*.csv "$out/data/"
cp "$repo"/data/*.json "$out/data/" 2>/dev/null || true
cp "$site"/img/badges/*.svg "$out/img/badges/"

python3 - "$repo" "$out" "$LEDGER_URL" <<'PY'
import re, sys, pathlib
repo, out, url = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), sys.argv[3]
pwa = re.compile(r"<!--pwa-->.*?<!--/pwa-->", re.S)
# The artifact wraps its main page itself: drop the site's skeleton line and closing tags.
idx = (repo / "site" / "index.html").read_text().split("\n", 1)[1]
idx = re.sub(r"</body></html>\s*$", "", idx)
(out / "contract-ledger.html").write_text(idx)
for p in out.glob("*.html"):
    p.write_text(pwa.sub("", p.read_text()))
gm = out / "js" / "pages" / "gm-season.js"
gm.write_text(re.sub(r'const PLAY_URL="[^"]*"', f'const PLAY_URL="{url}"', gm.read_text()))
PY
echo "Built Ledger files in $out. Publish $out/contract-ledger.html with the rest as files."
