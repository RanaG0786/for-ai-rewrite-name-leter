"""JSON spec -> validated, routed, labelled service-manual sheet (SVG)."""
from xml.sax.saxutils import escape as _escape

import fonts
from router import Router
from symbols import place

def escape(s):
    return _escape(str(s), {'"': "&quot;"})


G = 10          # px per grid cell
INK = "#111"


def validate(spec):
    errors, refs = [], {}
    for p in spec["parts"]:
        if p["ref"] in refs:
            errors.append(f"duplicate ref {p['ref']}")
        try:
            refs[p["ref"]] = place(p["type"], *p["at"], p.get("rot", 0), p.get("flip", False), p.get("params"))
        except (ValueError, KeyError) as e:
            errors.append(f"{p['ref']}: {e}")
    used = {}
    for net, pins in spec["nets"].items():
        if len(pins) < 2 and net not in spec.get("flags", {}):
            errors.append(f"net {net} has fewer than 2 pins")
        for pin in pins:
            ref, _, name = pin.rpartition(".")
            if ref not in refs or name not in refs[ref][1]:
                errors.append(f"net {net}: no such pin {pin}")
            if pin in used:
                errors.append(f"pin {pin} is on both {used[pin]} and {net}")
            used[pin] = net
    for ref, (_, pins, _) in refs.items():
        for name in pins:
            if f"{ref}.{name}" not in used:
                errors.append(f"floating pin {ref}.{name}")
    if errors:
        raise ValueError("spec invalid:\n  " + "\n  ".join(errors))
    return refs


def _overlap(a, b, gap=0):
    return a[0] < b[2] + gap and b[0] < a[2] + gap and a[1] < b[3] + gap and b[1] < a[3] + gap


class Labeler:
    """Places text after routing; a candidate must clear every wire, symbol and label."""

    def __init__(self, obstacles, width, height):
        self.obstacles, self.w, self.h = list(obstacles), width, height

    def free(self, b):
        return (b[0] >= 12 and b[1] >= 12 and b[2] <= self.w - 12 and b[3] <= self.h - 12
                and not any(_overlap(b, o, 3) for o in self.obstacles))

    def block(self, bbox, lines):
        """lines = [(text, size, bold)] stacked beside bbox (px). Returns [(x, y, ...)]."""
        x0, y0, x1, y1 = bbox
        ws = [fonts.width(t, s, b) for t, s, b in lines]
        bw, bh = max(ws), sum(s * 1.25 for _, s, _ in lines)
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        tall = (y1 - y0) > (x1 - x0)
        for gap in (5, 10, 16, 24, 34, 46):
            sides = {"above": (cx - bw / 2, y0 - gap - bh), "below": (cx - bw / 2, y1 + gap),
                     "right": (x1 + gap, cy - bh / 2), "left": (x0 - gap - bw, cy - bh / 2)}
            order = ("right", "left", "above", "below") if tall else ("above", "below", "right", "left")
            for slide in (0, -20, 20, -40, 40, -60, 60):
                for side in order:
                    lx, ly = sides[side]
                    if side in ("above", "below"):
                        lx += slide
                    else:
                        ly += slide
                    if self.free((lx, ly, lx + bw, ly + bh)):
                        self.obstacles.append((lx, ly, lx + bw, ly + bh))
                        out, y = [], ly
                        for (t, s, b), w in zip(lines, ws):
                            tx = lx if side == "right" else lx + bw - w if side == "left" else lx + (bw - w) / 2
                            out.append((tx, y + s * fonts.ASCENT, t, s, b, w))
                            y += s * 1.25
                        return out
        raise ValueError(f"no free space for label '{lines[0][0]}'; give the parts more room")


def _text(x, y, t, size, bold, w, cls="label"):
    weight = ' font-weight="bold"' if bold else ""
    return (f'<text class="{cls}" x="{x:.1f}" y="{y:.1f}" font-size="{size}"{weight} '
            f'textLength="{w:.1f}" lengthAdjust="spacingAndGlyphs">{escape(t)}</text>')


def _prim(kind, data):
    if kind == "circle":
        x, y, r = data
        return f'<circle cx="{x*G:.1f}" cy="{y*G:.1f}" r="{r*G:.1f}" fill="none"/>'
    pts = " ".join(f"{x*G:.1f},{y*G:.1f}" for x, y in data)
    if kind == "poly":
        return f'<polygon points="{pts}" fill="{INK}"/>'
    return f'<polyline points="{pts}" fill="none"/>'


