#!/usr/bin/env python3
"""V-SHUNT Ultimate Preamp (LEFT) — the ULTIMATE layout: best of both worlds.

Comparison (2026-12-23, see RESEARCH_LOG.md):
  * OLD rev_2 layout  — compact, tone networks LOCAL to U1b (bass above,
    treble below), short wipers, but label collisions and no verification.
  * rev_4 layout      — geometry verification + clean labels + stage
    captions, but tone tiers stranded far below with a long wiper detour,
    and the NODE_B trunk routed straight through the C_LB/C_LT bodies.

THIS layout takes:
  from OLD   — local tone arrangement (bass ABOVE U1b, treble BELOW U1b),
               compact proportions, loudness RC above-right of NODE_B,
               direct short wiper risers.
  from rev_4 — label placement fixes (op-amp labels above triangles),
               stage captions, NODE labels, white bg, QA pipeline, and the
               geometry verifier (drawn-wire clusters must equal the
               netlist partition: 0 shorts / 0 splits).
Fixed here: no wire ever crosses a component body (loudness rows branch
OFF the NODE_B trunk as T-junctions instead of the trunk cutting through
the capacitors).

Design rules (AGENTS.md): netlist is source of truth
(sources/examples/vshunt_preamp_left.py, validated before drawing);
coordinates are presentation only; junction dots only at >=3-way net
meetings; white background; inspect actual output.
"""
import sys
import types
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "sources"))           # schematic_generator
sys.path.insert(0, str(REPO / "sources" / "examples"))

import schemdraw
import schemdraw.elements as elm
from schematic_generator.validate import validate_circuit

# the example module imports cairosvg at top level (unusable: no libcairo);
# only its __main__ uses it — stub before import.
sys.modules.setdefault("cairosvg", types.ModuleType("cairosvg"))
from vshunt_preamp_left import build_circuit       # noqa: E402  (source of truth)

OUT_DIR = Path(__file__).resolve().parent
SVG = OUT_DIR / "ultimate.svg"
PNG = OUT_DIR / "ultimate.png"

# ---------------------------------------------------------------- netlist QA
circuit = build_circuit()
errors = validate_circuit(circuit)
if errors:
    raise SystemExit("NETLIST INVALID:\n" + "\n".join(errors))
PINS = {}                       # (ref, pin) -> net
for comp in circuit.components:
    for pin, net in comp.pins.items():
        PINS[(comp.ref, pin)] = net
print(f"netlist OK: {len(circuit.components)} components, "
      f"{len({n for n in PINS.values()})} nets")

# ---------------------------------------------------------------- drawing
schemdraw.use("svg")
schemdraw.svgconfig.text = "text"       # plain <text> for resvg
d = schemdraw.Drawing(unit=2.2, lw=1.8)
d.config(fontsize=10)

# schemdraw keeps a drawing-level angle: after any downward .to() it stays at
# 270° and silently rotates later .at()-only elements (opamps, labels) —
# their anchors land in the wrong place. Neutralize before every add; .to()
# elements recompute their own direction from coordinates anyway.
_orig_add = d.add
def _add0(el):
    d.theta = 0
    return _orig_add(el)
d.add = _add0

WIRES = []          # drawn wire segments: ((x0,y0),(x1,y1))
TERM = {}           # ref -> {pin: (x,y)} planned connection points

def wire(*pts):
    """Orthogonal polyline through absolute points (recorded for verification)."""
    for a, b in zip(pts, pts[1:]):
        d.add(elm.Line().at(a).to(b))
        WIRES.append((a, b))

def dot(x, y):
    d.add(elm.Dot().at((x, y)))

def gnd_at(x, y_from):
    d.add(elm.Ground().at((x, y_from)))

def cap(ref, p1, p2, label, loc="top", fs=8.5):
    e = d.add(elm.Capacitor().at(p1).to(p2).label(label, loc=loc, fontsize=fs))
    TERM[ref] = {"1": tuple(e.start), "2": tuple(e.end)}
    return e

def res(ref, p1, p2, label, loc="bottom", fs=8.5):
    e = d.add(elm.Resistor().at(p1).to(p2).label(label, loc=loc, fontsize=fs))
    TERM[ref] = {"1": tuple(e.start), "2": tuple(e.end)}
    return e

