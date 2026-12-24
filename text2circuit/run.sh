#!/bin/sh
# One command from a fresh clone: ./text2circuit/run.sh   (add "serve" for the web editor)
set -e
cd "$(dirname "$0")"
[ -x .venv/bin/python ] || python3 -m venv .venv
.venv/bin/python -m pip install -q -r requirements.txt
.venv/bin/python test_qa.py
.venv/bin/python build.py
[ "$1" != serve ] || exec .venv/bin/python server.py
