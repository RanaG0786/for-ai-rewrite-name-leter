#!/bin/sh
# One command from a fresh clone: ./text2circuit/manual/run.sh   (needs Python 3 and Node 18+)
set -e
cd "$(dirname "$0")"
[ -x ../.venv/bin/python ] || python3 -m venv ../.venv
../.venv/bin/python -m pip install -q -r ../requirements.txt -r requirements.txt
npm ci --silent
(cd ../../lab && npm ci --silent && node report.mjs 2>/dev/null)   # results for the block manuals
../.venv/bin/python vshunt_manual.py
../.venv/bin/python la4440_manual.py
../.venv/bin/python blocks_manual.py
