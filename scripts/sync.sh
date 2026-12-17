#!/usr/bin/env bash
# Copy the app's published files into this repo and apply the few site-only tweaks.
# Usage: scripts/sync.sh <folder holding the Contract Ledger artifact's files>
# The folder is the artifact's file layout: *.html, *.js (or js/*.js), data/*.csv and *.json, badges/*.svg (or img/badges/).
# Pages land in site/, scripts in site/js/, badges in site/img/badges/.
set -euo pipefail
src="${1:?usage: scripts/sync.sh <artifact files folder>}"
repo="$(cd "$(dirname "$0")/.." && pwd)"

site="$repo/site"
cp "$src"/*.html "$site"/
for f in "$src"/*.js "$src"/js/*.js; do [ -f "$f" ] && cp "$f" "$site/js/"; done
mkdir -p "$repo/data" "$site/img/badges"
cp "$src"/data/*.csv "$repo/data/"
cp "$src"/data/*.json "$repo/data/" 2>/dev/null || true
for f in "$src"/badges/*.svg "$src"/img/badges/*.svg; do [ -f "$f" ] && cp "$f" "$site/img/badges/"; done

# Share links in Be the GM point at the site, not the Claude artifact.
sed -i.bak 's#const PLAY_URL="https://claude.ai/artifact/[A-Za-z0-9]*"#const PLAY_URL="https://sreekeyyunni.github.io/nba-ledger-se/gm.html"#' "$site/gm.html"
rm -f "$site/gm.html.bak"

python3 "$repo/scripts/pwa.py"
python3 "$repo/scripts/movers.py" "$repo/data" || true
echo "Synced from $src. Review with: git -C \"$repo\" status"
