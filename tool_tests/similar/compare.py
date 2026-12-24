#!/usr/bin/env python3
"""One picture per circuit: our sheet beside each tool's output. Run with text2circuit/.venv."""
import base64
import struct
from pathlib import Path

import resvg_py

HERE = Path(__file__).resolve().parent
FONTS = HERE.parents[1] / "text2circuit"
import sys; sys.path.insert(0, str(FONTS))  # noqa: E402,E702
import fonts  # noqa: E402

W, H = 900, 720
for name in ("la4440", "vshunt", "led_indicator"):
    cells = [("ours (placed by hand)", FONTS / "sheets" / f"{name}.png")]
    cells += [(t, HERE / "results" / f"{t}_{name}.png") for t in ("skidl", "netlistsvg", "netlistdraw", "tscircuit", "weave")]
    body = f'<rect width="{W * 2}" height="{H * 3}" fill="#fff"/>'
    for i, (title, png) in enumerate(cells):
        x, y = i % 2 * W, i // 2 * H
        data = base64.b64encode(png.read_bytes()).decode()
        body += (f'<rect x="{x}" y="{y}" width="{W}" height="{H}" fill="none" stroke="#000" stroke-width="3"/>'
                 f'<text x="{x + 16}" y="{y + 34}" font-size="28" font-weight="bold" font-family="DejaVu Sans">{title}</text>'
                 f'<image x="{x + 10}" y="{y + 50}" width="{W - 20}" height="{H - 60}" href="data:image/png;base64,{data}"/>')
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{W * 2}" height="{H * 3}">{body}</svg>'
    (HERE / f"compare_{name}.png").write_bytes(bytes(resvg_py.svg_to_bytes(
        svg_string=svg, skip_system_fonts=True, font_dirs=[str(fonts.FONT_DIR)])))
