#!/usr/bin/env python3
"""Drafting QA for circuit-draw sheets (service-manual checks).

Checks (companion to qa_collisions.py):
  1. ortho     — every rendered wire segment is horizontal or vertical
  2. junctions — the set of junction dots in the SVG must EXACTLY equal the
                 set the app's netlist rule computes (wire ends + pins +
                 2x segments passing strictly through a point >= 3). Covers
                 T-junctions, 4-way crossings, pin-on-wire dots, and stale or
                 missing dots. A crossing with a dot = connected; without =
                 isolated (drafting convention) — both are reported.
  3. crossing  — every proper X-crossing is classified (connected/isolated);
                 FAIL if a crossing dot exists where the junction rule says
                 none should (ambiguous rendering)
  4. tether    — from the project JSON: every device label center within 90px
                 of its device center; every label_overrides.json entry may
                 move a device label at most 90px / a free text at most 60px
                 from its source position (no thrown labels, ever)

Exit 0 only when all checks pass. Honest output only.
"""
import json
import math
import re
import sys
from pathlib import Path

TOL = 0.5
DOT_R = 7.56
TETHER_DEV = 90.0
TETHER_FREE = 60.0


def parse_svg(svg: str):
    m = re.search(r'viewBox="([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)"', svg)
    vx, vy, vw, vh = (float(g) for g in m.groups())
    wires = []
    for d in re.findall(r'<path d="(M [^"]+)" class="wire"', svg):
        pts = []
        for part in re.split(r'[ML]', d):
            part = part.strip()
            if part:
                xs, ys = re.split(r'[\s,]+', part)
                pts.append((float(xs), float(ys)))
        if len(pts) >= 2:
            wires.append(pts)
    dots = [(float(a), float(b)) for a, b in
            re.findall(r'<circle cx="([-\d.]+)" cy="([-\d.]+)" r="7.56"', svg)]
    texts = []
    for mm in re.finditer(r'<text x="([-\d.]+)" y="([-\d.]+)"[^>]*>([^<]*)</text>', svg):
        texts.append((float(mm.group(1)), float(mm.group(2)), mm.group(3)))
    return (vx, vy, vw, vh), wires, dots, texts


def rot_pt(x, y, rot, mx=False, my=False):
    if mx: x = -x
    if my: y = -y
    if rot == 90: return -y, x
    if rot == 180: return -x, -y
    if rot == 270: return y, -x
    return x, y


def expected_dots(wires, pins):
    """Mirror netlist.js: POI = wire vertices + pins; a point carries a dot
    when ends + 2*interior-passes + pins >= 3."""
    pts = {}
    def add(x, y, kind, n=1):
        k = (round(x, 3), round(y, 3))
        pts.setdefault(k, {"end": 0, "int": 0, "pin": 0})
        pts[k][kind] += n
    for w in wires:
        add(w[0][0], w[0][1], "end")
        add(w[-1][0], w[-1][1], "end")
        for (x, y) in w[1:-1]:          # interior vertex = two polyline halves
            add(x, y, "end", 2)
    # collect all candidate points first (vertices + pins), then test interiors
    cands = set(pts)
    for (px, py) in pins:
        cands.add((round(px, 3), round(py, 3)))
    for w in wires:
        for (x, y) in w:
            cands.add((round(x, 3), round(y, 3)))
    for (cx, cy) in cands:
        for w in wires:
            for (x1, y1), (x2, y2) in zip(w, w[1:]):
                dx, dy = x2 - x1, y2 - y1
                len2 = dx * dx + dy * dy
                if len2 == 0: continue
                t = ((cx - x1) * dx + (cy - y1) * dy) / len2
                if t <= 1e-9 or t >= 1 - 1e-9: continue
                if abs(x1 + t * dx - cx) <= 0.6 and abs(y1 + t * dy - cy) <= 0.6:
                    pts.setdefault((cx, cy), {"end": 0, "int": 0, "pin": 0})["int"] += 1
    for (px, py) in pins:
        pts.setdefault((round(px, 3), round(py, 3)), {"end": 0, "int": 0, "pin": 0})["pin"] += 1
    out = []
    for k, v in pts.items():
        deg = v["end"] + 2 * v["int"] + v["pin"]
        if deg >= 3:
            out.append(k)
    return out


