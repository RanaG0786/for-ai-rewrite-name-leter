#!/usr/bin/env python3
"""python3 text2circuit/build.py [spec.json ...]   -> sheets/<name>.svg/.png + QA.

With no arguments builds every spec in text2circuit/specs. Exit code 1 on any QA
violation, or if a spec with "source" differs from that netlist file."""
import ast
import json
import math
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import resvg_py  # noqa: E402

import fonts  # noqa: E402
import from_lab  # noqa: E402
import qa  # noqa: E402
import tidy  # noqa: E402
from render import MARGIN, render  # noqa: E402


def source_nets(path):
    """Read Component(ref, type, value, {pin: net}) calls from a netlist file."""
    nets = {}
    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        if isinstance(node, ast.Call) and getattr(node.func, "id", "") == "Component":
            ref, _, _, pins = [ast.literal_eval(a) for a in node.args]
            for pin, net in pins.items():
                nets.setdefault(net, set()).add(f"{ref}.{pin}")
    return nets


def parity(spec):
    want = source_nets(HERE / spec["source"])
    got = {n: set(p) for n, p in spec["nets"].items()}
    return [f"{n}: source {sorted(want.get(n, []))} != spec {sorted(got.get(n, []))}"
            for n in sorted(set(want) | set(got)) if want.get(n) != got.get(n)]


def lab_parity(name, spec):
    """A spec made from a lab circuit must still be what from_lab.py makes today."""
    want = dict(from_lab.specs()).get(name)
    return [] if want == spec else [f"specs/{name}.json is stale: run from_lab.py"]


def to_png(svg):
    return bytes(resvg_py.svg_to_bytes(svg_string=svg, skip_system_fonts=True,
                                       font_dirs=[str(fonts.FONT_DIR)]))


def review_tiles(svg, name, tile=(640, 440), zoom=2):
    """Zoomed crops of the drawing area: small faults are invisible on a whole sheet."""
    folder = HERE / "sheets" / "review"
    folder.mkdir(parents=True, exist_ok=True)
    for old in folder.glob(f"{name}_*.png"):
        old.unlink()
    width = int(re.search(r'width="(\d+)"', svg).group(1))
    height = float(re.search(r'<line class="frame" x1="20" y1="([\d.]+)"', svg).group(1))  # parts list top
    w, h = tile
    for r in range(math.ceil(height / h)):
        for c in range(math.ceil(width / w)):
            crop = re.sub(r'width="\d+" height="\d+" viewBox="[^"]*"',
                          f'width="{w * zoom}" height="{h * zoom}" viewBox="{c * w - MARGIN} {r * h - MARGIN} {w} {h}"', svg, count=1)
            (folder / f"{name}_r{r}c{c}.png").write_bytes(to_png(crop))


def main(paths):
    out = HERE / "sheets"
    out.mkdir(exist_ok=True)
    failed = 0
    for path in paths or sorted((HERE / "specs").glob("*.json")):
        path = Path(path)
        spec = json.loads(path.read_text(encoding="utf-8"))
        svg = render(spec)
        bad = qa.check(svg, spec)
        bad.update(tidy.check(svg))
        if spec.get("large"):                # many stages: plain crossings (no dot) and grounds at
            bad.pop("crossing")              # different heights are normal drafting
            bad.pop("uneven-grounds")
        if "lab" in spec:
            bad["lab-parity"] = lab_parity(path.stem, spec)
        if "source" in spec:
            bad["source-parity"] = parity(spec)
        (out / f"{path.stem}.svg").write_text(svg, encoding="utf-8")
        (out / f"{path.stem}.png").write_bytes(to_png(svg))
        review_tiles(svg, path.stem)
        total = sum(map(len, bad.values()))
        failed += bool(total)
        print(f"{path.stem}: {'PASS' if not total else 'FAIL'}  " +
              "  ".join(f"{k}={len(v)}" for k, v in bad.items()))
        for kind, items in bad.items():
            for item in items[:8]:
                print(f"    [{kind}] {item}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
