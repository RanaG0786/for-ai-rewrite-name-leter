#!/usr/bin/env python3
"""Turn text2circuit/specs/*.json into the input of each tool under test (same netlists).
usage: gen.py OUTDIR KICAD_SYMBOL_REPO"""
import json
import re
import sys
from pathlib import Path

SPECS = Path(__file__).resolve().parents[2] / "text2circuit" / "specs"
OUT, KS = Path(sys.argv[1]), Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)


def pins_of(spec):
    """{ref: {pin: net}}"""
    out = {p["ref"]: {} for p in spec["parts"]}
    for net, pins in spec["nets"].items():
        for full in pins:
            ref, _, pin = full.rpartition(".")
            out[ref][pin] = net
    return out


def spice(spec, pins):
    lines = [f"* {spec['title']}"]
    node = lambda n: "0" if n == "GND" else n
    for p in spec["parts"]:
        ref, t, q, v = p["ref"], p["type"], pins[p["ref"]], p.get("value", "").replace(" ", "_").replace("Ω", "")
        named = lambda letter: ref if ref.upper().startswith(letter) else letter + ref
        order = lambda *k: " ".join(node(q.get(i, f"NC_{ref}_{i}")) for i in k)
        if t == "port":
            continue
        if t == "resistor":
            lines.append(f"{named('R')} {order('1', '2')} {v}")
        elif t.startswith("capacitor"):
            lines.append(f"{named('C')} {order('1', '2')} {v.replace('µ', 'u')}")
        elif t in ("led", "diode"):
            lines.append(f"{named('D')} {order('A', 'K')} {v}")
        elif t == "npn":
            lines.append(f"{named('Q')} {order('C', 'B', 'E')} {v}")
        elif t == "opamp":
            lines.append(f"X{ref} {order('in+', 'in-', 'out')} {v}")
        elif t == "potentiometer":
            lines.append(f"X{ref} {order('1', '2', '3')} POT")
        else:                                   # switch, transformer, ic, speaker
            lines.append(f"X{ref} {' '.join(node(n) for n in q.values())} {v or t}")
    stubs = {}                                  # every X model needs a definition (NetlistDraw)
    for f in (l.split() for l in lines[1:] if l.startswith("X")):
        stubs[f[-1]] = [f".subckt {f[-1]} " + " ".join(f"p{i}" for i in range(len(f) - 2)), ".ends"]
    return "\n".join(lines[:1] + [x for v in stubs.values() for x in v] + lines[1:] + [".end", ""])


def yosys(spec, pins):
    bits, cells, ports = {}, {}, {}
    fresh = [1000]
    bit = lambda n: bits.setdefault(n, len(bits) + 2)
    kinds = {"resistor": ("r_h", {"1": "A", "2": "B"}), "capacitor": ("c_h", {"1": "A", "2": "B"}),
             "capacitor_polar": ("c_h", {"1": "A", "2": "B"}), "led": ("d_led_v", {"A": "+", "K": "-"}),
             "npn": ("q_npn", {"B": "B", "C": "C", "E": "E"}),
             "opamp": ("op", {"in+": "+", "in-": "-", "out": "OUT"})}

    def conn(net):
        if net in ("GND", "+12V", "+5V"):       # one power symbol per pin, as the skin intends
            fresh[0] += 1
            kind = "gnd" if net == "GND" else "vcc"
            cells[f"{kind}{fresh[0]}"] = {"type": kind, "connections": {"A": [fresh[0]]},
                                          "port_directions": {"A": "input" if kind == "gnd" else "output"},
                                          "attributes": {"ref": net}}
            return fresh[0]
        return bit(net)
    for p in spec["parts"]:
        ref, t, q = p["ref"], p["type"], pins[p["ref"]]
        if t == "port":
            ports[p.get("value", ref)] = {"direction": "output" if "OUT" in ref else "input",
                                          "bits": [conn(q["1"])]}
            continue
        kind, names = kinds.get(t, (ref, {k: k for k in q}))
        c = {names[k]: [conn(n)] for k, n in q.items()}
        outs = {"OUT", "E", "K", "B" if kind in ("r_h", "c_h") else "", "s1", "s2"}
        cells[ref] = {"type": kind, "connections": c, "attributes": {"ref": ref, "value": p.get("value", "")},
                      "port_directions": {k: "output" if k in outs else "input" for k in c}}
    return {"modules": {"top": {"ports": ports, "cells": cells}}}


