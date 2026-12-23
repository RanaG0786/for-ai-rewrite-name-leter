#!/usr/bin/env python3
"""V-SHUNT Ultimate Preamp (LEFT) — fresh layout, drawn from the netlist.

Design rules (AGENTS.md):
  * Netlist is the source of truth: build_circuit() from
    sources/examples/vshunt_preamp_left.py, validated before drawing.
  * Coordinates are presentation only; topology never bends for looks.
  * White background injected after render.
  * VERIFICATION: after drawing, every component terminal's planned point is
    clustered against the actual drawn wire graph (coincident endpoints +
    T-junction point-on-segment). The cluster partition must equal the
    netlist net partition exactly — catches missing wires and shorts
    geometrically, independent of visuals.

Layout (mine, deliberately different from the old build_vshunt.py):
  * ONE main signal row at y=0: L_IN -> C_in -> U1a -> R1 -> U1b ->
    (NODE_B) -> VR3 wiper -> C_couple -> Rg -> U2a -> R_out -> C_out -> L_OUT
  * Tone networks (bass + treble) as two tiers BELOW the main row at
    y=-4 / y=-8, fed by shared vertical trunks from NODE_A (x=8.4) and
    NODE_B (x=17) — no hop-arcs needed; routing avoids all crossings.
  * Loudness RC pair + SW1 below-right of NODE_B (y=-2.2 / -3.4).
  * Feedbacks (U1a unity, R2, Rf) above the main row.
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
SVG = OUT_DIR / "my_layout.svg"
PNG = OUT_DIR / "my_layout.png"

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
                fontsize=12).at((16.5, 3.6)))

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
dot(8.4, 0)                                   # NODE_A trunk to tone tiers
d.add(elm.Label(label="NODE A", fontsize=9).at((7.75, 0.5)))

# ---- STAGE 2a: R1 into U1b in- ---------------------------------------
wire((7.0, 0), (9.2, 0))
res("R1", (9.2, 0), (11.6, 0), "R1\n4.7kΩ")
wire((11.6, 0), (13.6, 0))
u1b = d.add(elm.Opamp(sign=True).at((13.6, 0)).anchor("in1"))
TERM["U1b"] = {"in+": tuple(u1b.in2), "in-": tuple(u1b.in1), "out": tuple(u1b.out)}
d.add(elm.Label(label="U1b\nNE5532", fontsize=8.5).at((u1b.center[0] + 0.1, 0.8)))
res("R_bias2", tuple(u1b.in2), (13.6, -2.4), "R_bias2\n4.7kΩ")
gnd_at(13.6, -2.4)
# R2 feedback: NODE_B -> above -> down into in-   (netlist R2: 1=U1B_INN 2=NODE_B)
wire((17, 0), (17, 1.6))
res("R2", (14.4, 1.6), (17, 1.6), "R2 4.7kΩ", loc="top")   # start=pin1 (U1B_INN) end=pin2 (NODE_B)
wire((14.4, 1.6), (13.6, 1.6), (13.6, 0))
dot(12.9, 0)                                  # U1B_INN: R1.2 + wiper bus + wire to in-
wire((12.9, -1.5), (12.9, 0))

# ---- NODE_B out of U1b -----------------------------------------------
wire((u1b.out[0], u1b.out[1]), (16.0, u1b.out[1]), (16.0, 0), (17, 0))
dot(17, 0)                                    # NODE_B: U1b.out + R2 + trunks + VR3
d.add(elm.Label(label="NODE B", fontsize=9).at((17.75, -0.55)))

# ---- STAGE 2 tone: shared trunks down from NODE_A / NODE_B -----------
wire((8.4, 0), (8.4, -8))                     # NODE_A trunk (bass joins -4, treble at -8)
dot(8.4, -4)
wire((17, 0), (17, -8))                       # NODE_B trunk (bass -4, VR3 pin -1.5, treble -8)
dot(17, -4)

# bass tier y=-4:  Rs_b1 - VR1 - Rs_b2   (+ Cb bridge below)
res("Rs_b1", (8.4, -4), (10.8, -4), "Rs_b1 6.8kΩ", fs=8)
vr1 = d.add(elm.Potentiometer().at((10.8, -4)).to((14.6, -4)))
TERM["VR1"] = {"1": tuple(vr1.start), "2": tuple(vr1.tap), "3": tuple(vr1.end)}
d.add(elm.Label(label="VR1 B50K (BASS)", fontsize=8).at((12.7, -4.95)))
res("Rs_b2", (14.6, -4), (17, -4), "Rs_b2 6.8kΩ", fs=8)
dot(10.8, -4)
dot(14.6, -4)
wire((10.8, -4), (10.8, -5.3))                # stub down to Cb.1
wire((14.6, -4), (14.6, -5.3))                # stub down to Cb.2  (Cb body itself is the barrier)
cap("Cb", (10.8, -5.3), (14.6, -5.3), "Cb 82nF Film", loc="bottom", fs=8)
# VR1 wiper UP to bus y=-1.5
wire((vr1.tap[0], vr1.tap[1]), (vr1.tap[0], -1.5))
dot(vr1.tap[0], -1.5)

# treble tier y=-8:  Ct1 - Rs_t1 - VR2(flip, wiper down) - Rs_t2 - Ct2
cap("Ct1", (8.4, -8), (10.0, -8), "Ct1 4.7nF", loc="bottom", fs=8)
res("Rs_t1", (10.0, -8), (12.2, -8), "Rs_t1 6.8kΩ", fs=8)
vr2 = d.add(elm.Potentiometer().at((12.2, -8)).to((15.0, -8)).flip())
TERM["VR2"] = {"1": tuple(vr2.start), "2": tuple(vr2.tap), "3": tuple(vr2.end)}
d.add(elm.Label(label="VR2 B50K (TREBLE)", fontsize=8).at((11.3, -9.2)))
res("Rs_t2", (15.0, -8), (16.4, -8), "Rs_t2 6.8kΩ", fs=8)
cap("Ct2", (16.4, -8), (17, -8), "Ct2", loc="bottom", fs=8)
# VR2 wiper DOWN -> left around the bass tier -> up to bus
wire((vr2.tap[0], vr2.tap[1]), (vr2.tap[0], -9.6), (7.4, -9.6), (7.4, -1.5), (12.9, -1.5))

# ---- STAGE 3: shunt volume VR3 + loudness -----------------------------
# VR3 horizontal at y=-1.5: pin3 (NODE_B trunk) left, pin1 -> GND right, wiper UP
vr3 = d.add(elm.Potentiometer().at((17, -1.5)).to((21, -1.5)))
TERM["VR3"] = {"3": tuple(vr3.start), "2": tuple(vr3.tap), "1": tuple(vr3.end)}
dot(17, -1.5)
d.add(elm.Label(label="VR3 B50K (VOL)", fontsize=8).at((19, -2.15)))
gnd_at(21, -1.5)
# wiper -> up -> C_couple on main row
wire((vr3.tap[0], vr3.tap[1]), (vr3.tap[0], 0))
cap("C_couple", (19, 0), (21.8, 0), "C_couple\n2.2µF")
# loudness pair drops from NODE_B at x=16.0
wire((16.0, 0), (16.0, -3.4))
dot(16.0, -2.2)
cap("C_LB", (16.0, -2.2), (18.0, -2.2), "C_LB 220nF", loc="bottom", fs=8)
res("R_LB", (18.0, -2.2), (20.4, -2.2), "R_LB 68kΩ", fs=8)
cap("C_LT", (16.0, -3.4), (18.0, -3.4), "C_LT 150pF", loc="bottom", fs=8)
res("R_LT", (18.0, -3.4), (20.4, -3.4), "R_LT 120kΩ", fs=8)
wire((20.4, -3.4), (20.4, -1.0))
dot(20.4, -2.2)
sw = d.add(elm.Switch().at((20.4, -1.0)).to((21.8, -1.0)).label("SW1\n(LOUD)", loc="bottom", fontsize=8))
TERM["SW1"] = {"1": tuple(sw.start), "2": tuple(sw.end)}
wire((21.8, -1.0), (21.8, 0))
dot(21.8, 0)                                  # RG_IN: C_couple.2 + Rg.1 + SW1.2

# ---- STAGE 4: gain U2a (+5.8 dB) -> out ------------------------------
res("Rg", (21.8, 0), (24.2, 0), "Rg\n8.2kΩ")
wire((24.2, 0), (25.0, 0))
u2a = d.add(elm.Opamp(sign=True).at((25.0, 0)).anchor("in1"))
TERM["U2a"] = {"in+": tuple(u2a.in2), "in-": tuple(u2a.in1), "out": tuple(u2a.out)}
d.add(elm.Label(label="U2a NE5532\n(+5.8 dB)", fontsize=8.5).at((u2a.center[0] + 0.1, 0.8)))
dot(25.0, 0)
res("R_bias3", tuple(u2a.in2), (25.0, -2.4), "R_bias3\n5.6kΩ")
gnd_at(25.0, -2.4)
# Rf above  (netlist: 1=U2A_INN 2=U2A_OUT)
wire((25.0, 0), (25.0, 1.6))
res("Rf", (25.0, 1.6), (27.4, 1.6), "Rf 16kΩ", loc="top")
wire((27.4, 1.6), (28.0, 1.6), (28.0, u2a.out[1]))
# out -> R_out -> C_out -> L_OUT
wire((u2a.out[0], u2a.out[1]), (28.0, u2a.out[1]))
dot(28.0, u2a.out[1])
wire((28.0, u2a.out[1]), (28.0, 0))
res("R_out", (28.0, 0), (30.4, 0), "R_out\n100Ω")
cap("C_out", (30.4, 0), (33.0, 0), "C_out\n4.7µF Film")
d.add(elm.Dot(open=True).at((33.0, 0)).label("L_OUT\n(RCA)", loc="right", fontsize=10))
TERM["J_OUT"] = {"1": (33.0, 0)}

# ---- stage captions ---------------------------------------------------
for x, txt in [(3.6, "STAGE 1 · UNITY BUFFER"),
               (12.7, "STAGE 2 · BAXANDALL TONE  ±10 dB"),
               (19.0, "STAGE 3 · SHUNT VOLUME + LOUDNESS"),
               (27.5, "STAGE 4 · GAIN  +5.8 dB")]:
    d.add(elm.Label(label=txt, fontsize=9).at((x, -10.8)))

# ============================================================ VERIFICATION
# Cluster every planned terminal against the actual drawn wire graph.
EPS = 0.03
points = []                 # all distinct points of interest
for ref, pins in TERM.items():
    for pin, p in pins.items():
        points.append((float(p[0]), float(p[1])))
for a, b in WIRES:
    points.append((float(a[0]), float(a[1])))
    points.append((float(b[0]), float(b[1])))
# dedupe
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

# 1) wire endpoints connect
for a, b in WIRES:
    union(idx[(float(a[0]), float(a[1]))], idx[(float(b[0]), float(b[1]))])
# 2) coincident points (terminals on wire ends, terminal-terminal)
for i, p in enumerate(uniq):
    for j in range(i+1, len(uniq)):
        q = uniq[j]
        if abs(p[0]-q[0]) <= EPS and abs(p[1]-q[1]) <= EPS:
            union(i, j)
# 3) point-on-segment T-junctions (terminal or wire end lying on a wire)
for i, p in enumerate(uniq):
    for a, b in WIRES:
        if on_seg(p, (float(a[0]), float(a[1])), (float(b[0]), float(b[1]))):
            union(i, idx[(float(a[0]), float(a[1]))])

# GND: all four ground symbols imply one implicit net -> merge their clusters
gnd_clusters = {find(idx[TERM[r][p]]) for (r, p), n in
                ((k, v) for k, v in PINS.items()) if n == "GND"}
for c in gnd_clusters:
    for i in range(len(uniq)):
        if find(i) == c:
            pass
# (merge by re-unioning representatives)
gl = list(gnd_clusters)
base_pt = next((i for i in range(len(uniq)) if find(i) == gl[0]), None)
if base_pt is None:
    raise SystemExit(f"GND merge debug fail: base root {gl[0]} has no point")
for c in gl[1:]:
    pt_c = next((i for i in range(len(uniq)) if find(i) == c), None)
    if pt_c is None:
        raise SystemExit(f"GND merge debug fail: c root {c} has no point")
    union(base_pt, pt_c)          # find() recomputed inside union — root may have changed

# ---- checks: partition equality ---------------------------------------
missing_terms = [r for r in PINS if r[0] not in TERM]
if missing_terms:
    raise SystemExit(f"VERIFICATION FAIL: no terminal recorded for {missing_terms}")

cluster_nets = {}           # root -> set(net)
net_clusters = {}           # net -> set(root)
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
        nets_of = {PINS[k] for k in PINS
                   if any(abs(TERM[k[0]][k[1]][0]-m[0]) < 1e-6 and
                          abs(TERM[k[0]][k[1]][1]-m[1]) < 1e-6 for m in members)}
        print(f"  SHORT cluster nets={sorted(ns)} members={members}")
    for n, cs in splits.items():
        print(f"  SPLIT: net {n} spread over {len(cs)} clusters "
              f"at {[uniq[next(i for i in range(len(uniq)) if find(i)==c)] for c in cs]}")
    raise SystemExit(f"GEOMETRY VERIFICATION FAIL: {len(shorts)} shorts, {len(splits)} splits")

n_nets = len(net_clusters)
n_clusters = len(cluster_nets)
print(f"GEOMETRY VERIFICATION PASS: {len(PINS)} terminals, {len(WIRES)} wire segments, "
      f"{n_nets} nets <-> {n_clusters} clusters bijective, 0 shorts, 0 splits")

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
