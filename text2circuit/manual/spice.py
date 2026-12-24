"""text2circuit spec -> ngspice netlist, and a batch runner for ngspice (WASM, via sim.mjs)."""
import json
import re
import subprocess
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent

# Behavioural NE5532: 100 dB open loop, 10 MHz GBW, soft limit near +-13.7 V (real part: about +-13 V),
# 200 nA bias current, 0.5 mV offset. It does not model noise or distortion.
OPAMP = """.subckt opamp inp inn out
Voff inp a 0.5m
Ib1 inp 0 200n
Ib2 inn 0 200n
Rin a inn 300k
G1 0 x a inn 1
R1 x 0 100k
C1 x 0 1.5915n
Dp x hi dclamp
Dn lo x dclamp
Vh hi 0 13
Vl lo 0 -13
E1 y 0 x 0 1
Ro y out 30
.model dclamp D(N=1)
.ends"""

# Vendor model parameters as collected in github.com/kicad-spice-library (BD139, Fairchild)
# and github.com/Engineer162/Class-AB-Amplifier (2SC5200).
BJT = """.model BD139 NPN(IS=2.3985E-13 BF=244.9 NF=1.0 BR=78.11 NR=1.007 ISE=1.0471E-14 NE=1.2 ISC=1.9314E-11 NC=1.45 VAF=98.5 VAR=7.46 IKF=1.1863 IKR=0.1445 RB=2.14 RBM=0.001 IRB=0.031 RE=0.0832 RC=0.01 CJE=2.92702E-10 VJE=0.67412 MJE=0.3300 FC=0.5 CJC=4.8831E-11 VJC=0.5258 MJC=0.3928 XCJC=0.5287 XTB=1.1398 EG=1.2105 XTI=3.0)
.model 2SC5200 NPN(IS=300f BF=100 NF=1 BR=8.025 NR=1 ISE=200p IKF=18 NE=2.0 ISC=2.01764E-10 NC=1.5 VAF=400 VAR=100 IKR=1.39087 RB=1.1 RBM=0.00011 IRB=1.51189E-6 RE=0.0032 RC=0.0183 CJE=6.1n VJE=0.711 MJE=0.304 FC=0.5 CJC=380p VJC=0.84 MJC=0.25 TF=5n TR=3.342E-7 XTB=1.72 EG=0.78 XTI=3)"""


def value(text):
    """'4.7kΩ' -> 4700.0; 'B50K BASS' -> 50000.0; '150pF' -> 1.5e-10."""
    m = re.match(r"(?:B)?([\d.]+)\s*([pnµmkKM]?)", text)
    mult = {"": 1, "p": 1e-12, "n": 1e-9, "µ": 1e-6, "m": 1e-3, "k": 1e3, "K": 1e3, "M": 1e6}
    return float(m.group(1)) * mult[m.group(2)]


def node(net):
    return "0" if net == "GND" else "n_" + re.sub(r"\W", "_", net.replace("+", "P")).lower()


def pin_nodes(spec):
    return {pin: node(net) for net, pins in spec["nets"].items() for pin in pins}