# ---- title ------------------------------------------------------------
d.add(elm.Label(label="V-SHUNT ULTIMATE PREAMP (LEFT) — Option B ±10 dB | Gain +5.8 dB | NE5532 ±15 V",
                fontsize=12).at((17.0, 7.3)))

# ---- STAGE 1: input + unity buffer U1a --------------------------------
d.add(elm.Dot(open=True).at((0, 0)).label("L_IN\n(RCA)", loc="left", fontsize=10))
TERM["J_IN"] = {"1": (0, 0)}
wire((0, 0), (0.8, 0))
cap("C_in", (0.8, 0), (3.0, 0), "C_in\n1µF Film")
wire((3.0, 0), (4.2, 0))
dot(3.6, 0)                                   # U1A_INP: C_in.2 + R_bias1.1 + U1a.in+
res("R_bias1", (3.6, 0), (3.6, -1.2), "R_bias1\n47kΩ")
gnd_at(3.6, -1.2)
u1a = d.add(elm.Opamp(sign=True).at((4.2, 0)).anchor("in2"))
TERM["U1a"] = {"in+": tuple(u1a.in2), "in-": tuple(u1a.in1), "out": tuple(u1a.out)}
d.add(elm.Label(label="U1a\nNE5532", fontsize=8.5).at((u1a.center[0] + 0.3, u1a.center[1] - 1.35)))
# unity feedback: out -> up -> left -> down -> in-
wire((u1a.out[0], u1a.out[1]), (7.0, u1a.out[1]))
dot(7.0, u1a.out[1])                          # NODE_A: U1a.out + fb + main-row drop
wire((7.0, u1a.out[1]), (7.0, 1.9), (3.4, 1.9), (3.4, u1a.in1[1]), (u1a.in1[0], u1a.in1[1]))
wire((7.0, u1a.out[1]), (7.0, 0))
dot(8.4, 0)                                   # NODE_A trunk up (bass) + down (treble)
d.add(elm.Label(label="NODE A", fontsize=9).at((7.75, 0.5)))

# ---- STAGE 2: R1 into U1b in- ---------------------------------------
wire((7.0, 0), (9.2, 0))
res("R1", (9.2, 0), (11.6, 0), "R1\n4.7kΩ")
wire((11.6, 0), (13.6, 0))
dot(12.3, 0)                                  # U1B_INN: VR1 wiper lands from above
dot(13.0, 0)                                  # U1B_INN: VR2 wiper lands from below
u1b = d.add(elm.Opamp(sign=True).at((13.6, 0)).anchor("in1"))
TERM["U1b"] = {"in+": tuple(u1b.in2), "in-": tuple(u1b.in1), "out": tuple(u1b.out)}
d.add(elm.Label(label="U1b\nNE5532", fontsize=8.5).at((u1b.center[0] + 0.1, 0.8)))
res("R_bias2", tuple(u1b.in2), (13.6, -2.4), "R_bias2\n4.7kΩ")
gnd_at(13.6, -2.4)
# R2 feedback: element spans in- side -> NODE_B trunk   (netlist: 1=U1B_INN 2=NODE_B)
res("R2", (14.4, 1.6), (17, 1.6), "R2 4.7kΩ", loc="top")   # start=pin1 U1B_INN
dot(17, 1.6)                                  # T on the NODE_B trunk (R2.2 = NODE_B)
wire((14.4, 1.6), (13.6, 1.6), (13.6, 0))     # R2.1 -> down into in-

# ---- NODE_B out of U1b + the shared vertical trunk --------------------
wire((u1b.out[0], u1b.out[1]), (16.0, u1b.out[1]), (16.0, 0), (17, 0))
dot(17, 0)                                    # NODE_B: U1b.out + trunk both ways
d.add(elm.Label(label="NODE B", fontsize=9).at((17.75, -0.55)))
# trunk: bass (+4.6) ... R2 (1.6) ... main row (0) ... VR3 pin (-1.5) ... treble (-3.5)
wire((17, 4.6), (17, -3.5))
dot(17, 3.3)                                  # loudness row2 T (C_LT.1 = NODE_B)
dot(17, 2.2)                                  # loudness row1 T (C_LB.1 = NODE_B)
dot(17, -1.5)                                 # VR3 pin3 T

