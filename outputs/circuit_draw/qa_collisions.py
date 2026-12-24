#!/usr/bin/env python3
"""Rendered-space collision QA for circuit-draw SVGs.

Implements the three collision classes + margins demanded by review:
  (a) text  vs text
  (b) text  vs wire   (class="wire" paths/rects/lines/circles + junction dots)
  (c) text  vs symbol (component <g transform=translate...> bounding boxes)
  (d) margin crop     (every text inside the viewBox minus --margin)

Geometry is taken from the RENDERED SVG (not the document), text metrics from
the same DejaVu fonts the PNG renderer uses, with an italic-slant safety factor.
A segment-vs-box test is used for wires (never bbox-vs-bbox, which false-flags
long wires). Clearance defaults to 1 px: near-contact counts as a hit.

Usage:
  qa_collisions.py FILE.svg [FILE2.svg ...] [--margin 8] [--clearance 1]
                    [--report out.md] [--json out.json]

Exit code 0 iff every file passes with zero violations in all classes.
"""
import argparse
import json
import math
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

SVG = "{http://www.w3.org/2000/svg}"

# ---------------------------------------------------------------- font metrics
_FONTS = {}


def _fonts(size):
    """Both DejaVu faces: the renderer substitutes Serif for Times New Roman,
    but Sans may be used elsewhere — measure both and take the max."""
    key = round(size, 1)
    if key not in _FONTS:
        from PIL import ImageFont
        faces = []
        try:
            import matplotlib.font_manager as fm
            ttf_dir = Path(fm.__file__).resolve().parent / "mpl-data" / "fonts" / "ttf"
            for name in ("DejaVuSans.ttf", "DejaVuSerif.ttf"):
                p = ttf_dir / name
                if p.exists():
                    faces.append(ImageFont.truetype(str(p), int(round(size))))
        except Exception:
            pass
        if not faces:
            faces = [ImageFont.load_default()]
        _FONTS[key] = faces
    return _FONTS[key]


def text_box(x, y, s, size, anchor, italic=True):
    """Conservative rendered box for one <text> (baseline at y)."""
    if not s:
        return None
    faces = _fonts(size)
    w = max(f.getlength(s) for f in faces)
    if italic:               # faux-italic slant used by the CSS class .label
        w += size * 0.30
    w *= 1.05                # 5% safety over measured width
    left = x - w / 2 if anchor == "middle" else (x - w if anchor == "end" else x)
    ascent = max(f.getmetrics()[0] for f in faces)
    descent = max(f.getmetrics()[1] for f in faces)
    top = y - ascent * 1.02
    bottom = y + descent * 1.05
    return (left, top, left + w, bottom)


def boxes_overlap(a, b, clr):
    return not (a[2] + clr <= b[0] or b[2] + clr <= a[0] or
                a[3] + clr <= b[1] or b[3] + clr <= a[1])


# ---------------------------------------------------------------- svg parsing
NUM = re.compile(r"[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?")
TF = re.compile(r"(translate|scale|rotate)\s*\(([^)]*)\)")


def parse_transform(s):
    """Return 2x3 affine (a,b,c,d,e,f): x' = a*x + c*y + e ; y' = b*x + d*y + f."""
    m = (1.0, 0.0, 0.0, 1.0, 0.0, 0.0)
    if not s:
        return m
    for kind, args in TF.findall(s):
        v = [float(n) for n in NUM.findall(args)]
        if kind == "translate":
            t = (1, 0, 0, 1, v[0], v[1] if len(v) > 1 else 0)
        elif kind == "scale":
            sx = v[0]
            sy = v[1] if len(v) > 1 else sx
            t = (sx, 0, 0, sy, 0, 0)
        else:  # rotate(a[, cx, cy]) — our renderer never uses cx/cy
            a = math.radians(v[0])
            ca, sa = math.cos(a), math.sin(a)
            t = (ca, sa, -sa, ca, 0, 0)
        m = mat_mul(m, t)
    return m


def mat_mul(m, n):
    a1, b1, c1, d1, e1, f1 = m
    a2, b2, c2, d2, e2, f2 = n
    return (a1 * a2 + c1 * b2, b1 * a2 + d1 * b2,
            a1 * c2 + c1 * d2, b1 * c2 + d1 * d2,
            a1 * e2 + c1 * f2 + e1, b1 * e2 + d1 * f2 + f1)


