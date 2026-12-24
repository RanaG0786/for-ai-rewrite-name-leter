"""Move parts of a layout one or two grid cells at a time and keep what lowers the fault count.

  python autotune.py NAME [minutes]     # rewrites layouts/NAME.json

It only tidies positions. Parts, values and nets come from the lab circuit and cannot change.
"""
import json
import random
import sys
import time

import from_lab
import qa
import tidy
from render import render

WEIGHT = {"dogleg": 1, "crowded-dots": 1, "crossing": 1, "uneven-grounds": 1}


def score(layout, circuits):
    """(weighted faults, total wire length). Real faults cost 10, cosmetic ones 1."""
    try:
        spec = from_lab.build(json.loads(json.dumps(layout)), circuits)
        svg = render(spec)
    except (ValueError, KeyError):
        return (10 ** 9, 0)
    bad = qa.check(svg, spec)
    bad.update(tidy.check(svg))
    if spec.get("large"):
        bad.pop("crossing")
        bad.pop("uneven-grounds")
    length = svg.count('class="wire"')
    return (sum(WEIGHT.get(k, 10) * len(v) for k, v in bad.items()), length)


def main(name, minutes=3.0):
    path = from_lab.HERE / "layouts" / f"{name}.json"
    layout = json.loads(path.read_text(encoding="utf-8"))
    circuits = json.loads((from_lab.HERE / "lab_circuits.json").read_text(encoding="utf-8"))
    best = score(layout, circuits)
    rng, end, refs = random.Random(), time.time() + 60 * minutes, list(layout["at"])
    while time.time() < end and best[0]:
        trial = json.loads(json.dumps(layout))
        for ref in rng.sample(refs, rng.choice((1, 1, 1, 2))):
            axis, step = rng.choice((0, 1)), rng.choice((-4, -2, -1, 1, 2, 4))
            trial["at"][ref][axis] += step
            if ref.startswith("R") and rng.random() < 0.15:          # a resistor may also turn
                trial["at"][ref] = trial["at"][ref][:2] + [rng.choice((0, 90, 180, 270))]
        new = score(trial, circuits)
        if new <= best:
            if new < best:
                print(f"faults {new[0]}  wires {new[1]}", flush=True)
            layout, best = trial, new
    head = {k: v for k, v in layout.items() if k != "at"}
    body = json.dumps(head, ensure_ascii=False, indent=1)[:-2]
    at = ",\n  ".join(f"{json.dumps(k)}: {json.dumps(v)}" for k, v in layout["at"].items())
    path.write_text(f'{body},\n "at": {{\n  {at}\n }}\n}}\n', encoding="utf-8")
    print(name, "faults left:", best[0])


if __name__ == "__main__":
    main(sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else 3.0)
