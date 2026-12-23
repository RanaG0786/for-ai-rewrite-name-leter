#!/usr/bin/env python3
"""Geometric net verifier for circuitgen SVG output.

Checks:
  1. Every wire segment cluster (geometric connectivity) has exactly one data-net.
  2. Every netlist net's component pins land in ONE geometric cluster.
  3. No two distinct nets share a cluster (no accidental shorts).
Connection rules: endpoint==endpoint, endpoint-on-interior (T-junction),
interior-crossing only if a junction dot exists there.
"""
import re, sys, math, json
from collections import defaultdict

EPS = 1.5  # px tolerance

def parse_svg(svg):
    wires = []   # (net, [pts])
    for m in re.finditer(r'<path class="wire" data-net="([^"]+)" d="([^"]+)"', svg):
        net, d = m.group(1), m.group(2)
        wires.append((net, flatten(d)))
    junctions = []
    for m in re.finditer(r'<circle class="junction" data-net="([^"]+)" cx="([-\d.]+)" cy="([-\d.]+)"', svg):
        junctions.append((m.group(1), (float(m.group(2)), float(m.group(3)))))
    comps = []
    pat = (r'<g data-component="([^"]+)" data-type="([^"]+)">\s*'
           r'(?:<g transform="rotate\(([-\d.]+)\s+([\d.-]+)\s+([\d.-]+)\)">\s*)?'
           r'<g transform="translate\(([-\d.]+)\s+([-\d.]+)\)(?:\s+rotate\(([-\d.]+)\))?'
           r'(?:\s+scale\(([-\d.]+)(?:\s+([-\d.]+))?\))?"')
    for m in re.finditer(pat, svg):
        outer_ang = float(m.group(3) or 0)
        ox, oy = float(m.group(4) or 0), float(m.group(5) or 0)
        comps.append((m.group(1), m.group(2), float(m.group(6)), float(m.group(7)),
                      float(m.group(8) or 0), float(m.group(9) or 1),
                      float(m.group(10) or m.group(9) or 1), outer_ang, ox, oy))
    return wires, junctions, comps

def flatten(d):
    """Convert SVG path d to polyline points (samples curves)."""
    toks = re.findall(r'[MLCZmlcz]|[-\d.]+', d)
    pts, i, cur, start, cmd = [], 0, (0.0, 0.0), (0.0, 0.0), None
    while i < len(toks):
        t = toks[i]
        if t in 'MLCZmlcz':
            cmd = t.upper(); i += 1
            if cmd == 'Z':
                pts.append(start); cur = start; continue
            continue
        if cmd == 'M' or cmd == 'L':
            cur = (float(toks[i]), float(toks[i+1])); i += 2
            if cmd == 'M': start = cur
            pts.append(cur)
        elif cmd == 'C':
            p1 = (float(toks[i]), float(toks[i+1]))
            p2 = (float(toks[i+2]), float(toks[i+3]))
            p3 = (float(toks[i+4]), float(toks[i+5])); i += 6
            for k in range(1, 9):
                s = k / 8
                x = ((1-s)**3*cur[0] + 3*(1-s)**2*s*p1[0] + 3*(1-s)*s*s*p2[0] + s**3*p3[0])
                y = ((1-s)**3*cur[1] + 3*(1-s)**2*s*p1[1] + 3*(1-s)*s*s*p2[1] + s**3*p3[1])
                pts.append((x, y))
            cur = p3
        else:
            i += 1
    return pts

def seg(p, q):
    return (p, q)

def on_segment(pt, a, b, eps=EPS):
    ax, ay = a; bx, by = b; px, py = pt
    dx, dy = bx-ax, by-ay
    L2 = dx*dx + dy*dy
    if L2 == 0:
        return math.hypot(px-ax, py-ay) <= eps
    t = ((px-ax)*dx + (py-ay)*dy) / L2
    if t < -0.01 or t > 1.01:
        return False
    cx, cy = ax + t*dx, ay + t*dy
    return math.hypot(px-cx, py-cy) <= eps

def pt_eq(a, b, eps=EPS):
    return math.hypot(a[0]-b[0], a[1]-b[1]) <= eps