def apply(m, x, y):
    a, b, c, d, e, f = m
    return (a * x + c * y + e, b * x + d * y + f)


def path_points(d):
    """Flatten an M/L/H/V/Z-only path into a point list (absolute coords)."""
    toks = re.findall(r"[MLHVZmlhvzACQSTacqst]|" + NUM.pattern, d)
    pts, cur, start, cmd = [], (0.0, 0.0), (0.0, 0.0), None
    i = 0
    while i < len(toks):
        t = toks[i]
        if re.match(r"[A-Za-z]", t):
            cmd = t
            i += 1
            if cmd in "Zz":
                if pts and pts[-1] != start:
                    pts.append(start)
                cur = start
            continue
        if cmd in "Mm":
            x, y = float(toks[i]), float(toks[i + 1]); i += 2
            if cmd == "m":
                x, y = cur[0] + x, cur[1] + y
            cur = (x, y); start = cur; pts.append(cur)
            cmd = "L" if cmd == "M" else "l"
        elif cmd in "Ll":
            x, y = float(toks[i]), float(toks[i + 1]); i += 2
            if cmd == "l":
                x, y = cur[0] + x, cur[1] + y
            cur = (x, y); pts.append(cur)
        elif cmd in "Hh":
            x = float(toks[i]); i += 1
            if cmd == "h":
                x = cur[0] + x
            cur = (x, cur[1]); pts.append(cur)
        elif cmd in "Vv":
            y = float(toks[i]); i += 1
            if cmd == "v":
                y = cur[1] + y
            cur = (cur[0], y); pts.append(cur)
        elif cmd in "Aa":
            rx, ry, _rot, _laf, _sf, x, y = (float(v) for v in toks[i:i + 7]); i += 7
            if cmd == "a":
                x, y = cur[0] + x, cur[1] + y
            # conservative arc bbox: endpoints + chord midpoint +- bulge
            mx, my = (cur[0] + x) / 2, (cur[1] + y) / 2
            pts.append((mx - max(rx, ry), my))
            pts.append((mx + max(rx, ry), my))
            pts.append((mx, my - max(rx, ry)))
            pts.append((mx, my + max(rx, ry)))
            cur = (x, y); pts.append(cur)
        elif cmd in "Cc":
            x1, y1, x2, y2, x, y = (float(v) for v in toks[i:i + 6]); i += 6
            if cmd == "c":
                x1, y1 = cur[0] + x1, cur[1] + y1
                x2, y2 = cur[0] + x2, cur[1] + y2
                x, y = cur[0] + x, cur[1] + y
            pts.append((x1, y1)); pts.append((x2, y2))
            cur = (x, y); pts.append(cur)
        elif cmd in "QqTtSs":
            n = 4 if cmd in "QqTt" else 6
            vals = [float(v) for v in toks[i:i + n]]; i += n
            cur = (vals[-2], vals[-1]); pts.append(cur)
        else:
            i += 1  # unsupported command: skip its numbers
    return pts


def local_bbox(el):
    """Bounding box of an element's own drawing content in its LOCAL coords."""
    xs, ys = [], []
    tag = el.tag.replace(SVG, "")
    g = lambda k: el.get(k)

    def put(x, y):
        xs.append(x); ys.append(y)

    def pts_of(s):
        n = [float(v) for v in NUM.findall(s or "")]
        return list(zip(n[0::2], n[1::2]))

    if tag == "path":
        for x, y in path_points(g("d") or ""):
            put(x, y)
    elif tag in ("rect",):
        x, y = float(g("x") or 0), float(g("y") or 0)
        w, h = float(g("width") or 0), float(g("height") or 0)
        for p in ((x, y), (x + w, y), (x, y + h), (x + w, y + h)):
            put(*p)
    elif tag == "circle":
        cx, cy = float(g("cx") or 0), float(g("cy") or 0)
        r = float(g("r") or 0)
        for p in ((cx - r, cy - r), (cx + r, cy + r)):
            put(*p)
    elif tag == "ellipse":
        cx, cy = float(g("cx") or 0), float(g("cy") or 0)
        rx, ry = float(g("rx") or 0), float(g("ry") or 0)
        for p in ((cx - rx, cy - ry), (cx + rx, cy + ry)):
            put(*p)
    elif tag == "line":
        put(float(g("x1") or 0), float(g("y1") or 0))
        put(float(g("x2") or 0), float(g("y2") or 0))
    elif tag in ("polyline", "polygon"):
        for x, y in pts_of(g("points")):
            put(x, y)
    elif tag == "text":
        x, y = float(g("x") or 0), float(g("y") or 0)
        size = float(g("font-size") or 10)
        s = "".join(el.itertext())
        b = text_box(x, y, s, size, g("text-anchor") or "start", italic=False)
        if b:
            put(b[0], b[1]); put(b[2], b[3])
        else:
            put(x, y)
    if not xs:
        return None
    return (min(xs), min(ys), max(xs), max(ys))


