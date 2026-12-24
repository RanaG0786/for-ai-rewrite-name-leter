#!/usr/bin/env python3
"""The QA gate must FAIL on deliberately broken drawings, not only pass good ones."""
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import qa  # noqa: E402
from render import render  # noqa: E402

spec = json.loads((HERE / "specs" / "led_indicator.json").read_text(encoding="utf-8"))
good = render(spec)
assert not any(qa.check(good, spec).values()), "clean sheet must pass"

wire = re.search(r'<line class="wire" x1="(\d+)" y1="(\d+)"', good)
x, y = wire.groups()


def move_label(x_, y_):
    return re.sub(r'(<text class="label" )x="[\d.]+" y="[\d.]+"', rf'\g<1>x="{x_}" y="{y_}"', good, count=1)


sym = re.search(r'<g class="sym" id="Q1"><circle cx="([\d.]+)" cy="([\d.]+)"', good)
cases = {
    "text-wire": move_label(x, y),
    "text-symbol": move_label(*sym.groups()),
    "margin": move_label(1, 8),
    "connectivity": good.replace(wire.group(0), '<line class="wire" x1="3" y1="3"', 1),
}
cases["off-sheet symbol"] = good.replace(sym.group(0), '<g class="sym" id="Q1"><circle cx="2" cy="2"', 1)
for kind, svg in cases.items():
    key = "margin" if kind == "off-sheet symbol" else kind
    assert svg != good and qa.check(svg, spec)[key], f"QA missed an injected {kind} fault"
print(f"QA self-test: clean sheet passes, {len(cases)}/{len(cases)} injected faults caught")
