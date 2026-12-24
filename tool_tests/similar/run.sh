#!/usr/bin/env bash
# Run each tool on the same netlists. Third-party code is installed outside the repo (WORK) and
# runs with an empty environment. Needs: git, node 22, python 3.11.
set -u
HERE=$(cd "$(dirname "$0")" && pwd); WORK=${WORK:-/tmp/bench}; OUT=$HERE/results
mkdir -p "$WORK/h" "$OUT"; cd "$WORK"
E="env -i HOME=$WORK/h PATH=/usr/local/bin:/usr/bin:/bin"
[ -d weave ] || $E git clone -q --depth 1 https://github.com/senolgulgonul/weave
[ -d NetlistDraw ] || $E git clone -q --depth 1 https://github.com/flxkrlv/NetlistDraw
[ -d ks ] || $E git clone -q --depth 1 https://github.com/bdebyl/kicad-symbols ks
[ -d node_modules/netlistsvg ] || $E npm i --ignore-scripts --no-audit --no-fund netlistsvg elkjs @resvg/resvg-js
[ -f NetlistDraw/packages/cli/dist/main.js ] || (cd NetlistDraw && $E npm ci --ignore-scripts --no-audit --no-fund && $E npm run build:packages)
[ -d weave/cli/node_modules ] || (cd weave/cli && $E npm i --ignore-scripts --no-audit --no-fund)
[ -x py/bin/python ] || { $E python3 -m venv py && $E py/bin/pip -q install skidl; }
[ -d ts/node_modules/tscircuit ] || { mkdir -p ts && (cd ts && $E npm init -y && $E npm i --ignore-scripts --no-audit --no-fund tscircuit); }
$E py/bin/python "$HERE/gen.py" "$WORK/in" "$WORK/ks"
sed 's/elk.direction="DOWN"/elk.direction="RIGHT"/' node_modules/netlistsvg/lib/analog.svg > in/analog_right.svg
cp "$HERE/png.js" . ; cp "$HERE/ts.js" ts/
for n in la4440 vshunt led_indicator; do
  echo "== $n"
  $E node_modules/.bin/netlistsvg in/$n.yosys.json -o "$OUT/netlistsvg_$n.svg" --skin in/analog_right.svg 2>&1 | tail -3
  $E node NetlistDraw/packages/cli/dist/main.js in/$n.cir --engine auto -o "$OUT/netlistdraw_$n.svg" 2>&1 | tail -4
  $E node weave/cli/weave.js convert in/$n.cir in/$n.asc 2>&1 | tail -4
  $E node weave/cli/render_diff.js in/$n.cir in/$n.asc "$OUT/weave_$n.svg" 2>&1 | tail -3
  (cd in && SKIDL_HOME=. $E timeout 300 ../py/bin/python ${n}_skidl.py 2>&1 | grep -vi warning | tail -4
   f=$(ls -t ${n}*.svg 2>/dev/null | head -1); [ -n "$f" ] && cp "$f" "$OUT/skidl_$n.svg")
  (cd ts && $E timeout 300 node ts.js ../in/$n.tscircuit.els "$OUT/tscircuit_$n.svg" 2>&1 | tail -5)
  for f in "$OUT"/*_$n.svg; do $E node png.js "$f" "${f%.svg}.png" 2>&1 | tail -2; done
done
ls "$OUT"
