#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/.."
python3 scripts/parse-indive-world.py --out data/indive-world/sites.json "$@"
node scripts/merge-indive-world.mjs
