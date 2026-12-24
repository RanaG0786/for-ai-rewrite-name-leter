#!/usr/bin/env python3
"""Build ONE comparison image of every component icon:
  - Circuit Draw app library (50 symbols, exported headlessly by
    projects/export_component_lib.js using the app's own renderPreview)
  - schemdraw elements actually used by the OLD chats' build scripts
    (grep of outputs/rev_*, build_*.py, examples/* -> elm.* usage)

Output: outputs/circuit_draw/component_comparison.{svg,png}
Run:    .venv/bin/python outputs/circuit_draw/build_component_comparison.py
"""
import json
import re
from pathlib import Path

from resvg_py import svg_to_bytes
import matplotlib.font_manager as fm
import PIL.Image
import io

ROOT = Path(__file__).resolve().parents[2]
# vendored copy first (works from a fresh clone), dev-tree export second
LIB_CANDIDATES = [Path(__file__).resolve().parent / "component_lib.json",
                  ROOT / "tools" / "circuit-draw" / "projects" / "component_lib.json"]
APP_LIB = next((p for p in LIB_CANDIDATES if p.exists()), LIB_CANDIDATES[0])
SD_DIR = Path("/tmp/sd_icons")
OUT = Path(__file__).resolve().parent

# usage counts of elm.* in the old-chat build scripts (grep -oh elm.X | sort | uniq -c)
OLD_COUNTS = {
    "Resistor": 23, "Opamp": 16, "Potentiometer": 15, "Capacitor": 14,
    "Ground": 10, "BjtNpn": 8, "Switch": 5, "Transformer": 4,
    "Speaker": 2, "Ic": 2,
}
OLD_ORDER = ["Resistor", "Capacitor", "Potentiometer", "Opamp", "BjtNpn",
             "Switch", "Transformer", "Speaker", "Ground", "Ic"]

W = 2400
MARGIN = 40
TILE_W, TILE_H = 310, 190
COLS = 7
GAP = 20