def tsx(spec, pins):
    els, traces = [], []
    ic_like = {"transformer", "speaker", "ic", "port"}
    for p in spec["parts"]:
        ref, t, q, v = p["ref"], p["type"], pins[p["ref"]], p.get("value", "")
        name = re.sub(r"\W", "_", ref)
        num = v.replace("Ω", "").replace("µ", "u")
        sel = {}
        if t == "resistor":
            els.append(f'h("resistor",{{name:"{name}",resistance:"{num}"}})')
            sel = {"1": "pin1", "2": "pin2"}
        elif t.startswith("capacitor"):
            els.append(f'h("capacitor",{{name:"{name}",capacitance:"{num}"}})')
            sel = {"1": "pin1", "2": "pin2"}
        elif t == "led":
            els.append(f'h("led",{{name:"{name}"}})')
            sel = {"A": "anode", "K": "cathode"}
        elif t == "npn":
            els.append(f'h("transistor",{{name:"{name}",type:"npn"}})')
            sel = {"B": "base", "C": "collector", "E": "emitter"}
        elif t == "opamp":
            els.append(f'h("opamp",{{name:"{name}"}})')
            sel = {"in+": "non_inverting_input", "in-": "inverting_input", "out": "output"}
        elif t == "potentiometer":
            els.append(f'h("potentiometer",{{name:"{name}",maxResistance:"50k",pinVariant:"three_pin"}})')
            sel = {"1": "pin1", "2": "pin2", "3": "pin3"}
        elif t == "switch":
            els.append(f'h("switch",{{name:"{name}",type:"spst"}})')
            sel = {"1": "pin1", "2": "pin2"}
        elif t in ic_like:
            labels = {f"pin{i + 1}": re.sub(r"\W", "_", k if k != "1" else "IO") for i, k in enumerate(q)}
            els.append(f'h("chip",{{name:"{name}",manufacturerPartNumber:"{v}",pinLabels:{json.dumps(labels)}}})')
            sel = {k: f"pin{i + 1}" for i, k in enumerate(q)}
        for k, net in q.items():
            traces.append((f".{name} > .{sel[k]}", net))
    safe = lambda n: {"GND": "GND", "+12V": "V12", "+5V": "V5"}.get(n, n)
    nets = sorted({safe(n) for _, n in traces})
    els += [f'h("net",{{name:"{n}"}})' for n in nets]
    els += [f'h("trace",{{from:"{a}",to:"net.{safe(n)}"}})' for a, n in traces]
    return ",\n".join(els)