def preamp(spec, analysis, pos=None, loud=False, vin="dc 0 ac 1", scale=None, fault=None,
           load=100e3, drive="in"):
    """pos: pot travel 0..1 (1 = hot end / boost end). fault: (ref, 'open'|'short')."""
    pos = {"VR1": 0.5, "VR2": 0.5, "VR3": 0.87, **(pos or {})}
    scale, at = scale or {}, pin_nodes(spec)
    lines = ["preamp", OPAMP]
    for p in spec["parts"]:
        ref, kind = p["ref"], p["type"]
        name = ref.replace("_", "")

        def n(pin):
            return at[f"{ref}.{pin}"]

        if fault and fault[0] == ref:
            if fault[1] == "short":
                lines.append(f"R{name} {n('1')} {n('2')} 0.01")
            continue
        if kind == "resistor":
            lines.append(f"R{name} {n('1')} {n('2')} {value(p['value']) * scale.get(ref, 1):.6g}")
        elif kind == "capacitor":
            lines.append(f"C{name} {n('1')} {n('2')} {value(p['value']) * scale.get(ref, 1):.6g}")
        elif kind == "potentiometer":
            total, x = value(p["value"]) * scale.get(ref, 1), pos[ref]
            # VR3: pin 3 is the hot end. VR1/VR2: pin 1 is the input side = boost end.
            low, high = (x, 1 - x) if ref == "VR3" else (1 - x, x)
            lines.append(f"R{name}a {n('1')} {n('2')} {max(total * low, 1):.6g}")
            lines.append(f"R{name}b {n('2')} {n('3')} {max(total * high, 1):.6g}")
        elif kind == "switch":
            lines.append(f"R{name} {n('1')} {n('2')} {0.01 if loud else 1e9}")
        elif kind == "opamp":
            lines.append(f"X{name} {n('in+')} {n('in-')} {n('out')} opamp")
    lines.append(f"Rload {node('L_OUT')} 0 {load:.6g}")
    if drive == "in":
        lines.append(f"Vin {node('L_IN')} 0 {vin}")
    else:  # output impedance: input shorted, 1 A test current into the output
        lines += [f"Vin {node('L_IN')} 0 0", f"Itest 0 {node('L_OUT')} dc 0 ac 1"]
    lines += [".options rshunt=1e12", analysis, ".end"]
    return "\n".join(lines)


def booster(spec, r4=None, temp=25, r_t1=0.5, r_t2=0.1, trim=1.0, fault=None):
    """DC bias network of the push-pull stage; transformer windings are their DC resistance.
    trim: RV1 resistance in circuit, 0..1 of the track. fault: (ref, 'open'|'short')."""
    at = pin_nodes(spec)
    lines = ["booster", BJT, "Vcc " + node("+12V") + " 0 12"]
    for p in spec["parts"]:
        ref, kind = p["ref"], p["type"]
        name = ref.replace("_", "")
        if fault and fault[0] == ref:
            if fault[1] == "short":
                lines.append(f"R{name} {at[ref + '.1']} {at[ref + '.2']} 0.01")
            continue
        if kind == "potentiometer":  # wired as a rheostat: wiper tied to pin 1
            lines.append(f"R{name} {at[ref + '.2']} {at[ref + '.3']} {max(value(p['value']) * trim, 1):.6g}")
        elif kind == "resistor":
            v = r4 if ref == "R4" and r4 else value(p["value"])
            lines.append(f"R{name} {at[ref + '.1']} {at[ref + '.2']} {v:.6g}")
        elif kind == "npn":
            lines.append(f"Q{name} {at[ref + '.C']} {at[ref + '.B']} {at[ref + '.E']} {p['value']}")
    lines += [f"Rt1a {at['T1.CT']} {at['T1.s1']} {r_t1}", f"Rt1b {at['T1.CT']} {at['T1.s2']} {r_t1}",
              f"Rt2a {at['T2.p1']} 0 {r_t2}", f"Rt2b {at['T2.p2']} 0 {r_t2}",
              f".temp {temp}", ".op", ".end"]
    return "\n".join(lines)


def run(netlists):
    proc = subprocess.run(["node", "sim.mjs"], cwd=HERE, input=json.dumps(netlists), capture_output=True,
                          text=True, timeout=900, check=True)
    results = []
    for net, r in zip(netlists, json.loads(proc.stdout)):
        if "error" in r:
            raise RuntimeError(f"ngspice: {r['error']}\n{net}")
        data = {}
        for name, col in zip(r["names"], r["data"]):
            a = np.array(col)
            data[name] = a[:, 0] + 1j * a[:, 1] if a.ndim == 2 else a
        results.append(data)
    return results