# ---- BASS tier ABOVE U1b (old layout's local arrangement) -------------
wire((8.4, 0), (8.4, 4.6))                    # NODE_A trunk up
res("Rs_b1", (8.4, 4.6), (10.2, 4.6), "Rs_b1 6.8kΩ", loc="bottom", fs=8)
vr1 = d.add(elm.Potentiometer().at((10.2, 4.6)).to((14.4, 4.6)).flip())
TERM["VR1"] = {"1": tuple(vr1.start), "2": tuple(vr1.tap), "3": tuple(vr1.end)}
d.add(elm.Label(label="VR1 B50K (BASS)", fontsize=8).at((12.3, 5.15)))
res("Rs_b2", (14.4, 4.6), (17, 4.6), "Rs_b2 6.8kΩ", loc="bottom", fs=8)
dot(10.2, 4.6)                                # Rs_b1.2 + VR1.1 + Cb stub
dot(14.4, 4.6)                                # VR1.3 + Rs_b2.1 + Cb stub
# Cb bridge ABOVE the bass row
wire((10.2, 4.6), (10.2, 5.9))
wire((14.4, 4.6), (14.4, 5.9))
cap("Cb", (10.2, 5.9), (14.4, 5.9), "Cb 82nF Film", loc="top", fs=8)
# VR1 wiper (tap points DOWN after flip) -> straight down to the in- wire
wire((vr1.tap[0], vr1.tap[1]), (vr1.tap[0], 0))
dot(vr1.tap[0], 0)                            # T on wire R1.2 -> in-

# ---- TREBLE tier BELOW U1b (local, short wiper) -----------------------
wire((8.4, 0), (8.4, -3.5))                   # NODE_A trunk down
cap("Ct1", (8.4, -3.5), (10.0, -3.5), "Ct1 4.7nF", loc="bottom", fs=8)
res("Rs_t1", (10.0, -3.5), (11.6, -3.5), "Rs_t1 6.8kΩ", fs=8)
vr2 = d.add(elm.Potentiometer().at((11.6, -3.5)).to((14.4, -3.5)))
TERM["VR2"] = {"1": tuple(vr2.start), "2": tuple(vr2.tap), "3": tuple(vr2.end)}
d.add(elm.Label(label="VR2 B50K (TREBLE)", fontsize=8).at((13.0, -4.15)))
res("Rs_t2", (14.4, -3.5), (16.4, -3.5), "Rs_t2 6.8kΩ", fs=8)
cap("Ct2", (16.4, -3.5), (17, -3.5), "Ct2", loc="bottom", fs=8)
# VR2 wiper (tap points UP) -> straight up to the in- wire
wire((vr2.tap[0], vr2.tap[1]), (vr2.tap[0], 0))
dot(vr2.tap[0], 0)                            # T on wire R1.2 -> in-

# ---- STAGE 3: shunt volume VR3 + loudness ABOVE-right -----------------
# VR3 horizontal at y=-1.5: pin3 on the NODE_B trunk, pin1 -> GND, wiper UP
vr3 = d.add(elm.Potentiometer().at((17, -1.5)).to((21, -1.5)))
TERM["VR3"] = {"3": tuple(vr3.start), "2": tuple(vr3.tap), "1": tuple(vr3.end)}
d.add(elm.Label(label="VR3 B50K (VOL)", fontsize=8).at((19, -2.15)))
gnd_at(21, -1.5)
# wiper -> up -> C_couple on the main row
wire((vr3.tap[0], vr3.tap[1]), (vr3.tap[0], 0))
cap("C_couple", (19, 0), (22.6, 0), "C_couple\n2.2µF")
# loudness pair branches OFF the NODE_B trunk above (T-junctions, no
# trunk-through-body crossing):
dot(17, 2.2)
cap("C_LB", (17, 2.2), (19, 2.2), "C_LB 220nF", loc="bottom", fs=8)
res("R_LB", (19, 2.2), (21.2, 2.2), "R_LB 68kΩ", loc="bottom", fs=8)
dot(17, 3.3)
cap("C_LT", (17, 3.3), (19, 3.3), "C_LT 150pF", loc="top", fs=8)
res("R_LT", (19, 3.3), (21.2, 3.3), "R_LT 120kΩ", loc="top", fs=8)
wire((21.2, 2.2), (21.2, 4.2))                 # LOUD trunk up (row2 joins at 3.3)
dot(21.2, 3.3)                                # T: R_LB/R_LT join + trunk
sw = d.add(elm.Switch().at((21.2, 4.2)).to((22.6, 4.2)).label("SW1\n(LOUD)", loc="top", fontsize=8))
TERM["SW1"] = {"1": tuple(sw.start), "2": tuple(sw.end)}
wire((22.6, 4.2), (22.6, 0))                  # down to RG_IN
dot(22.6, 0)                                  # RG_IN: C_couple.2 + Rg.1 + SW1.2

