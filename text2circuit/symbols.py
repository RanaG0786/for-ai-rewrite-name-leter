"""Symbol registry. Units are grid cells (10 px). Every symbol returns
(primitives, pins, bbox); pins are {name: (x, y, (dx, dy))} where (dx, dy) is the
direction a wire must leave the pin. bbox is the label/wire keep-out."""
import math


def L(*pts):
    return ("line", list(pts))


def P(*pts):
    return ("poly", list(pts))          # filled polygon


def C(x, y, r):
    return ("circle", (x, y, r))


def _zigzag():
    pts = [(-4, 0), (-2.4, 0)]
    for i in range(6):
        pts.append((-2.0 + i * 0.8, -1 if i % 2 == 0 else 1))
    pts += [(2.4, 0), (4, 0)]
    return L(*pts)


def resistor(p):
    return [_zigzag()], {"1": (-4, 0, (-1, 0)), "2": (4, 0, (1, 0))}, (-4, -1, 4, 1)


def capacitor(p):
    g = [L((-3, 0), (-0.5, 0)), L((-0.5, -2), (-0.5, 2)),
         L((0.5, -2), (0.5, 2)), L((0.5, 0), (3, 0))]
    return g, {"1": (-3, 0, (-1, 0)), "2": (3, 0, (1, 0))}, (-3, -2, 3, 2)


def capacitor_polar(p):
    g = [L((-3, 0), (-0.5, 0)), L((-0.5, -2), (-0.5, 2)),
         L((1.3, -2), (0.7, -1), (0.5, 0), (0.7, 1), (1.3, 2)), L((0.5, 0), (3, 0)),
         L((-2.2, -1.4), (-1.2, -1.4)), L((-1.7, -1.9), (-1.7, -0.9))]
    return g, {"1": (-3, 0, (-1, 0)), "2": (3, 0, (1, 0))}, (-3, -2, 3, 2)


def diode(p):
    g = [L((-3, 0), (-1, 0)), L((-1, -1.4), (1, 0), (-1, 1.4), (-1, -1.4)),
         L((1, -1.4), (1, 1.4)), L((1, 0), (3, 0))]
    return g, {"A": (-3, 0, (-1, 0)), "K": (3, 0, (1, 0))}, (-3, -1.4, 3, 1.4)


def led(p):
    g, pins, _ = diode(p)
    for x in (-0.6, 0.8):
        g += [L((x, -1.6), (x + 1.2, -2.8)), P((x + 1.3, -2.9), (x + 0.5, -2.7), (x + 1.1, -2.1))]
    return g, pins, (-3, -3, 3, 1.4)


def potentiometer(p):
    """Pins 1 and 3 are the track ends, 2 is the wiper."""
    g = [_zigzag(), L((0, -3), (0, -1.2)), P((0, -1.1), (-0.6, -2.1), (0.6, -2.1))]
    pins = {"1": (-4, 0, (-1, 0)), "3": (4, 0, (1, 0)), "2": (0, -3, (0, -1))}
    return g, pins, (-4, -3, 4, 1)


def switch(p):
    g = [L((-4, 0), (-2, 0)), C(-1.6, 0, 0.4), C(1.6, 0, 0.4),
         L((-1.3, -0.3), (1.4, -1.8)), L((2, 0), (4, 0))]
    return g, {"1": (-4, 0, (-1, 0)), "2": (4, 0, (1, 0))}, (-4, -2, 4, 1)


def opamp(p):
    g = [L((-4, -4), (-4, 4), (4, 0), (-4, -4)),
         L((-6, -2), (-4, -2)), L((-6, 2), (-4, 2)), L((4, 0), (6, 0)),
         L((-3.2, -2), (-2.0, -2)), L((-3.2, 2), (-2.0, 2)), L((-2.6, 1.4), (-2.6, 2.6))]
    pins = {"in-": (-6, -2, (-1, 0)), "in+": (-6, 2, (-1, 0)), "out": (6, 0, (1, 0))}
    return g, pins, (-6, -4, 6, 4)


def npn(p):
    g = [C(0.6, 0, 2.8), L((-4, 0), (-0.6, 0)), L((-0.6, -1.8), (-0.6, 1.8)),
         L((-0.6, -0.8), (2, -2.6), (2, -4)), L((-0.6, 0.8), (2, 2.6), (2, 4)),
         P((1.7, 2.4), (0.5, 2.2), (1.2, 1.2))]
    pins = {"B": (-4, 0, (-1, 0)), "C": (2, -4, (0, -1)), "E": (2, 4, (0, 1))}
    return g, pins, (-4, -4, 4, 4)


def pnp(p):
    """Same pins as npn (C top, E bottom; use flip for emitter up); the emitter arrow points in."""
    g = [C(0.6, 0, 2.8), L((-4, 0), (-0.6, 0)), L((-0.6, -1.8), (-0.6, 1.8)),
         L((-0.6, -0.8), (2, -2.6), (2, -4)), L((-0.6, 0.8), (2, 2.6), (2, 4)),
         P((-0.4, 0.95), (0.8, 1.15), (0.1, 2.1))]
    pins = {"B": (-4, 0, (-1, 0)), "C": (2, -4, (0, -1)), "E": (2, 4, (0, 1))}
    return g, pins, (-4, -4, 4, 4)


def inductor(p):
    g = [L((-4, 0), (-3, 0)), L((3, 0), (4, 0))]
    for k in range(4):
        x0 = -3 + 1.5 * k
        g.append(L(*[(x0 + 0.75 - 0.75 * math.cos(math.pi * i / 8), -math.sin(math.pi * i / 8)) for i in range(9)]))
    return g, {"1": (-4, 0, (-1, 0)), "2": (4, 0, (1, 0))}, (-4, -1, 4, 1)