ZONE = 250          # px between sheet grid references
MARGIN = 26         # px outside the frame that holds the grid letters and numbers


def zones(length):
    """Number of grid strips along one side; a thin strip at the end joins the one before."""
    return max(1, (length + ZONE - 80) // ZONE)


def zone(x, y, W, H):
    """Sheet grid reference of a point: column letter, row number."""
    return f"{chr(65 + min(int(x // ZONE), zones(W) - 1))}{min(int(y // ZONE), zones(H) - 1) + 1}"


def _grid(W, H):
    """Grid letters and numbers around the drawing, as on a service manual circuit sheet."""
    marks = []
    def mark(x, y, t):
        marks.append(f'<text x="{x:.0f}" y="{y:.0f}" font-size="14" text-anchor="middle">{t}</text>')
    def tick(x1, y1, x2, y2):
        marks.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}"/>')
    for i in range(zones(W)):
        mark((i * ZONE + (W if i == zones(W) - 1 else (i + 1) * ZONE)) / 2, -8, chr(65 + i))
        if i:
            tick(i * ZONE, -MARGIN + 4, i * ZONE, 6)
    for i in range(zones(H)):
        mark(-12, (i * ZONE + (H if i == zones(H) - 1 else (i + 1) * ZONE)) / 2 + 5, i + 1)
        if i:
            tick(-MARGIN + 4, i * ZONE, 6, i * ZONE)
    return f'<g class="bg grid">{"".join(marks)}</g>'


