#!/usr/bin/env bash
# One-command reproduce for circuit-draw service sheets (works from a fresh clone):
#   bash outputs/circuit_draw/run.sh
# Builds all three projects from examples/*.py-derived netlists, runs the collision,
# label-placement and drafting QA gates, and renders standalone PNGs.
# Exit 0 = all gates PASS.
set -euo pipefail
cd "$(dirname "$0")"

PY="${PYTHON:-}"
if [ -z "$PY" ]; then
  if python3 -c "import resvg" 2>/dev/null; then PY=python3
  elif [ -x ../../.venv/bin/python ] && ../../.venv/bin/python -c "import resvg" 2>/dev/null; then PY=../../.venv/bin/python
  else echo "ERROR: need python3 with resvg-py (pip install -r requirements.txt)" >&2; exit 1
  fi
fi

echo "== build (netlist verify + geometry round-trip + service sheet) =="
node build_projects.js

echo "== collisions (text/text, text/wire, text/symbol, margin) =="
"$PY" qa_collisions.py la4440.svg vshunt.svg amp1.svg

echo "== label placement (symbol art text, stacked labels, title clearance) =="
"$PY" qa_labels.py la4440.svg vshunt.svg amp1.svg

echo "== drafting (ortho, junctions, crossings, tether) =="
"$PY" qa_drafting.py la4440.svg vshunt.svg amp1.svg

echo "== render PNGs =="
"$PY" render_png.py la4440.svg -o la4440.png
"$PY" render_png.py vshunt.svg -o vshunt.png
"$PY" render_png.py amp1.svg -o amp1.png

echo "ALL GATES PASS"