def skidl_script(spec, pins, name):
    lib = {"resistor": ("R", {"1": 1, "2": 2}), "capacitor": ("C", {"1": 1, "2": 2}),
           "capacitor_polar": ("C_Polarized", {"1": 1, "2": 2}), "led": ("LED", {"A": "A", "K": "K"}),
           "npn": ("Q_NPN", {"B": "B", "C": "C", "E": "E"}), "potentiometer": ("R_Potentiometer", {"1": 1, "2": 2, "3": 3}),
           "switch": ("SW_SPST", {"1": 1, "2": 2}), "speaker": ("Speaker", {"in1": 1, "in2": 2}),
           "port": ("TestPoint", {"1": 1}), "opamp": ("NE5532", {"in+": 3, "in-": 2, "out": 1})}
    body = ["from skidl import *", "set_default_tool(KICAD9)", "lib_search_paths[KICAD9][:] = ['.']", "n = {}",
            "def N(name):\n    if name not in n:\n        n[name] = Net(name)\n    return n[name]"]
    used = {}
    for p in spec["parts"]:
        ref, t, q = p["ref"], p["type"], pins[p["ref"]]
        if t == "transformer":
            sym = "Transformer_1P_SS" if p["params"]["ct"] == "sec" else "Transformer_SP_1S"
            m = ({"p1": 1, "p2": 2, "s1": 5, "CT": 4, "s2": 3} if p["params"]["ct"] == "sec"
                 else {"p1": 1, "CT": 2, "p2": 3, "s1": 5, "s2": 4})
        elif t == "ic":
            sym, m = "", {}
        else:
            sym, m = lib[t]
        if t == "opamp":                        # the two U1 halves are one NE5532 package
            pkg, unit = ref[:-1], ref[-1]
            if pkg not in used:
                used[pkg] = 1
                body.append(f"{pkg} = Part('Bench', 'NE5532', ref='{pkg}', value='NE5532')")
            if unit == "b":
                m = {"in+": 5, "in-": 6, "out": 7}
            var = pkg
        elif t == "ic":
            var = ref
            body.append(f"{ref} = Part('Bench', 'LA4440', ref='{ref}', value='LA4440')")
            m = {"VCC": 1, "GND": 2, "OUT2": 3, "OUT1": 4}
        else:
            var = ref
            body.append(f"{var} = Part('Bench', '{sym}', ref='{ref}', value={p.get('value', '')!r})")
        body += [f"N({net!r}).connect({var}[{m[k]!r}])" if isinstance(m[k], str)
                 else f"N({net!r}).connect({var}[{m[k]}])" for k, net in q.items()]
    body += ["for k, v in n.items():\n    if k in ('GND', '+12V', '+5V'):\n        v.stub = True",
             f"generate_svg(filepath='.', top_name='{name}', flatness=1.0)"]
    return "\n".join(body) + "\n"


def bench_lib():
    """One library file holding just the KiCad symbols needed, plus a box for the LA4440."""
    want = {"Device": ["R", "C", "C_Polarized", "LED", "Q_NPN", "R_Potentiometer", "Speaker",
                       "Transformer_1P_SS", "Transformer_SP_1S"], "Switch": ["SW_SPST"],
            "Connector": ["TestPoint"], "Amplifier_Operational": ["NE5532", "LM2904"]}
    syms = []
    for lib, names in want.items():
        for n in names:
            text = (KS / f"{lib}.kicad_symdir" / f"{n}.kicad_sym").read_text()
            syms.append(text[text.index('\t(symbol "'):text.rindex(")")])
    pin = lambda name, num, x, y, a: (f'(pin passive line (at {x} {y} {a}) (length 2.54) (name "{name}") '
                                      f'(number "{num}"))')
    syms.append('(symbol "LA4440" (property "Reference" "U" (at 0 10 0)) (property "Value" "LA4440" (at 0 -10 0))'
                ' (symbol "LA4440_1_1" (rectangle (start -7.62 7.62) (end 7.62 -7.62) (stroke (width 0.25))'
                ' (fill (type none))) ' + pin("VCC", 1, 0, 10.16, 270) + pin("GND", 2, 0, -10.16, 90)
                + pin("OUT2", 3, 10.16, 2.54, 180) + pin("OUT1", 4, 10.16, -2.54, 180) + "))")
    return '(kicad_symbol_lib (version 20251024) (generator "bench")\n' + "\n".join(syms) + ")\n"


(OUT / "Bench.kicad_sym").write_text(bench_lib())
for path in sorted(SPECS.glob("*.json")):
    spec = json.loads(path.read_text())
    pins, name = pins_of(spec), path.stem
    (OUT / f"{name}.cir").write_text(spice(spec, pins))
    (OUT / f"{name}.yosys.json").write_text(json.dumps(yosys(spec, pins), indent=1))
    (OUT / f"{name}.tscircuit.els").write_text(tsx(spec, pins))
    (OUT / f"{name}_skidl.py").write_text(skidl_script(spec, pins, name))
print("inputs written to", OUT)