# ---- STAGE 4: gain U2a (+5.8 dB) -> out ------------------------------
res("Rg", (22.6, 0), (25.0, 0), "Rg\n8.2kΩ")
wire((25.0, 0), (25.8, 0))
u2a = d.add(elm.Opamp(sign=True).at((25.8, 0)).anchor("in1"))
TERM["U2a"] = {"in+": tuple(u2a.in2), "in-": tuple(u2a.in1), "out": tuple(u2a.out)}
d.add(elm.Label(label="U2a NE5532\n(+5.8 dB)", fontsize=8.5).at((u2a.center[0] + 0.1, 0.8)))
dot(25.8, 0)                                  # U2A_INN: Rg.2 + Rf.1 + in-
res("R_bias3", tuple(u2a.in2), (25.8, -2.4), "R_bias3\n5.6kΩ")
gnd_at(25.8, -2.4)
# Rf above
wire((25.8, 0), (25.8, 1.6))
res("Rf", (25.8, 1.6), (28.2, 1.6), "Rf 16kΩ", loc="top")
wire((28.2, 1.6), (28.8, 1.6), (28.8, u2a.out[1]))
# out -> R_out -> C_out -> L_OUT
wire((u2a.out[0], u2a.out[1]), (28.8, u2a.out[1]))
dot(28.8, u2a.out[1])                         # U2A_OUT: U2a.out + Rf.2 + R_out.1
wire((28.8, u2a.out[1]), (28.8, 0))
res("R_out", (28.8, 0), (31.2, 0), "R_out\n100Ω")
cap("C_out", (31.2, 0), (33.8, 0), "C_out\n4.7µF Film")
d.add(elm.Dot(open=True).at((33.8, 0)).label("L_OUT\n(RCA)", loc="right", fontsize=10))
TERM["J_OUT"] = {"1": (33.8, 0)}

# ---- stage captions ---------------------------------------------------
for x, txt in [(3.6, "STAGE 1 · UNITY BUFFER"),
               (12.3, "STAGE 2 · BAXANDALL TONE  ±10 dB"),
               (19.5, "STAGE 3 · SHUNT VOLUME + LOUDNESS"),
               (27.5, "STAGE 4 · GAIN  +5.8 dB")]:
    d.add(elm.Label(label=txt, fontsize=9).at((x, -5.5)))

# ============================================================ VERIFICATION
# Cluster every planned terminal against the actual drawn wire graph.
EPS = 0.03
points = []
for ref, pins in TERM.items():
    for pin, p in pins.items():
        points.append((float(p[0]), float(p[1])))
for a, b in WIRES:
    points.append((float(a[0]), float(a[1])))
    points.append((float(b[0]), float(b[1])))
uniq = []
for p in points:
    if not any(abs(p[0]-q[0]) < 1e-9 and abs(p[1]-q[1]) < 1e-9 for q in uniq):
        uniq.append(p)
idx = {p: i for i, p in enumerate(uniq)}
parent = list(range(len(uniq)))
def find(i):
    while parent[i] != i:
        parent[i] = parent[parent[i]]
        i = parent[i]
    return i
def union(i, j):
    ri, rj = find(i), find(j)
    if ri != rj:
        parent[ri] = rj