def zener(p):
    g, pins, _ = diode(p)
    g += [L((1, -1.4), (0.3, -1.4)), L((1, 1.4), (1.7, 1.4))]
    return g, pins, (-3, -1.4, 3, 1.4)


def fuse(p):
    g = [L((-4, 0), (4, 0)), L((-2.5, -0.9), (2.5, -0.9), (2.5, 0.9), (-2.5, 0.9), (-2.5, -0.9))]
    return g, {"1": (-4, 0, (-1, 0)), "2": (4, 0, (1, 0))}, (-4, -0.9, 4, 0.9)


def transformer(p):
    """Iron-core transformer. params ct: 'pri' or 'sec' adds pin CT on that side.
    params step_down: short secondary winding with pins 2 cells from centre."""
    g = []
    for sx, bulge in ((-1.6, 1), (1.6, -1)):
        turns = 2 if sx > 0 and p.get("step_down") else 4
        for k in range(turns):
            y0 = -turns + 2 * k
            g.append(L(*[(sx + bulge * 1.0 * math.sin(math.pi * i / 8),
                          y0 + 2 * i / 8) for i in range(9)]))
    g += [L((-0.25, -4), (-0.25, 4)), L((0.25, -4), (0.25, 4))]
    pins = {}
    for side, x, names in ((-1, -1.6, ("p1", "p2")), (1, 1.6, ("s1", "s2"))):
        half = 2 if side > 0 and p.get("step_down") else 5
        end_y = 2 if half == 2 else 4
        for n, y, end in ((names[0], -half, -end_y), (names[1], half, end_y)):
            g.append(L((4 * side, y), (x, y), (x, end)))
            pins[n] = (4 * side, y, (side, 0))
    ct = p.get("ct")
    if ct:
        side = -1 if ct == "pri" else 1
        g.append(L((1.6 * side, 0), (4 * side, 0)))
        pins["CT"] = (4 * side, 0, (side, 0))
    return g, pins, (-4, -5, 4, 5)


def speaker(p):
    g = [L((-3, -2), (-1, -2)), L((-3, 2), (-1, 2)),
         L((-1, -2.5), (1, -2.5), (1, 2.5), (-1, 2.5), (-1, -2.5)),
         L((1, -2.5), (4, -5), (4, 5), (1, 2.5))]
    pins = {"in1": (-3, -2, (-1, 0)), "in2": (-3, 2, (-1, 0))}
    return g, pins, (-3, -5, 4, 5)


def ic(p):
    """Box IC. params w, h, pins: {name: [side, offset]} side = left|right|top|bottom."""
    w, h = p["w"] / 2, p["h"] / 2
    g = [L((-w, -h), (w, -h), (w, h), (-w, h), (-w, -h))]
    pins = {}
    for name, (side, o) in p["pins"].items():
        x, y, d = {"left": (-w - 2, o, (-1, 0)), "right": (w + 2, o, (1, 0)),
                   "top": (o, -h - 2, (0, -1)), "bottom": (o, h + 2, (0, 1))}[side]
        g.append(L((x, y), (x - 2 * d[0], y - 2 * d[1])))
        pins[name] = (x, y, d)
    xs = [-w, w] + [v[0] for v in pins.values()]
    ys = [-h, h] + [v[1] for v in pins.values()]
    return g, pins, (min(xs), min(ys), max(xs), max(ys))


def port(p):
    g = [C(0, 0, 0.6), L((0.6, 0), (2, 0))]
    return g, {"1": (2, 0, (1, 0))}, (-0.6, -0.6, 2, 0.6)


def ground(p):
    g = [L((0, 0), (0, 1)), L((-1.6, 1), (1.6, 1)), L((-1.0, 1.6), (1.0, 1.6)),
         L((-0.4, 2.2), (0.4, 2.2))]
    return g, {"1": (0, 0, (0, -1))}, (-1.6, 0, 1.6, 2.2)


def power(p):
    g = [L((0, 0), (0, -1)), L((-1.6, -1), (1.6, -1))]
    return g, {"1": (0, 0, (0, 1))}, (-1.6, -1, 1.6, 0)


REGISTRY = {f.__name__: f for f in (resistor, capacitor, capacitor_polar, potentiometer,
                                    diode, led,
                                    switch, opamp, npn, pnp, inductor, zener, fuse, transformer, speaker, ic, port,
                                    ground, power)}


def place(kind, x, y, rot=0, flip=False, params=None):
    """Instantiate a symbol in sheet grid units. flip mirrors top/bottom first."""
    if kind not in REGISTRY:
        raise ValueError(f"unknown symbol type '{kind}'; known: {', '.join(sorted(REGISTRY))}")
    if rot not in (0, 90, 180, 270):
        raise ValueError(f"rot must be 0, 90, 180 or 270, not {rot}")
    g, pins, bb = REGISTRY[kind](params or {})
    c, s = {0: (1, 0), 90: (0, 1), 180: (-1, 0), 270: (0, -1)}[rot]

    def vec(dx, dy):
        dy = -dy if flip else dy
        return (dx * c - dy * s, dx * s + dy * c)

    def tf(px, py):
        vx, vy = vec(px, py)
        return (round(x + vx, 3), round(y + vy, 3))

    out = []
    for kind_, data in g:
        if kind_ == "circle":
            cx, cy, r = data
            out.append(("circle", (*tf(cx, cy), r)))
        else:
            out.append((kind_, [tf(*q) for q in data]))
    pins = {n: (*tf(px, py), vec(*d)) for n, (px, py, d) in pins.items()}
    a, b = tf(bb[0], bb[1]), tf(bb[2], bb[3])
    return out, pins, (min(a[0], b[0]), min(a[1], b[1]), max(a[0], b[0]), max(a[1], b[1]))
