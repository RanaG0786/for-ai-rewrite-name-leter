"""Independent QA: reads only the finished SVG (never the layout code's state).

Checks: text/text, text/wire, text/symbol, text/margin, wire-through-symbol, symbol/symbol overlap, and a
connectivity round trip (nets re-extracted from the drawn lines == spec nets)."""
import re
import xml.etree.ElementTree as ET

import fonts

NS = "{http://www.w3.org/2000/svg}"


def _pts(el):
    tag = el.tag.replace(NS, "")
    f = lambda k: float(el.get(k))
    if tag == "line":
        return [(f("x1"), f("y1")), (f("x2"), f("y2"))]
    if tag in ("polyline", "polygon"):
        n = [float(v) for v in re.findall(r"-?[\d.]+", el.get("points"))]
        return list(zip(n[::2], n[1::2]))
    if tag == "circle":
        return [(f("cx") - f("r"), f("cy") - f("r")), (f("cx") + f("r"), f("cy") + f("r"))]
    if tag == "rect":
        x, y, w, h = f("x"), f("y"), f("width"), f("height")
        return [(x, y), (x + w, y), (x + w, y + h), (x, y + h), (x, y)]
    raise ValueError(f"QA cannot check element <{tag}>")


def _bbox(points):
    xs, ys = zip(*points)
    return (min(xs), min(ys), max(xs), max(ys))


def _hit(a, b, gap=1.0):
    return a[0] < b[2] + gap and b[0] < a[2] + gap and a[1] < b[3] + gap and b[1] < a[3] + gap


def _on(p, a, b):
    """p lies on the axis-aligned segment a-b."""
    return (min(a[0], b[0]) - .1 <= p[0] <= max(a[0], b[0]) + .1 and
            min(a[1], b[1]) - .1 <= p[1] <= max(a[1], b[1]) + .1)


def check(svg, spec):
    root = ET.fromstring(svg)
    texts, lines, symbols, wires, junctions, pins = [], [], [], [], [], {}
    names_beside = []                       # 15 px part names (the parts list uses 13 px)
    W, H = float(root.get("width")), float(root.get("height"))
    for el in root:
        tag, cls = el.tag.replace(NS, ""), el.get("class", "").split()
        if tag == "style" or "bg" in cls:
            continue
        if tag == "text":
            s, size = el.text or "", float(el.get("font-size"))
            texts.append((s, fonts.box(float(el.get("x")), float(el.get("y")),
                                       float(el.get("textLength")), size), None))
            if size == 15:
                names_beside.append((s, texts[-1][1]))
        elif "sym" in cls:
            pts, names = [], []
            for c in el:
                if c.get("class") == "pin":
                    xy = (float(c.get("cx")), float(c.get("cy")))
                    pins.setdefault(c.get("data-pin") or "flag:" + c.get("data-flag"), []).append(xy)
                elif c.tag == NS + "text":
                    names.append((c.text, fonts.box(float(c.get("x")), float(c.get("y")),
                                                    float(c.get("textLength")), float(c.get("font-size")))))
                else:
                    pts += _pts(c)
            owner = el.get("id") or el.get("data-net")
            symbols.append((owner, _bbox(pts)))
            texts += [(s, b, owner) for s, b in names]
        elif "junction" in cls:
            junctions.append(_bbox(_pts(el)))
        else:
            p = _pts(el)
            lines += list(zip(p, p[1:]))
            if "wire" in cls:
                wires.append((p[0], p[1]))

    bad = {k: [] for k in ("text-text", "text-wire", "text-symbol", "margin",
                           "wire-through-symbol", "connectivity", "symbol-overlap", "label-nearer-other-part")}
    boxes = dict(symbols)

    def gap(a, b):
        return max(b[0] - a[2], a[0] - b[2], 0) ** 2 + max(b[1] - a[3], a[1] - b[3], 0) ** 2
    for s, b in names_beside:                                  # a part's name belongs beside that part
        if s in boxes and s in {p["ref"] for p in spec["parts"] if p["type"] != "port"}:
            nearest = min((gap(b, sb), n) for n, sb in symbols if n != s)
            if nearest[0] < gap(b, boxes[s]):
                bad["label-nearer-other-part"].append(f"{s} is nearer to {nearest[1]}")
    bad["symbol-overlap"] = [f"{a} on {b}" for i, (a, sa) in enumerate(symbols)
                             for b, sb in symbols[i + 1:] if _hit(sa, sb, -1.0)]
    for i, (s, b, owner) in enumerate(texts):
        bad["text-text"] += [f"{s} x {t}" for t, c, _ in texts[i + 1:] if _hit(b, c)]
        if any(_hit(b, _bbox(seg), 2.0) for seg in lines) or any(_hit(b, j) for j in junctions):
            bad["text-wire"].append(s)
        bad["text-symbol"] += [f"{s} x {n}" for n, sb in symbols if n != owner and _hit(b, sb, 2.0)]
        if b[0] < 10 or b[1] < 10 or b[2] > W - 10 or b[3] > H - 10:
            bad["margin"].append(s)
    # drawing geometry must be on the sheet too, not only text
    drawn_boxes = symbols + [("wire", _bbox(w)) for w in wires]
    bad["margin"] += [f"{n} is off the sheet" for n, b in drawn_boxes
                      if b[0] < 10 or b[1] < 10 or b[2] > W - 10 or b[3] > H - 10]
    for a, b in wires:
        for name, (x0, y0, x1, y1) in symbols:
            seg = _bbox((a, b))
            if seg[0] < x1 - 1 and seg[2] > x0 + 1 and seg[1] < y1 - 1 and seg[3] > y0 + 1:
                bad["wire-through-symbol"].append(f"{name} at {a}-{b}")

    # connectivity: lines join where one ENDS on another; plain crossings do not join
    parent = list(range(len(wires)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i, w in enumerate(wires):
        for j, v in enumerate(wires):
            if i != j and any(_on(p, *v) for p in w):
                parent[find(i)] = find(j)

    def group(xy):
        hits = {find(i) for i, w in enumerate(wires) if _on(xy, *w)}
        return hits.pop() if len(hits) == 1 else None

    flags = spec.get("flags", {})
    drawn = {}
    flag_at = {}
    for key, xys in pins.items():
        if key.startswith("flag:"):
            for xy in xys:
                flag_at.setdefault(group(xy), set()).add(key[5:])
    for key, xys in pins.items():
        if key.startswith("flag:"):
            continue
        g = group(xys[0])
        names = flag_at.get(g)
        drawn.setdefault("flag:" + "+".join(sorted(names)) if names else g, set()).add(key)
    bad["connectivity"] += [f"diagonal wire {a}-{b}" for a, b in wires
                            if abs(a[0] - b[0]) > .1 and abs(a[1] - b[1]) > .1]
    want = {frozenset(v) for v in spec["nets"].values()}
    got = {frozenset(v) for v in drawn.values()}
    bad["connectivity"] += [f"netlist has {sorted(n)}, drawing does not" for n in want - got]
    bad["connectivity"] += [f"drawing has extra net {sorted(n)}" for n in got - want]
    for name, kind in flags.items():
        if "flag:" + name not in drawn:
            bad["connectivity"].append(f"no {kind} flag net {name} in drawing")
    return bad
