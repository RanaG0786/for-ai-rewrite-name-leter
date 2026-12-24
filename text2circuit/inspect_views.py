#!/usr/bin/env python3
"""Cut every sheet into numbered close-up views for the eye inspection in INSPECTION.md:
one view of the whole drawing, then one around every part. Output: sheets/review/views/."""
import json
import re
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from build import to_png  # noqa: E402
from render import render  # noqa: E402

out = HERE / "sheets" / "review" / "views"
shutil.rmtree(out, ignore_errors=True)
out.mkdir(parents=True)
number = 0
for path in sorted((HERE / "specs").glob("*.json")):
    spec = json.loads(path.read_text(encoding="utf-8"))
    svg = render(spec)
    cols, rows = spec["sheet"]
    boxes = [("whole", 0, 0, cols * 10, rows * 10, 1)]
    boxes += [(p["ref"], p["at"][0] * 10 - 180, p["at"][1] * 10 - 130, 360, 260, 2) for p in spec["parts"]]
    for name, x, y, w, h, zoom in boxes:
        number += 1
        view = re.sub(r'width="\d+" height="\d+" viewBox="[^"]*"',
                      f'width="{w * zoom}" height="{h * zoom}" viewBox="{x} {y} {w} {h}"', svg, count=1)
        (out / f"{number:02d}_{path.stem}_{name}.png").write_bytes(to_png(view))
print(f"{number} views in {out}")