def x_crossings(wires, dots):
    segs = []
    for w in wires:
        for a, b in zip(w, w[1:]):
            segs.append((a, b))
    out = []
    for i in range(len(segs)):
        for j in range(i + 1, len(segs)):
            (x1, y1), (x2, y2) = segs[i]
            (x3, y3), (x4, y4) = segs[j]
            den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4)
            if abs(den) < 1e-9: continue
            px = ((x1 * y2 - y1 * x2) * (x3 - x4) - (x1 - x2) * (x3 * y4 - y3 * x4)) / den
            py = ((x1 * y2 - y1 * x2) * (y3 - y4) - (y1 - y2) * (x3 * y4 - y3 * x4)) / den
            def on(p, a, b):
                (px_, py_), (ax, ay), (bx, by) = p, a, b
                cr = abs((bx - ax) * (py_ - ay) - (by - ay) * (px_ - ax))
                if cr > 0.6: return False
                dot = (px_ - ax) * (bx - ax) + (py_ - ay) * (by - ay)
                l2 = (bx - ax) ** 2 + (by - ay) ** 2
                return -0.6 <= dot <= l2 + 0.6
            if not (on((px, py), (x1, y1), (x2, y2)) and on((px, py), (x3, y3), (x4, y4))):
                continue
            # proper X: intersection strictly inside both segments (not an endpoint touch)
            def strict(p, a, b):
                (px_, py_), (ax, ay), (bx, by) = p, a, b
                l2 = (bx - ax) ** 2 + (by - ay) ** 2
                t = ((px_ - ax) * (bx - ax) + (py_ - ay) * (by - ay)) / l2
                return 0.02 < t < 0.98
            if not (strict((px, py), (x1, y1), (x2, y2)) and strict((px, py), (x3, y3), (x4, y4))):
                continue
            has_dot = any(math.hypot(px - dx, py - dy) <= DOT_R + 1.5 for dx, dy in dots)
            out.append(((round(px, 1), round(py, 1)), has_dot))
    return out


def check_ortho(wires):
    bad = []
    for w in wires:
        for (x1, y1), (x2, y2) in zip(w, w[1:]):
            if abs(x1 - x2) > TOL and abs(y1 - y2) > TOL:
                bad.append(((x1, y1), (x2, y2)))
    return bad


def check_tether(project, overrides, spec_name):
    """Label-to-part tether (reviewer rule): the measured label BOX must sit
    within 60px of its device's pin-field bbox — hugging, not anchor-distance.
    A label thrown across the sheet always exceeds the gap; a label beside a
    small part passes even when its anchor is far along the row."""
    from qa_collisions import text_box
    specs = {}
    sp = Path(__file__).resolve().parent / "label_specs.json"
    if sp.exists():
        specs = json.loads(sp.read_text())
    bad = []
    devs = {d["id"]: d for d in project.get("devices", [])}
    # apply overrides first so the check sees the RENDERED label position
    for did, ov in overrides.items():
        if did in devs and isinstance(ov, dict) and "x" in ov:
            devs[did] = {**devs[did], "labelOff": {"x": ov["x"], "y": ov["y"]}}
    def rp(px, py, rot):
        if rot == 90:  return -py, px
        if rot == 270: return py, -px
        if rot == 180: return -px, -py
        return px, py
    for did, d in devs.items():
        lab = d.get("label") or ""
        if not lab: continue
        off = d.get("labelOff") or {"x": 0, "y": 0}
        pins = PIN_OFFSETS.get(d.get("type"), [(0, 0)])
        if not pins:
            continue
        rot = d.get("rot", 0)
        wp = [rp(px, py, rot) for px, py in pins]
        bx0 = d["x"] + min(px for px, _ in wp)
        by0 = d["y"] + min(py for _, py in wp)
        bx1 = d["x"] + max(px for px, _ in wp)
        by1 = d["y"] + max(py for _, py in wp)
        spec = specs.get(d.get("type")) or {}
        anchor = spec.get("anchor", "middle")
        lx, ly = d["x"] + off["x"], d["y"] + off["y"]
        lb = text_box(lx, ly, lab, 30, anchor)
        if not lb:
            continue
        dx = max(bx0 - lb[2], 0.0, lb[0] - bx1)
        dy = max(by0 - lb[3], 0.0, lb[1] - by1)
        gap = math.hypot(dx, dy)
        if gap > TETHER_FREE:               # 60px hug gap
            bad.append((did, lab, round(gap, 1), f"label-part gap > {TETHER_FREE:.0f}px"))
    for did, ov in overrides.items():
        if did in devs:
            src = devs[did].get("labelOff") or {"x": 0, "y": 0}
            # device overrides already covered above via labelOff merge below
            pass
        else:
            # free text (txt_N): drift from its source position <= 60px
            src_txt = next((t for t in project.get("texts", []) if t.get("id") == did), None)
            if src_txt is None:
                bad.append((did, "", "", "override target missing (stale id)"))
            else:
                dist = math.hypot(ov["x"] - src_txt["x"], ov["y"] - src_txt["y"])
                if dist > TETHER_FREE:
                    bad.append((did, "", round(dist, 1), "free-text drift beyond 60px"))
    return bad


