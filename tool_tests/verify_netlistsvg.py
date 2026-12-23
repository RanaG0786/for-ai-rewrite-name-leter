#!/usr/bin/env python3
"""Geometric net verifier for netlistsvg SVG output (Yosys JSON in, SVG out).

Same three checks as verify_svg_nets.py:
  1. a geometric cluster never carries two different net classes (no wire shorts)
  2. no cluster holds pins of two different netlist nets (no pin-level shorts)
  3. every netlist net maps to exactly one connected cluster
netlistsvg marks wires/junctions with class="net_<bit>", cells with
id="cell_<name>" + inner <g s:pid=".." s:x=".." s:y=".."> pins.
"""
import sys, json, re, math
from collections import defaultdict
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from verify_svg_nets import flatten, on_segment, pt_eq, EPS

def parse(svg):
    wires = []  # (netbit, pts)
    # netlistsvg emits one <line> per ELK edge segment
    for m in re.finditer(r'<line x1="([-\d.]+)" x2="([-\d.]+)" y1="([-\d.]+)" y2="([-\d.]+)" class="net_(\d+)"', svg):
        wires.append((m.group(5), [(float(m.group(1)), float(m.group(3))),
                                   (float(m.group(2)), float(m.group(4)))]))
    for m in re.finditer(r'<path[^>]*class="net_(\d+)"[^>]*d="([^"]+)"', svg):
        wires.append((m.group(1), flatten(m.group(2))))
    junctions = []
    for m in re.finditer(r'<circle cx="([-\d.]+)" cy="([-\d.]+)"[^>]*class="net_(\d+)"', svg):
        junctions.append((m.group(3), (float(m.group(1)), float(m.group(2)))))
    # cells: id="cell_X" group with s:type (skip inputExt/outputExt port glyphs)
    cells = {}
    for m in re.finditer(r'<g s:type="([^"]+)"[^>]*transform="translate\(([-\d.]+)[\s,]+([-\d.]+)\)"[^>]*id="cell_([^"]+)">(.*?)(?=<g s:type=|</svg>)', svg, re.S):
        stype, tx, ty, cid, body = m.group(1), float(m.group(2)), float(m.group(3)), m.group(4), m.group(5)
        if stype in ('inputExt', 'outputExt'):
            continue
        pins = {}
        for pm in re.finditer(r'<g s:x="([-\d.]+)" s:y="([-\d.]+)" s:pid="([^"]+)"', body):
            pins[pm.group(3)] = (tx + float(pm.group(1)), ty + float(pm.group(2)))
        cells[cid] = (stype, pins)
    return wires, junctions, cells

def main(svg_path, netlist_path):
    svg = open(svg_path).read()
    netlist = json.load(open(netlist_path))
    wires, junctions, cells = parse(svg)
    mod = next(iter(netlist['modules'].values()))

    # expected: bit -> set of "cell.pin"
    bit_pins = defaultdict(set)
    for cid, cell in mod['cells'].items():
        for pname, bits in cell['connections'].items():
            for b in bits:
                bit_pins[str(b)].add(f'{cid}.{pname}')

    parent = list(range(len(wires)))
    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]; x = parent[x]
        return x
    def union(a, b):
        ra, rb = find(a), find(b)
        if ra != rb: parent[ra] = rb

    # wire-wire
    for i in range(len(wires)):
        _, pi = wires[i]
        ei = [pi[0], pi[-1]]
        for j in range(i+1, len(wires)):
            _, pj = wires[j]
            ej = [pj[0], pj[-1]]
            conn = any(pt_eq(a, b) for a in ei for b in ej)
            if not conn:
                conn = any(on_segment(e, pj[k], pj[k+1]) for e in ei for k in range(len(pj)-1)) or \
                       any(on_segment(e, pi[k], pi[k+1]) for e in ej for k in range(len(pi)-1))
            if not conn:
                for _, jp in junctions:
                    if any(on_segment(jp, pi[k], pi[k+1]) for k in range(len(pi)-1)) and \
                       any(on_segment(jp, pj[k], pj[k+1]) for k in range(len(pj)-1)):
                        conn = True; break
            if conn: union(i, j)

    # pin -> wire
    pin_cluster = {}   # (cell,pin) -> root
    pin_net = {}       # (cell,pin) -> bit
    missing = []
    for cid, (stype, pins) in cells.items():
        for pname, pxy in pins.items():
            key = f'{cid}.{pname}'
            bit = None
            for b, ps in bit_pins.items():
                if key in ps: bit = b
            if bit is None:
                continue  # port glyph pins etc.
            hit = None
            for i, (netbit, pts) in enumerate(wires):
                if netbit == bit and (any(pt_eq(pxy, p) for p in (pts[0], pts[-1])) or
                                      any(on_segment(pxy, pts[k], pts[k+1]) for k in range(len(pts)-1))):
                    hit = i; break
            if hit is None:
                missing.append(key)
            else:
                pin_cluster[key] = find(hit)
                pin_net[key] = bit

    # check 1: cluster -> wire netbits
    cl_bits = defaultdict(set)
    for i, (netbit, _) in enumerate(wires):
        cl_bits[find(i)].add(netbit)
    short1 = {c: b for c, b in cl_bits.items() if len(b) > 1}

    # check 2: cluster -> netlist bits via pins
    cl_pinbits = defaultdict(set)
    for key, r in pin_cluster.items():
        cl_pinbits[r].add(pin_net[key])
    short2 = {c: b for c, b in cl_pinbits.items() if len(b) > 1}

    # check 3: each bit's pins in one cluster
    bit_clusters = defaultdict(set)
    for key, r in pin_cluster.items():
        bit_clusters[pin_net[key]].add(r)
    split = {b: c for b, c in bit_clusters.items() if len(c) > 1}

    print(f'wires={len(wires)} junctions={len(junctions)} cells={len(cells)} pins_mapped={len(pin_cluster)}')
    print('bits with pins:', {b: sorted(v) for b, v in sorted(bit_pins.items())})
    if missing: print('WARN pins not on their net wire:', missing)
    print('PASS check1: no cluster mixes wire net classes' if not short1 else f'FAIL check1: {short1}')
    print('PASS check2: no cluster mixes netlist nets' if not short2 else f'FAIL check2: {short2}')
    print('PASS check3: every netlist net = one cluster' if not split else f'FAIL check3: {split}')
    ok = not short1 and not short2 and not split and not missing
    return 0 if ok else 1

if __name__ == '__main__':
    sys.exit(main(sys.argv[1], sys.argv[2]))
