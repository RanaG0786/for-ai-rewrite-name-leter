"""Drafting-rule lint on the finished SVG: doglegs, wire crossings, 4-way junctions.
These are readability faults, separate from the electrical/overlap checks in qa.py."""
import xml.etree.ElementTree as ET

NS = "{http://www.w3.org/2000/svg}"
JOG = 120           # px; a step this short between two parallel runs is a dogleg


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
    out = {"dogleg": [], "crossing": [], "four-way": []}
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
    out["four-way"] = [f"at {p}" for p, n in ends.items() if len(n) >= 4]
    return out
