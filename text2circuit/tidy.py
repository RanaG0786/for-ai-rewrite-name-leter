"""Drafting-rule lint on the finished SVG: doglegs, wire crossings, crowded junctions,
double buses (one net drawn as two upright lines side by side).
These are readability faults, separate from the electrical/overlap checks in qa.py."""
import math
import xml.etree.ElementTree as ET

NS = "{http://www.w3.org/2000/svg}"
JOG = 120           # px; a step this short between two parallel runs is a dogleg
DOTS = 70           # px; junction dots closer than this read as one messy knot
LEVEL = 100         # px; ground symbols this close in height must be level
BUS = 90            # px; same-side upright wires closer than this should be one bus


def check(svg):
    segs = []
    for el in ET.fromstring(svg):
        if el.tag == NS + "line" and el.get("class") == "wire":
            a = (round(float(el.get("x1"))), round(float(el.get("y1"))))
            b = (round(float(el.get("x2"))), round(float(el.get("y2"))))
            segs.append((a, b))
    ends = {}
    for a, b in segs:
        ends.setdefault(a, []).append(b)
        ends.setdefault(b, []).append(a)
    out = {"dogleg": [], "crossing": [], "crowded-dots": [], "double-bus": [], "uneven-grounds": []}
    gnd = sorted({round(float(el.get("cy"))) for el in ET.fromstring(svg).iter(NS + "circle")
                  if el.get("data-flag") == "GND"})
    out["uneven-grounds"] = [f"heights {a} and {b}" for a, b in zip(gnd, gnd[1:]) if b - a < LEVEL]
    for a, b in segs:
        if len(ends[a]) != 2 or len(ends[b]) != 2:
            continue
        p = next(q for q in ends[a] if q != b)
        q = next(q for q in ends[b] if q != a)
        axis = 0 if a[1] == b[1] else 1          # direction of the middle step
        other = 1 - axis
        if (p[axis] == a[axis] and q[axis] == b[axis]                 # both runs turn off it
                and (p[other] - a[other]) * (q[other] - b[other]) < 0  # Z shape, not U
                and abs(a[axis] - b[axis]) <= JOG):
            out["dogleg"].append(f"step {a} to {b}")
    for i, (a, b) in enumerate(segs):
        for c, d in segs[i + 1:]:
            h, v = ((a, b), (c, d)) if a[1] == b[1] else ((c, d), (a, b))
            if h[0][1] != h[1][1] or v[0][0] != v[1][0]:
                continue
            x, y = v[0][0], h[0][1]
            if min(h[0][0], h[1][0]) < x < max(h[0][0], h[1][0]) and min(v[0][1], v[1][1]) < y < max(v[0][1], v[1][1]):
                out["crossing"].append(f"at ({x}, {y})")
    dots = sorted(p for p, n in ends.items() if len(n) >= 3)
    out["crowded-dots"] = [f"{p} and {q}" for i, p in enumerate(dots) for q in dots[i + 1:]
                           if math.dist(p, q) < DOTS]
    # two junctions on one straight wire, each with an upright arm the same way
    for a, b in segs:
        if a[1] != b[1] or abs(a[0] - b[0]) >= BUS or len(ends[a]) < 3 or len(ends[b]) < 3:
            continue
        for way, name in ((-1, "up"), (1, "down")):
            if all(any(q[0] == p[0] and (q[1] - p[1]) * way >= DOTS for q in ends[p]) for p in (a, b)):
                out["double-bus"].append(f"{name} from {a} and {b}")
    return out