def combine_bbox(el, m, out):
    """Walk subtree accumulating world-space bbox into out=[x0,y0,x1,y1]."""
    tag = el.tag.replace(SVG, "")
    if tag == "g":
        m2 = mat_mul(m, parse_transform(el.get("transform")))
        for c in el:
            combine_bbox(c, m2, out)
        return
    if tag in ("defs", "style", "title", "marker"):
        return
    lb = local_bbox(el)
    if lb is None:
        return
    for px, py in ((lb[0], lb[1]), (lb[2], lb[1]), (lb[0], lb[3]), (lb[2], lb[3])):
        wx, wy = apply(m, px, py)
        out[0] = min(out[0], wx); out[1] = min(out[1], wy)
        out[2] = max(out[2], wx); out[3] = max(out[3], wy)


def segs_of_path(d):
    pts = path_points(d)
    return list(zip(pts[:-1], pts[1:]))


def rect_segs(x, y, w, h):
    c = [(x, y), (x + w, y), (x + w, y + h), (x, y + h)]
    return list(zip(c, c[1:] + c[:1]))


def seg_box_distance(seg, box):
    """Min distance from segment to axis-aligned box (0 if intersecting)."""
    (x1, y1), (x2, y2) = seg
    bx0, by0, bx1, by1 = box

    def clamp(v, lo, hi):
        return max(lo, min(hi, v))

    # sample-based is fragile; use exact: distance = 0 if either endpoint in box
    # or segment intersects any of the 4 box edges, else min of endpoint-box dists
    def pt_box(px, py):
        dx = max(bx0 - px, 0, px - bx1)
        dy = max(by0 - py, 0, py - by1)
        return math.hypot(dx, dy)

    def seg_seg(p, q, r, s):
        def cross(o, a, b):
            return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
        d1, d2 = cross(r, s, p), cross(r, s, q)
        d3, d4 = cross(p, q, r), cross(p, q, s)
        if ((d1 > 0) != (d2 > 0)) and ((d3 > 0) != (d4 > 0)):
            return 0.0
        return min(pt_box(*p), pt_box(*q), pt_box(*r), pt_box(*s)) if False else None

    corners = [(bx0, by0), (bx1, by0), (bx1, by1), (bx0, by1)]
    # endpoint inside box?
    for px, py in ((x1, y1), (x2, y2)):
        if bx0 <= px <= bx1 and by0 <= py <= by1:
            return 0.0
    # segment vs each edge
    best = float("inf")
    for i in range(4):
        r, s = corners[i], corners[(i + 1) % 4]
        d1 = (x2 - x1) * (s[1] - r[1]) - (y2 - y1) * (s[0] - r[0])
        if abs(d1) < 1e-12:
            continue
        t = ((r[0] - x1) * (s[1] - r[1]) - (r[1] - y1) * (s[0] - r[0])) / d1
        u = ((r[0] - x1) * (y2 - y1) - (r[1] - y1) * (x2 - x1)) / d1
        if 0 <= t <= 1 and 0 <= u <= 1:
            return 0.0
    # else: endpoint-to-box distances (segment is straight, box convex => min at ends)
    return min(pt_box(x1, y1), pt_box(x2, y2))


