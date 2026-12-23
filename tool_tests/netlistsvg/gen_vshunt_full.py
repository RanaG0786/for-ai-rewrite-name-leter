#!/usr/bin/env python3
"""Tool test #9: full V-SHUNT left preamp (31 components) through netlistsvg.

Feeds the authoritative netlist (sources/examples/vshunt_preamp_left.py)
into nturley/netlistsvg with the analog skin, then runs the geometric
net verifier (tool_tests/verify_netlistsvg.py) on the rendered SVG.

Type mapping (analog.svg skin aliases):
  resistor -> r_v, capacitor -> c_v, opamp -> op (pins - + OUT),
  gnd symbol cell on the GND net, everything the skin lacks
  (3x potentiometer, switch) -> generic box, ports -> L_IN/L_OUT glyphs.
"""
import json
import subprocess
import sys
import types
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "sources"))
sys.path.insert(0, str(REPO / "sources" / "examples"))
sys.modules.setdefault("cairosvg", types.ModuleType("cairosvg"))

from vshunt_preamp_left import build_circuit          # noqa: E402

OUT = Path(__file__).resolve().parent
JSON_P = OUT / "vshunt_full.json"
SVG_P = OUT / "vshunt_full.svg"
# analog skin with ELK direction RIGHT (the stock skin bakes in DOWN, which
# renders this netlist as a 1600x4315 column; RIGHT gives 847x1019)
SKIN = OUT / "analog_right.svg"

circuit = build_circuit()

# ---- net -> bit -------------------------------------------------------
nets = {}
def bit(net):
    if net not in nets:
        nets[net] = len(nets) + 1
    return nets[net]

TYPE = {"resistor": "r_v", "capacitor": "c_v", "opamp": "op",
        "potentiometer": "generic", "switch": "generic"}
PINMAP = {                     # netlist pin -> skin symbol pin
    "1": "A", "2": "B",        # r_v / c_v
    "in+": "+", "in-": "-", "out": "OUT",
}

def with_value(cell, comp):
    # skin label binding: r_v/c_v show attributes.ref + attributes.value;
    # generic/opamp symbols have a single text bound to attributes.ref only.
    if comp.kind in ("resistor", "capacitor"):
        cell["attributes"] = {"ref": comp.ref, "value": comp.value}
    else:
        cell["attributes"] = {"ref": f"{comp.ref} {comp.value}".strip(),
                              "value": comp.value}
    return cell

cells = {}
for comp in circuit.components:
    if comp.kind == "port":
        continue               # ports go to the module ports section
    if comp.kind == "opamp":
        conns = {PINMAP[p]: [bit(n)] for p, n in comp.pins.items()}
        # skin's opamp also has VCC/VEE pins — leave them unconnected:
        # the netlist has no power sheet (ISSUE_LEDGER #6), do not invent one.
        dirs = {k: "input" for k in conns}
        dirs["OUT"] = "output"
        cells[comp.ref] = with_value(
            {"type": "op", "port_directions": dirs, "connections": conns}, comp)
    elif comp.kind in ("resistor", "capacitor"):
        cells[comp.ref] = with_value({
            "type": TYPE[comp.kind],
            "port_directions": {"A": "input", "B": "output"},
            "connections": {"A": [bit(comp.pins["1"])],
                            "B": [bit(comp.pins["2"])]}}, comp)
    else:                      # potentiometer, switch -> generic box
        conns = {p: [bit(n)] for p, n in comp.pins.items()}
        cells[comp.ref] = with_value({
            "type": "generic",
            "port_directions": {p: "input" for p in conns},
            "connections": conns}, comp)

# ground symbol cell on the GND net (rendering convention for that net)
cells["GNDSYM"] = {"type": "gnd", "port_directions": {"A": "input"},
                   "connections": {"A": [bit("GND")]},
                   "attributes": {"ref": "GND"}}

ports = {}
for comp in circuit.components:
    if comp.kind == "port":
        name = comp.pins["1"]                     # L_IN / L_OUT
        ports[name] = {"direction": "input" if comp.ref == "J_IN" else "output",
                       "bits": [bit(name)]}

doc = {"modules": {"vshunt_left": {"ports": ports, "cells": cells}}}
JSON_P.write_text(json.dumps(doc, indent=1))
print(f"json: {len(cells)} cells, {len(ports)} ports, {len(nets)} nets")

# ---- render -----------------------------------------------------------
r = subprocess.run(["netlistsvg", str(JSON_P), "-o", str(SVG_P),
                    "--skin", str(SKIN)], capture_output=True, text=True)
print("netlistsvg rc:", r.returncode, r.stdout.strip(), r.stderr.strip())
if r.returncode != 0:
    sys.exit(1)
print("svg bytes:", SVG_P.stat().st_size)

# ---- label post-process ----------------------------------------------
# netlistsvg's skin binds generic/opamp text to the cell key only, so the
# generic boxes come out labelled "generic" and opamps lose their value.
# Fix the text in place (per cell id -> its own label), documented in REPORT_09.
svg = SVG_P.read_text()
for ref, cell in cells.items():
    label = cell.get("attributes", {}).get("ref", "")
    if " " not in label:                    # nothing to improve (plain refdes)
        continue
    i = svg.find(f'id="cell_{ref}"')
    if i == -1:
        continue
    for placeholder in (">generic</text>", f">{ref}</text>"):
        j = svg.find(placeholder, i)
        if j != -1 and (j - i) < 400:       # must be this cell's own text
            svg = svg[:j] + f">{label}</text>" + svg[j + len(placeholder):]
            break
SVG_P.write_text(svg)

# what text did it actually draw?
import re
texts = re.findall(r">([^<>]{1,40})</text>", SVG_P.read_text())
print("svg text nodes:", sorted(set(t.strip() for t in texts if t.strip()))[:70])

# ---- geometric verification ------------------------------------------
v = subprocess.run([sys.executable, str(REPO / "tool_tests" / "verify_netlistsvg.py"),
                    str(SVG_P), str(JSON_P)], capture_output=True, text=True)
print(v.stdout.strip())
print(v.stderr.strip())
print("verifier rc:", v.returncode)
sys.exit(v.returncode)