def on_seg(p, a, b, eps=EPS):
    ax, ay = a; bx, by = b; px, py = p
    cross = (bx-ax)*(py-ay) - (by-ay)*(px-ax)
    if abs(cross) > eps * max(1.0, abs(bx-ax)+abs(by-ay)):
        return False
    dotp = (px-ax)*(bx-ax) + (py-ay)*(by-ay)
    len2 = (bx-ax)**2 + (by-ay)**2
    return -eps*eps <= dotp <= len2 + eps*eps

for a, b in WIRES:
    union(idx[(float(a[0]), float(a[1]))], idx[(float(b[0]), float(b[1]))])
for i, p in enumerate(uniq):
    for j in range(i+1, len(uniq)):
        q = uniq[j]
        if abs(p[0]-q[0]) <= EPS and abs(p[1]-q[1]) <= EPS:
            union(i, j)
for i, p in enumerate(uniq):
    for a, b in WIRES:
        if on_seg(p, (float(a[0]), float(a[1])), (float(b[0]), float(b[1]))):
            union(i, idx[(float(a[0]), float(a[1]))])

# GND: all ground symbols imply one implicit net -> merge their clusters
gnd_roots = {find(idx[TERM[r][p]]) for (r, p), n in PINS.items() if n == "GND"}
gl = list(gnd_roots)
if gl:
    base_pt = next(i for i in range(len(uniq)) if find(i) == gl[0])
    for c in gl[1:]:
        pt_c = next(i for i in range(len(uniq)) if find(i) == c)
        union(base_pt, pt_c)

missing_terms = [r for r in PINS if r[0] not in TERM]
if missing_terms:
    raise SystemExit(f"VERIFICATION FAIL: no terminal recorded for {missing_terms}")

cluster_nets = {}
net_clusters = {}
for (ref, pin), net in PINS.items():
    p = TERM[ref][pin]
    root = find(idx[(float(p[0]), float(p[1]))])
    cluster_nets.setdefault(root, set()).add(net)
    net_clusters.setdefault(net, set()).add(root)

shorts = {c: ns for c, ns in cluster_nets.items() if len(ns) > 1}
splits = {n: cs for n, cs in net_clusters.items() if len(cs) > 1}
if shorts or splits:
    for c, ns in shorts.items():
        members = [uniq[i] for i in range(len(uniq)) if find(i) == c]
        print(f"  SHORT cluster nets={sorted(ns)} members={members}")
    for n, cs in splits.items():
        print(f"  SPLIT: net {n} over {len(cs)} clusters at "
              f"{[uniq[next(i for i in range(len(uniq)) if find(i)==c)] for c in cs]}")
    raise SystemExit(f"GEOMETRY VERIFICATION FAIL: {len(shorts)} shorts, {len(splits)} splits")

print(f"GEOMETRY VERIFICATION PASS: {len(PINS)} terminals, {len(WIRES)} wire segments, "
      f"{len(net_clusters)} nets <-> {len(cluster_nets)} clusters bijective, 0 shorts, 0 splits")

# ---------------------------------------------------------------- export
d.save(str(SVG))
print("saved", SVG)

svg = SVG.read_text()
if 'data-qa-bg="white"' not in svg:
    import re
    svg = re.sub(r"(<svg[^>]*>)", r'\1<rect data-qa-bg="white" x="-100" y="-100" '
                  r'width="99999" height="99999" fill="white"/>', svg, count=1)
    SVG.write_text(svg)

# content audit: every netlist refdes + key values must appear as text
# (ports display their net name — L_IN/L_OUT — instead of the J_* refdes)
need = [c.ref for c in circuit.components if c.kind != "port"] + [
    "NE5532", "B50K", "47k", "4.7k", "6.8k", "82nF", "4.7nF", "220nF",
    "68k", "150pF", "120k", "2.2µF", "8.2k", "16k", "5.6k", "100", "4.7µF",
    "1µF", "NODE A", "NODE B", "BASS", "TREBLE", "VOL", "LOUD",
    "L_IN", "L_OUT", "+5.8 dB", "±15 V"]
missing = [n for n in need if n not in svg]
print("content audit:", "PASS — all labels present" if not missing else f"FAIL missing {missing}")
if missing:
    raise SystemExit(1)