def esc(s):
    return (s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"))


def nest_svg(markup, x, y, w, h):
    """Re-root an <svg> fragment at (x,y) with size (w,h), keeping its viewBox."""
    m = re.search(r"<svg([^>]*)>", markup)
    if not m:
        raise ValueError("no <svg> tag")
    attrs = m.group(1)
    vb = re.search(r'viewBox="([^"]+)"', attrs)
    if not vb:
        raise ValueError("no viewBox")
    inner = markup[m.end(): markup.rfind("</svg>")]
    fontfix = (inner
               .replace("font-family='Times New Roman','SimSun',serif",
                        "font-family='DejaVu Serif'")
               .replace('font-family="Times New Roman,serif"',
                        'font-family="DejaVu Serif"')
               .replace('font-family="Helvetica,Arial,sans-serif"',
                        'font-family="DejaVu Sans"')
               .replace('font-family="Helvetica, Arial, sans-serif"',
                        'font-family="DejaVu Sans"')
               .replace("font-family=\"Helvetica\"",
                        "font-family=\"DejaVu Sans\"")
               # nested fragments lose the xlink declaration; SVG2 href works
               .replace("xlink:href=", "href="))
    return (f'<svg x="{x}" y="{y}" width="{w}" height="{h}" '
            f'viewBox="{vb.group(1)}" preserveAspectRatio="xMidYMid meet">{fontfix}</svg>')


def tile(x, y, svg_markup, name, sub, accent="#0b57d0"):
    parts = [
        f'<rect x="{x}" y="{y}" width="{TILE_W}" height="{TILE_H}" rx="10" '
        f'fill="#ffffff" stroke="#d0d7de" stroke-width="1.5"/>',
        nest_svg(svg_markup, x + 15, y + 8, TILE_W - 30, 118),
        f'<text x="{x + TILE_W/2}" y="{y + 150}" font-size="20" fill="#1a1a1a" '
        f'text-anchor="middle" font-family="DejaVu Sans">{esc(name)}</text>',
        f'<text x="{x + TILE_W/2}" y="{y + 174}" font-size="14" fill="#55606b" '
        f'text-anchor="middle" font-family="DejaVu Sans">{esc(sub)}</text>',
    ]
    return "\n".join(parts)


def main():
    app = json.loads(APP_LIB.read_text())
    by_cat = {}
    for c in app:
        by_cat.setdefault(c["category"], []).append(c)

    y = 0
    body = []

    # ---- header
    y = 62
    body.append(f'<text x="{MARGIN}" y="{y}" font-size="38" font-weight="bold" '
                f'fill="#111" font-family="DejaVu Sans">Component icon comparison — every symbol in one image</text>')
    y += 34
    body.append(f'<text x="{MARGIN}" y="{y}" font-size="20" fill="#55606b" '
                f'font-family="DejaVu Sans">Circuit Draw app library ({len(app)} symbols, rendered by the app itself) '
                f'· schemdraw elements used in the old chats ({len(OLD_ORDER)}) · built by build_component_comparison.py</text>')
    y += 26

    # ---- Section A: app library, grouped by category
    y += 46
    body.append(f'<rect x="{MARGIN}" y="{y - 34}" width="{W - 2*MARGIN}" height="44" rx="8" fill="#e8f0fe"/>')
    body.append(f'<text x="{MARGIN + 14}" y="{y - 4}" font-size="26" font-weight="bold" '
                f'fill="#0b57d0" font-family="DejaVu Sans">① Circuit Draw — current app library ({len(app)})</text>')
    y += 14

    cat_order = ["Transistors", "Passives", "Power and Ports", "Sources", "Small Signal",
                 "Switches", "Analog", "Analog Blocks", "Logic Gates", "Drawing"]
    for cat in cat_order:
        items = by_cat.get(cat, [])
        if not items:
            continue
        y += 40
        body.append(f'<text x="{MARGIN + 6}" y="{y}" font-size="23" font-weight="bold" '
                    f'fill="#123" font-family="DejaVu Sans">{esc(cat)} ({len(items)})</text>')
        y += 16
        col = 0
        row_y = y
        for i, c in enumerate(items):
            if col == COLS:
                col = 0
                row_y += TILE_H + GAP
            x = MARGIN + col * (TILE_W + GAP)
            sub = c["id"] + (f" · {len(c['pins'])} pins" if c["pins"] else " · no pins")
            body.append(tile(x, row_y, c["svg"], c["name"], sub))
            col += 1
        y = row_y + TILE_H

    # ---- Section B: old-chat schemdraw elements
    y += 60
    body.append(f'<rect x="{MARGIN}" y="{y - 34}" width="{W - 2*MARGIN}" height="44" rx="8" fill="#fef3e2"/>')
    body.append(f'<text x="{MARGIN + 14}" y="{y - 4}" font-size="26" font-weight="bold" '
                f'fill="#b45309" font-family="DejaVu Sans">② OLD chats — schemdraw elements actually used ({len(OLD_ORDER)})</text>')
    y += 14
    col = 0
    row_y = y + 16
    for i, name in enumerate(OLD_ORDER):
        if col == COLS:
            col = 0
            row_y += TILE_H + GAP
        markup = (SD_DIR / f"{name}.svg").read_text()
        x = MARGIN + col * (TILE_W + GAP)
        body.append(tile(x, row_y, markup, name,
                         f"elm.{name} · used ×{OLD_COUNTS[name]}"))
        col += 1
    y = row_y + TILE_H

    # ---- footer note
    y += 40
    body.append(f'<text x="{MARGIN}" y="{y}" font-size="18" fill="#55606b" font-family="DejaVu Sans">'
                f'app symbols: tools/circuit-draw/components.js (rendered via ComponentLib.renderPreview, jsdom) · '
                f'old-chat symbols: schemdraw 0.23 single-element drawings · comparison built 2026-12-23</text>')

    H = y + 40
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" '
           f'viewBox="0 0 {W} {H}" font-family="DejaVu Sans">'
           f'<rect width="{W}" height="{H}" fill="#ffffff"/>' +
           "\n".join(body) + "</svg>")

    svg_path = OUT / "component_comparison.svg"
    svg_path.write_text(svg)

    fd = str(Path(fm.__file__).resolve().parent / "mpl-data" / "fonts" / "ttf")
    png_bytes = svg_to_bytes(svg_string=svg, skip_system_fonts=True,
                             font_dirs=[fd], font_family="DejaVu Sans")
    img = PIL.Image.open(io.BytesIO(bytes(png_bytes))).convert("RGBA")
    bg = PIL.Image.new("RGB", img.size, "white")
    bg.paste(img, (0, 0), img)
    png_path = OUT / "component_comparison.png"
    bg.save(png_path)

    px = bg.load()
    Wp, Hp = bg.size
    corners = [px[3, 3], px[Wp - 4, 3], px[3, Hp - 4], px[Wp - 4, Hp - 4]]
    n_labels = len(re.findall(r"<text", svg))
    print(f"SVG {svg_path} ({svg_path.stat().st_size} bytes), {W}x{H}")
    print(f"PNG {png_path} ({png_path.stat().st_size} bytes), {Wp}x{Hp}")
    print(f"text elements: {n_labels} (expect 50 app + 10 old + headers)")
    print(f"corners: {corners}")
    assert all(c == (255, 255, 255) for c in corners), "corner not white"


if __name__ == "__main__":
    main()