# ---------------------------------------------------------------- analysis
def analyze(svg_path, margin=8.0, clearance=1.0):
    tree = ET.parse(svg_path)
    root = tree.getroot()
    vb = [float(v) for v in (root.get("viewBox") or "0 0 100 100").split()]
    vx, vy, vw, vh = vb

    # stroke width from CSS (default from renderer style)
    stroke = 3.2
    style_el = root.find(f"{SVG}style")
    if style_el is not None and style_el.text:
        m = re.search(r"\.wire\s*\{[^}]*stroke-width:\s*([\d.]+)", style_el.text)
        if m:
            stroke = float(m.group(1))

    texts, wires, symbols = [], [], []

    def walk(el, m, in_symbol):
        tag = el.tag.replace(SVG, "")
        if tag == "g":
            tr = el.get("transform") or ""
            is_sym = in_symbol or "translate(" in tr
            m2 = mat_mul(m, parse_transform(tr))
            for c in el:
                walk(c, m2, is_sym)
            return
        if tag == "text" and not in_symbol:
            x, y = float(el.get("x") or 0), float(el.get("y") or 0)
            wx, wy = apply(m, x, y)
            s = "".join(el.itertext())
            size = float(el.get("font-size") or 30)
            anchor = el.get("text-anchor") or "start"
            b = text_box(wx, wy, s, size, anchor)
            if b:
                texts.append({"s": s, "box": b, "x": wx, "y": wy, "size": size})
            return
        cls = (el.get("class") or "")
        if "wire" in cls.split() or (tag == "circle" and not in_symbol and "fill" in el.attrib):
            # wire-like geometry (junction dots are classless filled circles)
            if tag == "path":
                for seg in segs_of_path(el.get("d") or ""):
                    wires.append((apply(m, *seg[0]), apply(m, *seg[1])))
            elif tag == "rect":
                x, y = float(el.get("x") or 0), float(el.get("y") or 0)
                w, h = float(el.get("width") or 0), float(el.get("height") or 0)
                for a, b2 in rect_segs(x, y, w, h):
                    wires.append((apply(m, *a), apply(m, *b2)))
            elif tag == "line":
                wires.append((apply(m, float(el.get("x1") or 0), float(el.get("y1") or 0)),
                              apply(m, float(el.get("x2") or 0), float(el.get("y2") or 0))))
            elif tag == "circle":
                cx, cy = float(el.get("cx") or 0), float(el.get("cy") or 0)
                r = float(el.get("r") or 0)
                for a, b2 in rect_segs(cx - r, cy - r, 2 * r, 2 * r):
                    wires.append((apply(m, *a), apply(m, *b2)))
            elif tag in ("polyline", "polygon"):
                n = [float(v) for v in NUM.findall(el.get("points") or "")]
                pts = [apply(m, x, y) for x, y in zip(n[0::2], n[1::2])]
                wires.extend(zip(pts[:-1], pts[1:]))
            return
        if tag == "g" and in_symbol:
            return

    # symbol bboxes: top-level translate groups
    for child in root:
        tag = child.tag.replace(SVG, "")
        if tag == "g" and "translate(" in (child.get("transform") or ""):
            out = [math.inf, math.inf, -math.inf, -math.inf]
            combine_bbox(child, (1.0, 0.0, 0.0, 1.0, 0.0, 0.0), out)
            if out[0] <= out[2]:
                symbols.append(tuple(out))
        elif tag == "g":
            walk(child, (1, 0, 0, 1, 0, 0), False)

    # top-level texts & stray geometry not already handled
    for child in root:
        tag = child.tag.replace(SVG, "")
        if tag == "text":
            x, y = float(child.get("x") or 0), float(child.get("y") or 0)
            s = "".join(child.itertext())
            size = float(child.get("font-size") or 30)
            anchor = child.get("text-anchor") or "start"
            b = text_box(x, y, s, size, anchor)
            if b:
                texts.append({"s": s, "box": b, "x": x, "y": y, "size": size})
        elif tag in ("path", "rect", "line", "circle", "polyline", "polygon"):
            walk(child, (1, 0, 0, 1, 0, 0), False)

    viol = {"a_text_text": [], "b_text_wire": [], "c_text_symbol": [], "d_margin": []}
    half = stroke / 2 + clearance      # inflate wires from centerline
    sym_infl = 3.0 + clearance         # art stroke half + clearance

    for i in range(len(texts)):
        for j in range(i + 1, len(texts)):
            if boxes_overlap(texts[i]["box"], texts[j]["box"], clearance):
                viol["a_text_text"].append(f'"{texts[i]["s"]}" @({texts[i]["x"]:.0f},{texts[i]["y"]:.0f})'
                                           f' X "{texts[j]["s"]}" @({texts[j]["x"]:.0f},{texts[j]["y"]:.0f})')

    for t in texts:
        b = t["box"]
        for (p, q) in wires:
            infl = (b[0] - half, b[1] - half, b[2] + half, b[3] + half)
            if seg_box_distance((p, q), infl) <= 0:
                viol["b_text_wire"].append(
                    f'"{t["s"]}" @({t["x"]:.0f},{t["y"]:.0f}) touches wire ({p[0]:.0f},{p[1]:.0f})-({q[0]:.0f},{q[1]:.0f})')
                break
        for sb in symbols:
            infl = (sb[0] - sym_infl, sb[1] - sym_infl, sb[2] + sym_infl, sb[3] + sym_infl)
            if boxes_overlap(b, infl, clearance):
                viol["c_text_symbol"].append(
                    f'"{t["s"]}" @({t["x"]:.0f},{t["y"]:.0f}) overlaps symbol bbox '
                    f'[{sb[0]:.0f},{sb[1]:.0f}..{sb[2]:.0f},{sb[3]:.0f}]')
                break
        if b[0] < vx + margin or b[1] < vy + margin or b[2] > vx + vw - margin or b[3] > vy + vh - margin:
            viol["d_margin"].append(
                f'"{t["s"]}" @({t["x"]:.0f},{t["y"]:.0f}) box '
                f'[{b[0]:.0f},{b[1]:.0f}..{b[2]:.0f},{b[3]:.0f}] outside margin of viewBox '
                f'[{vx:.0f},{vy:.0f}..{vx+vw:.0f},{vy+vh:.0f}]')

    return {"file": str(svg_path), "viewBox": vb, "texts": len(texts),
            "wires": len(wires), "symbols": len(symbols),
            "counts": {k: len(v) for k, v in viol.items()},
            "violations": viol,
            "items": {"texts": texts, "wires": wires, "symbols": symbols,
                      "stroke": stroke, "clearance": clearance, "margin": margin}}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("files", nargs="+")
    ap.add_argument("--margin", type=float, default=8.0)
    ap.add_argument("--clearance", type=float, default=1.0)
    ap.add_argument("--report", default=None)
    ap.add_argument("--json", dest="json_out", default=None)
    args = ap.parse_args()

    results = [analyze(f, args.margin, args.clearance) for f in args.files]
    lines = ["# QA collision report (rendered-space)", ""]
    total_bad = 0
    for r in results:
        c = r["counts"]
        bad = sum(c.values())
        total_bad += bad
        status = "PASS" if bad == 0 else "FAIL"
        lines.append(f'## {Path(r["file"]).name} — {status}')
        lines.append(f'texts={r["texts"]} wire-segments={r["wires"]} symbol-bboxes={r["symbols"]}')
        lines.append(f'(a) text-text: {c["a_text_text"]}  (b) text-wire: {c["b_text_wire"]}  '
                     f'(c) text-symbol: {c["c_text_symbol"]}  (d) margin: {c["d_margin"]}')
        for cls, items in r["violations"].items():
            for it in items:
                lines.append(f'  [{cls[0]}] {it}')
        lines.append("")
    verdict = "PASS — zero collisions in all four checks" if total_bad == 0 else f"FAIL — {total_bad} violations"
    lines.append(f"**Overall: {verdict}**")
    print("\n".join(lines))
    if args.report:
        Path(args.report).write_text("\n".join(lines) + "\n")
    if args.json_out:
        Path(args.json_out).write_text(json.dumps(results, indent=1))
    sys.exit(0 if total_bad == 0 else 1)


if __name__ == "__main__":
    main()