# wire-through-component-body check: a wire may only touch a passive at its
# two terminals — any crossing strictly INSIDE the body span fails (this is
# exactly the rev_4 trunkB-through-C_LB bug, guarded by construction).
def seg_intersect_point(p1, p2, q1, q2):
    x1, y1 = p1; x2, y2 = p2; x3, y3 = q1; x4, y4 = q2
    den = (x1-x2)*(y3-y4) - (y1-y2)*(x3-x4)
    if abs(den) < 1e-12:
        return None                            # parallel/collinear: handled elsewhere
    t = ((x1-x3)*(y3-y4) - (y1-y3)*(x3-x4)) / den
    u = -((x1-x2)*(y1-y3) - (y1-y2)*(x1-x3)) / den
    if 0 <= t <= 1 and 0 <= u <= 1:
        return (x1 + t*(x2-x1), y1 + t*(y2-y1))
    return None

violations = []
for ref in list(TERM):
    if ref.startswith(("U", "J_", "VR")):      # opamps/pots/ports: pin-based already
        continue
    q1, q2 = TERM[ref]["1"], TERM[ref]["2"]
    for a, b in WIRES:
        # skip wires that END at either terminal of this component
        if (abs(a[0]-q1[0]) < EPS and abs(a[1]-q1[1]) < EPS) or \
           (abs(a[0]-q2[0]) < EPS and abs(a[1]-q2[1]) < EPS) or \
           (abs(b[0]-q1[0]) < EPS and abs(b[1]-q1[1]) < EPS) or \
           (abs(b[0]-q2[0]) < EPS and abs(b[1]-q2[1]) < EPS):
            continue
        hit = seg_intersect_point(a, b, q1, q2)
        if hit is None:
            continue
        # crossing allowed only if it lands ON a terminal (T-branch there)
        if min(abs(hit[0]-q1[0])+abs(hit[1]-q1[1]),
               abs(hit[0]-q2[0])+abs(hit[1]-q2[1])) > 0.15:
            violations.append((ref, a, b, tuple(round(v, 2) for v in hit)))
if violations:
    for v in violations:
        print("  BODY-CROSSING:", v)
    raise SystemExit(f"BODY CROSSING FAIL: {len(violations)}")
print("body-crossing check PASS: no wire runs through a component body")

# ---------------------------------------------------------------- PNG render
# resvg recipe (learned in REPORT_09 + rev_ultimate QA): strip the root pt
# units, and REPLACE the generic font-family="sans" — resvg cannot resolve it
# ("No match for sans" -> all text silently dropped). Load DejaVu explicitly.
import io
import matplotlib.font_manager as _fm
from resvg_py import svg_to_bytes
import PIL.Image

_font_dir = Path(_fm.__file__).resolve().parent / "mpl-data" / "fonts" / "ttf"
_render_svg = svg.replace('pt"', '"', 2)  # root height+width carry pt
_render_svg = _render_svg.replace('font-family="sans"', 'font-family="DejaVu Sans"')
_png = svg_to_bytes(svg_string=_render_svg, skip_system_fonts=True,
                    font_dirs=[str(_font_dir)], font_family="DejaVu Sans")
_img = PIL.Image.open(io.BytesIO(bytes(_png))).convert("RGBA")
_w, _h = _img.size
_img = _img.resize((2400, round(_h * 2400 / _w)), PIL.Image.LANCZOS)
_canvas = PIL.Image.new("RGB", _img.size, "white")
_canvas.paste(_img, (0, 0), _img)            # alpha over white
_canvas.save(PNG)
_px = _canvas.load()
_corners = [_px[3, 3], _px[_canvas.size[0]-4, 3],
            _px[3, _canvas.size[1]-4], _px[_canvas.size[0]-4, _canvas.size[1]-4]]
if any(c != (255, 255, 255) for c in _corners):
    raise SystemExit(f"PNG corner check FAIL: {_corners}")
_dark = sum(1 for p in _canvas.getdata() if sum(p) < 384)
print(f"saved {PNG} {_canvas.size} corners white, "
      f"ink {_dark/(_canvas.size[0]*_canvas.size[1]):.4f}")
