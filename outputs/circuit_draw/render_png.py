#!/usr/bin/env python3
"""Rasterize a circuit-draw SVG to a high-res white-background PNG.

Font substitution (proven recipe): the SVGs ask for Times New Roman/SimSun,
which do not exist in this sandbox — resvg is pointed at the bundled DejaVu
fonts and the family names are rewritten so labels actually render.

Usage: render_png.py FILE.svg [-o OUT.png] [--width 2200]
"""
import argparse
import io
from pathlib import Path

from resvg_py import svg_to_bytes
import matplotlib.font_manager as fm
import PIL.Image

FONT_DIR = Path(fm.__file__).resolve().parent / "mpl-data" / "fonts" / "ttf"

SUBS = [
    ("font-family:'Times New Roman','SimSun',serif", "font-family:'DejaVu Serif'"),
    ('font-family="Times New Roman,serif"', 'font-family="DejaVu Serif"'),
    ("font-family:'Times New Roman'", "font-family:'DejaVu Serif'"),
    ("font-family: 'Times New Roman'", "font-family: DejaVu Serif"),
    ("font-family='Helvetica,Arial,sans-serif'", "font-family='DejaVu Sans'"),
    ('font-family="Helvetica, Arial, sans-serif"', 'font-family="DejaVu Sans"'),
    ('font-family="Helvetica"', 'font-family="DejaVu Sans"'),
]


def render(svg_path, out_path, width=None):
    svg = Path(svg_path).read_text()
    for a, b in SUBS:
        svg = svg.replace(a, b)
    kw = {"skip_system_fonts": True, "font_dirs": [str(FONT_DIR)],
          "font_family": "DejaVu Serif"}
    if width:
        kw["width"] = width
    data = svg_to_bytes(svg_string=svg, **kw)
    img = PIL.Image.open(io.BytesIO(bytes(data))).convert("RGBA")
    bg = PIL.Image.new("RGB", img.size, "white")
    bg.paste(img, (0, 0), img)
    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    bg.save(out_path)
    # white-background check on corners
    px = bg.load()
    w, h = bg.size
    corners = [px[3, 3], px[w - 4, 3], px[3, h - 4], px[w - 4, h - 4]]
    print(f"{out_path}: {w}x{h} corners={corners}")
    return bg


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("svg")
    ap.add_argument("-o", "--out", default=None)
    ap.add_argument("--width", type=int, default=2200)
    a = ap.parse_args()
    out = a.out or str(Path(a.svg).with_suffix(".png"))
    render(a.svg, out, a.width)
