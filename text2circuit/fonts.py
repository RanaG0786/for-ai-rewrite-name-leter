"""Text metrics. The SVG pins every string with textLength, so the measured width
is the width any viewer renders."""
from pathlib import Path

import matplotlib
from PIL import ImageFont

FONT_DIR = Path(matplotlib.get_data_path()) / "fonts" / "ttf"
ASCENT, DESCENT = 0.93, 0.24
_cache = {}


def width(text, size, bold=False):
    key = (size, bold)
    if key not in _cache:
        name = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
        _cache[key] = ImageFont.truetype(str(FONT_DIR / name), size)
    return _cache[key].getlength(text)


def box(x, y, w, size, anchor="start"):
    x0 = x - (w / 2 if anchor == "middle" else w if anchor == "end" else 0)
    return (x0, y - ASCENT * size, x0 + w, y + DESCENT * size)
