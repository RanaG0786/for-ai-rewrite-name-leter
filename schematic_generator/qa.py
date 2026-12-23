"""Automated PNG and SVG visual QA checks."""
from pathlib import Path
from typing import Dict, Any
import numpy as np
from PIL import Image


def check_png(png_path, min_ink_ratio=0.005, max_ink_ratio=0.45) -> Dict[str, Any]:
    """Verify rendered PNG is not blank, has white corners, and has readable ink."""
    p = Path(png_path)
    if not p.exists():
        return {"ok": False, "path": str(p), "error": "PNG file missing"}

    im = Image.open(p).convert("RGB")
    arr = np.array(im)
    h, w, _ = arr.shape
    corners = [
        tuple(int(v) for v in arr[y, x])
        for (y, x) in [(0, 0), (0, w - 1), (h - 1, 0), (h - 1, w - 1)]
    ]
    corners_white = all(all(c >= 245 for c in rgb) for rgb in corners)
    ink_ratio = float(np.any(arr < 245, axis=2).mean())
    ok = corners_white and (min_ink_ratio <= ink_ratio <= max_ink_ratio)

    return {
        "ok": ok,
        "path": str(p),
        "size": f"{w}x{h}",
        "corners_white": corners_white,
        "ink_ratio": round(ink_ratio, 4),
    }