def build_clusters(wires, junctions, comps, pin_pts):
    # union-find over wire indices + pin points
    parent = list(range(len(wires) + len(pin_pts)))
    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]; x = parent[x]
        return x
    def union(a, b):
        ra, rb = find(a), find(b)
        if ra != rb: parent[ra] = rb

    ends = []
    for i, (net, pts) in enumerate(wires):
        ends.append((pts[0], pts[-1]))

    # wire-wire connections
    for i in range(len(wires)):
        ni, pi = wires[i]
        ei = {tuple(p) for p in (pi[0], pi[-1])}
        si = set(map(tuple, pi))
        for j in range(i+1, len(wires)):
            nj, pj = wires[j]
            ej = {tuple(p) for p in (pj[0], pj[-1])}
            sj = set(map(tuple, pj))
            conn = False
            # endpoint-endpoint
            if ei & ej: conn = True
            # endpoint on other interior
            if not conn:
                for e in ei:
                    for k in range(len(pj)-1):
                        if on_segment(e, pj[k], pj[k+1]): conn = True; break
                for e in ej:
                    for k in range(len(pi)-1):
                        if on_segment(e, pi[k], pi[k+1]): conn = True; break
            # interior crossing WITH junction dot
            if not conn:
                for (jx, jy) in [p for _, p in junctions]:
                    jp = (jx, jy)
                    in_i = any(on_segment(jp, pi[k], pi[k+1]) for k in range(len(pi)-1))
                    in_j = any(on_segment(jp, pj[k], pj[k+1]) for k in range(len(pj)-1))
                    if in_i and in_j: conn = True; break
            if conn: union(i, j)

    # pin-wire connections (pin belongs to wire if wire endpoint at pin)
    for pi_idx, (cid, pinname, pxy) in enumerate(pin_pts):
        w_idx = len(wires) + pi_idx
        for i, (net, pts) in enumerate(wires):
            if any(pt_eq(pxy, p) for p in (pts[0], pts[-1])) or \
               any(on_segment(pxy, pts[k], pts[k+1]) for k in range(len(pts)-1)):
                union(w_idx, i)
    return find

def main(svg_path, netlist_path):
    svg = open(svg_path).read()
    netlist = json.load(open(netlist_path))
    wires, junctions, comps = parse_svg(svg)

    # pin positions from circuitgen model
    from circuitgen import validate
    model = validate(netlist).model
    SCALE = 24.0  # grid unit -> px (verified: resistor pins +/-2 units = +/-48px)
    comp_place = {c[0]: c for c in comps}
    pin_pts = []
    for cid, comp in model.components.items():
        if cid not in comp_place:
            print(f'WARN: component {cid} not found in SVG'); continue
        place = comp_place[cid]
        _, _, tx, ty, rot, sx, sy = place[:7]
        outer_ang, ox, oy = place[7], place[8], place[9]
        spec = model.symbols[cid]
        rad = math.radians(rot)
        orad = math.radians(outer_ang)
        for ps in spec.pins:
            lx, ly = ps.x * SCALE * sx, ps.y * SCALE * sy
            rx = lx*math.cos(rad) - ly*math.sin(rad)
            ry = lx*math.sin(rad) + ly*math.cos(rad)
            wx, wy = tx + rx, ty + ry
            if outer_ang:
                dx, dy = wx - ox, wy - oy
                wx = ox + dx*math.cos(orad) - dy*math.sin(orad)
                wy = oy + dx*math.sin(orad) + dy*math.cos(orad)
            pin_pts.append((cid, ps.name, (wx, wy)))

    find = build_clusters(wires, junctions, comps, pin_pts)

    # cluster -> nets (from wire labels)
    cl_nets = defaultdict(set)
    for i, (net, pts) in enumerate(wires):
        cl_nets[find(i)].add(net)
    shorts = {c: n for c, n in cl_nets.items() if len(n) > 1}
    print(f'wires={len(wires)} junctions={len(junctions)} components={len(comps)} pins={len(pin_pts)}')
    print(f'geometric clusters with wires: {len(cl_nets)}')
    if shorts:
        print('FAIL: cluster(s) containing multiple nets (accidental short):')
        for c, n in shorts.items(): print('  ', sorted(n))
    else:
        print('PASS: no two different data-nets share a geometric cluster')

    # netlist net -> cluster of its pins
    net_pin_cluster = defaultdict(set)
    net_pin_missing = defaultdict(list)
    for cid, comp in model.components.items():
        for pname, pnet in comp.pins.items():
            hit = [i for i, (c2, pn, _) in enumerate(pin_pts) if c2 == cid and pn == pname]
            if not hit:
                net_pin_missing[pnet].append(f'{cid}.{pname}'); continue
            net_pin_cluster[pnet].add(find(len(wires) + hit[0]))
    ok = True
    for pnet, cls in sorted(net_pin_cluster.items()):
        if len(cls) > 1:
            ok = False
            print(f'FAIL: net {pnet} pins split across {len(cls)} disconnected clusters')
    for pnet, miss in net_pin_missing.items():
        print(f'WARN: pins not located in SVG for net {pnet}: {miss}')
    # cross-check: no geometric cluster may hold pins of TWO different netlist nets
    cl_pin_nets = defaultdict(set)
    for cid, comp in model.components.items():
        for pname, pnet in comp.pins.items():
            hit = [i for i, (c2, pn, _) in enumerate(pin_pts) if c2 == cid and pn == pname]
            if hit:
                cl_pin_nets[find(len(wires) + hit[0])].add(pnet)
    cross = {c: n for c, n in cl_pin_nets.items() if len(n) > 1}
    if cross:
        ok = False
        print('FAIL: geometric cluster mixes netlist nets (real short or mislabel):')
        for c, n in cross.items(): print('  ', sorted(n))
    else:
        print('PASS: no geometric cluster mixes two different netlist nets')
    if ok:
        print('PASS: every netlist net maps to a single connected geometric cluster')
    return 0 if (ok and not shorts) else 1

if __name__ == '__main__':
    sys.exit(main(sys.argv[1], sys.argv[2]))