def render(spec):
    refs = validate(spec)
    cols, rows = spec["sheet"]
    flags = spec.get("flags", {})
    parts = {p["ref"]: p for p in spec["parts"]}
    bboxes = [r[2] for r in refs.values()]
    reserved, terminals, stubs, flag_syms = {}, {}, [], []
    escapes = {}                              # "REF.pin" -> cell just outside the pin

    def cell(x, y):
        if abs(x - round(x)) > 1e-6 or abs(y - round(y)) > 1e-6:
            raise ValueError(f"pin off grid at {x},{y}")
        return (round(x), round(y))

    def reserve(c, net):
        if reserved.get(c, net) != net:
            raise ValueError(f"nets {reserved[c]} and {net} collide at grid {c}; move a part")
        reserved[c] = net

    for net, pins in spec["nets"].items():
        for i, pin in enumerate(pins):
            ref, _, name = pin.rpartition(".")
            x, y, d = refs[ref][1][name]
            a = cell(x, y)
            reserve(a, net)
            key = f"{net}#{i}" if net in flags else net
            if net in flags:
                # local stub to a ground/power symbol: no long rail wires
                kind = flags[net]
                vy = 1 if kind == "ground" else -1
                n = spec.get("leads", {}).get(pin, 2)
                path = [a, (a[0] + n * d[0], a[1] + n * d[1])]
                turn = 180 if kind == "power" and d == (0, 1) else 0   # mirrored stage
                if kind == "negative":                                  # supply arrow pointing down
                    vy, turn = (-1, 0) if d == (0, -1) else (1, 180)
                if d != (0, -vy if turn and kind == "power" else vy):
                    if d[1]:
                        raise ValueError(f"{pin}: {kind} flag would double back; rotate the part")
                    path.append((path[-1][0], path[-1][1] + 2 * vy))
                fg, _, fbb = place("power" if kind == "negative" else kind, *path[-1], turn)
                flag_syms.append((net, kind, fg, fbb, path[-1]))
                stubs.append((key, path))
            else:
                b = (a[0] + d[0], a[1] + d[1])
                reserve(b, net)
                stubs.append((key, [a, b]))
                terminals.setdefault(net, []).append(b)
                escapes[pin] = b

    for key, path in stubs:
        owner_net = key.split("#")[0]
        for other, (_, pins_, bb) in refs.items():
            own = any(spec_pin.rpartition(".")[0] == other for spec_pin in spec["nets"][owner_net])
            x, y = path[1]
            inside = bb[0] <= x <= bb[2] and bb[1] <= y <= bb[3]
            if inside and not (own and (x, y) in [(q[0] + q[2][0], q[1] + q[2][1]) for q in pins_.values()]):
                raise ValueError(f"net {owner_net}: no room for the wire at grid {path[1]}, it hits {other}; "
                                 "move those parts at least 3 cells apart")

    for name, bb in [(r, v[2]) for r, v in refs.items()] + [(f"{f[0]} flag", f[3]) for f in flag_syms]:
        if bb[0] < 2 or bb[1] < 2 or bb[2] > cols - 2 or bb[3] > rows - 2:
            raise ValueError(f"{name} is off the sheet (grid box {bb}); keep 2 cells from every edge")

    router = Router(cols, rows, bboxes + [f[3] for f in flag_syms], reserved)
    for net, path in stubs:
        for p, q in zip(path, path[1:]):
            n = max(abs(q[0] - p[0]), abs(q[1] - p[1]))
            step = ((q[0] - p[0]) // n, (q[1] - p[1]) // n)
            for i in range(n):
                c = (p[0] + step[0] * i, p[1] + step[1] * i)
                e = (c[0] + step[0], c[1] + step[1])
                reserve(c, net.split("#")[0])
                reserve(e, net.split("#")[0])
                router.add_edge(net.split("#")[0], c, e)
    # short nets first so long ones route around them
    def span(n):
        xs, ys = zip(*terminals[n])
        return max(xs) - min(xs) + max(ys) - min(ys)
    trunks = spec.get("wires", {})
    for net in sorted(terminals, key=lambda n: (n not in trunks, span(n))):
        done = set()
        for path in trunks.get(net, []):
            cells = []
            for item in path:
                if isinstance(item, str):
                    if item not in spec["nets"][net]:
                        raise ValueError(f"wires.{net}: {item} is not a pin of this net")
                    cells.append(escapes[item])
                else:
                    cells.append(tuple(item))
            router.follow(net, cells)
            done.update(c for c, m in router.edges.items() if net in m and c in terminals[net] + cells)
        router.route(net, terminals[net], done)
    segments, junctions = router.segments()

    W, H = cols * G, rows * G
    obstacles = []
    for bb in bboxes + [f[3] for f in flag_syms]:
        obstacles.append(tuple(v * G for v in bb))
    for _, a, b in segments:
        obstacles.append((min(a[0], b[0]) * G - 1.5, min(a[1], b[1]) * G - 1.5,
                          max(a[0], b[0]) * G + 1.5, max(a[1], b[1]) * G + 1.5))
    lab = Labeler(obstacles, W, H)
    body, texts = [], []

    for net, a, b in segments:
        body.append(f'<line class="wire" x1="{a[0]*G}" y1="{a[1]*G}" x2="{b[0]*G}" y2="{b[1]*G}"/>')
    for j in junctions:
        body.append(f'<circle class="junction" cx="{j[0]*G}" cy="{j[1]*G}" r="4.5" fill="{INK}"/>')
    for ref, (g, pins, _) in refs.items():
        inner = "".join(_prim(*p) for p in g)
        marks = "".join(f'<circle class="pin" data-pin="{escape(ref)}.{escape(n)}" cx="{x*G:.1f}" cy="{y*G:.1f}" r="0"/>'
                        for n, (x, y, _) in pins.items())
        if parts[ref]["type"] == "ic":
            for n, (x, y, d) in pins.items():
                w = fonts.width(n, 12)
                tx = x * G - d[0] * 25 - (w if d[0] > 0 else 0 if d[0] < 0 else w / 2)
                ty = y * G + 4 if d[0] else y * G - d[1] * 34 + 4
                inner += _text(tx, ty, n, 12, False, w, "pinname")
            x, y = (v * G for v in parts[ref]["at"])
            names = [(parts[ref].get("label", ref), 15, True), (parts[ref].get("value"), 14, False)]
            for i, (t, size, bold) in enumerate(n for n in names if n[0]):
                w = fonts.width(t, size, bold)
                inner += _text(x - w / 2, y - 4 + 20 * i, t, size, bold, w, "pinname")
        body.append(f'<g class="sym" id="{escape(ref)}">{inner}{marks}</g>')
    for net, kind, g, _, at in flag_syms:
        inner = "".join(_prim(*p) for p in g)
        body.append(f'<g class="sym flag" data-net="{escape(net)}">{inner}'
                    f'<circle class="pin" data-flag="{escape(net)}" cx="{at[0]*G}" cy="{at[1]*G}" r="0"/></g>')

    for net, kind, _, bb, _ in flag_syms:
        texts += lab.block(tuple(v * G for v in bb), [(net, 13, True)])
    # most constrained (smallest) parts keep their labels closest
    for ref in sorted(refs, key=lambda r: parts[r]["type"] in ("opamp", "ic", "transformer")):
        p = parts[ref]
        lines = [(p.get("label", ref), 15, True)]
        if p.get("value"):
            lines.append((p["value"], 14, False))
        if p["type"] == "ic":                       # name goes centred inside the box
            continue                                # drawn with the box above
        texts += lab.block(tuple(v * G for v in refs[ref][2]), lines)
    for net, name in spec.get("net_labels", {}).items():
        runs = sorted((s for s in segments if s[0] == net),
                      key=lambda s: -(abs(s[2][0] - s[1][0])))
        for _, a, b in runs:
            bb = (min(a[0], b[0]) * G, a[1] * G - 1.5, max(a[0], b[0]) * G, a[1] * G + 1.5)
            try:
                texts += lab.block(bb, [(name, 13, False)])
                break
            except ValueError:
                continue

    for stage in spec.get("stages", []):
        x0, x1, y = stage["from"] * G, stage["to"] * G, stage["y"] * G
        body.append(f'<polyline class="frame" points="{x0},{y-8} {x0},{y} {x1},{y} {x1},{y-8}" fill="none"/>')
        w = fonts.width(stage["title"], 15, True)
        texts.append(((x0 + x1 - w) / 2, y + 22, stage["title"], 15, True, w))

    # parts list, generated from the same spec so it cannot drift from the drawing
    bom = [(p["ref"], p.get("value", ""), f'{p["type"].replace("_", " ")}, {zone((refs[p["ref"]][2][0] + refs[p["ref"]][2][2]) / 2 * G, (refs[p["ref"]][2][1] + refs[p["ref"]][2][3]) / 2 * G, W, H)}')
           for p in spec["parts"] if p["type"] not in ("port",)]
    ncols = max(1, min(4, (W - 40) // 320))
    per_col = -(-len(bom) // ncols)
    top = H + 20
    colw = (W - 40) / ncols
    body.append(f'<line class="frame" x1="20" y1="{top}" x2="{W-20}" y2="{top}"/>')
    texts.append((24, top + 26, "PARTS LIST", 16, True, fonts.width("PARTS LIST", 16, True)))
    kind_x = max([200] + [110 + fonts.width(r[1], 13) + 18 for r in bom if r[1]])
    for i, row in enumerate(bom):
        cx, cy = 24 + (i // per_col) * colw, top + 54 + (i % per_col) * 21
        for dx, value, bold in ((0, row[0], True), (110, row[1], False), (kind_x, row[2], False)):
            if value:
                texts.append((cx + dx, cy, value, 13, bold, fonts.width(value, 13, bold)))
    y = top + 54 + per_col * 21 + 12
    for note in spec.get("notes", []):
        texts.append((24, y, note, 13, False, fonts.width(note, 13)))
        y += 20
    body.append(f'<line class="frame" x1="20" y1="{y}" x2="{W-20}" y2="{y}"/>')
    title = spec["title"]
    texts.append((24, y + 32, title, 22, True, fonts.width(title, 22, True)))
    total_h = y + 52

    wide, tall = W + 2 * MARGIN, total_h + 2 * MARGIN
    head = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{wide}" height="{tall}" viewBox="{-MARGIN} {-MARGIN} {wide} {tall}" '
            f'font-family="DejaVu Sans, Verdana, Arial, sans-serif" fill="{INK}" stroke-linecap="round" stroke-linejoin="round">'
            f'<style>line,polyline,.sym circle,.sym polygon{{stroke:{INK};stroke-width:2}}'
            f'.junction,text{{stroke:none}}</style>'
            f'<rect class="bg" x="{-MARGIN}" y="{-MARGIN}" width="{wide}" height="{tall}" fill="#fff"/>'
            f'<rect class="frame" x="6" y="6" width="{W-12}" height="{total_h-12}" fill="none" stroke="{INK}" stroke-width="2"/>')
    return head + _grid(W, H) + "".join(body) + "".join(_text(*t) for t in texts) + "</svg>\n"