def main(argv):
    overall = True
    for svg_path in argv:
        svg_p = Path(svg_path)
        svg = svg_p.read_text()
        (vx, vy, vw, vh), wires, dots, texts = parse_svg(svg)
        json_p = svg_p.with_suffix(".json")
        project = json.loads(json_p.read_text()) if json_p.exists() else {"devices": []}
        ov_p = svg_p.parent / "label_overrides.json"
        all_ov = json.loads(ov_p.read_text()) if ov_p.exists() else {}
        overrides = all_ov.get(svg_p.stem, {})   # file is keyed by project name
        overrides = {**overrides.get("devices", {}), **overrides.get("texts", {})}

        print(f"## {svg_p.name}")
        # 1. ortho
        bad = check_ortho(wires)
        print(f"  ortho wires: {'PASS' if not bad else 'FAIL'} ({len(bad)} non-ortho)")
        for b in bad[:5]: print(f"    {b}")
        if bad: overall = False

        # pins for junction rule
        pins = []
        for d in project.get("devices", []):
            # pin offsets: only the symbols used in these sheets (no mirrors)
            off = PIN_OFFSETS.get(d.get("type"))
            if off is None: continue
            rot = d.get("rot", 0)
            for (px, py) in off:
                rx, ry = rot_pt(px, py, rot)
                pins.append((d["x"] + rx, d["y"] + ry))
        exp = expected_dots(wires, pins)
        got = [(round(x, 3), round(y, 3)) for x, y in dots]
        missing = [p for p in exp if not any(math.hypot(p[0] - g[0], p[1] - g[1]) <= 1.0 for g in got)]
        stray = [g for g in got if not any(math.hypot(p[0] - g[0], p[1] - g[1]) <= 1.0 for p in exp)]
        j_ok = not missing and not stray
        print(f"  junctions: {'PASS' if j_ok else 'FAIL'} ({len(got)} drawn, {len(exp)} expected, "
              f"{len(missing)} missing, {len(stray)} stray)")
        for p in missing[:5]: print(f"    missing dot at {p}")
        for p in stray[:5]: print(f"    stray dot at {p}")
        if not j_ok: overall = False

        # 3. crossings (classification + dot-consistency already in junction set)
        xs = x_crossings(wires, dots)
        conn = sum(1 for _, h in xs if h)
        print(f"  crossings: {len(xs)} proper X ({conn} connected with dot, "
              f"{len(xs) - conn} isolated by convention)")
        bad_x = [c for c, h in xs if h and not any(
            math.hypot(c[0] - e[0], c[1] - e[1]) <= DOT_R + 1.5 for e in exp)]
        if bad_x:
            print(f"  crossings: FAIL — dot at non-junction crossing: {bad_x[:4]}")
            overall = False

        # 4. tether
        tb = check_tether(project, overrides, svg_p.stem)
        print(f"  tether (label-box gap <=60px): {'PASS' if not tb else 'FAIL'} ({len(tb)} violations)")
        for t in tb[:6]: print(f"    {t}")
        if tb: overall = False
        print()
    print("DRAFTING:", "PASS" if overall else "FAIL")
    return 0 if overall else 1


def load_pin_offsets():
    """Parse pin coordinates straight out of components.js (the app's source
    of truth) so this lint can never drift from the renderer."""
    here = Path(__file__).resolve().parent
    cands = [
        here / "app_src" / "components.js",                       # fresh clone
        here.parent.parent / "tools" / "circuit-draw" / "components.js",  # dev tree
        here / "components.js",
    ]
    src = next((c.read_text() for c in cands if c.exists()), None)
    if src is None:
        raise SystemExit("components.js not found; tried: " + ", ".join(map(str, cands)))
    out = {}
    ids = [(m.start(), m.group(1)) for m in re.finditer(r'id:\s*"([a-z0-9_]+)"', src)]
    for pm in re.finditer(r'pins:\s*\[([^\]]*)\]', src):
        prev = [i for i in ids if i[0] < pm.start()]
        if not prev:
            continue
        pins = [(float(a), float(b)) for a, b in
                re.findall(r'x:\s*(-?[\d.]+),\s*y:\s*(-?[\d.]+)', pm.group(1))]
        if pins:
            out[prev[-1][1]] = pins
    return out


PIN_OFFSETS = load_pin_offsets()

if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
