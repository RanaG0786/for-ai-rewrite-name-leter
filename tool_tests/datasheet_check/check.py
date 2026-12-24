"""Cross-check of the V-SHUNT datasheet claims: hand nodal analysis (no SPICE) and ngspice with the
datasheet's own wiring. Run: text2circuit/.venv/bin/python tool_tests/datasheet_check/check.py"""
import copy
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "text2circuit" / "manual"))
import spice  # noqa: E402

SPEC = json.loads((ROOT / "tool_tests/datasheet_check/vshunt_rev_a.json").read_text(encoding="utf-8"))


def par(*r):
    return 1 / sum(1 / x for x in r)


def tone(f, rs, cb, ct, bass=.5, treble=.5, r=4700.0, pot=50e3):
    """Gain in dB of the tone stage, ideal op-amp, pots 0..1 (1 = boost). Node A = 1 V, unknown B."""
    s = 2j * np.pi * f
    a_side, b_side = max((1 - bass) * pot, 1), max(bass * pot, 1)
    # unknowns: x (A end of bass pot), y (B end), b (stage output). Summing node is 0 V.
    m = np.zeros((3, 3), complex)
    v = np.zeros(3, complex)
    m[0] = [1 / rs + 1 / a_side + s * cb, -s * cb, 0]
    v[0] = 1 / rs
    m[1] = [-s * cb, 1 / rs + 1 / b_side + s * cb, -1 / rs]
    zt_a = 1 / (s * ct) + rs + max((1 - treble) * pot, 1)
    zt_b = 1 / (s * ct) + rs + max(treble * pot, 1)
    m[2] = [1 / a_side, 1 / b_side, 1 / r + 1 / zt_b]
    v[2] = -(1 / r + 1 / zt_a)
    return 20 * np.log10(abs(np.linalg.solve(m, v)[2]))


print("1. Tone range, solved without SPICE (claims: A ±8 dB, B ±10 dB)")
for name, rs, cb, ct in (("A", 10e3, 47e-9, 3.3e-9), ("B", 6.8e3, 82e-9, 4.7e-9)):
    b, t = tone(50, rs, cb, ct, bass=1), tone(10e3, rs, cb, ct, treble=1)
    ceiling = 20 * np.log10(par(4700, rs + 50e3) / par(4700, rs))
    print(f"   option {name}: bass at 50 Hz {b:+.2f} dB, treble at 10 kHz {t:+.2f} dB, "
          f"largest possible at any frequency {ceiling:+.2f} dB")
ac = ".ac dec 40 10 40k"


def gain(r, f):
    return 20 * np.log10(np.interp(f, r["frequency"].real, abs(r["v(n_l_out)"])))


bass = spice.run([spice.preamp(SPEC, ac, pos={"VR1": x}) for x in (.5, 1)])
print(f"   ngspice, option B, bass at 50 Hz: {gain(bass[1], 50) - gain(bass[0], 50):+.2f} dB")

# Datasheet v2.0: SW1 returns to the VR3 wiper. The repo netlist returned it after C_couple.
fixed = copy.deepcopy(SPEC)
fixed["nets"]["RG_IN"].remove("SW1.2")
fixed["nets"]["VOL_WIPER"].append("SW1.2")


def loud(spec, extra=()):
    jobs = []
    for on in (False, True):
        net = spice.preamp(spec, ac, pos={"VR3": .15}, loud=on and not extra)
        if on and extra:  # older versions: series R-C from the VR3 hot end to ground
            lines = "".join(f"Rx{i} {spice.node('NODE_B')} x{i} {r}\nCx{i} x{i} 0 {c}\n" for i, (r, c) in enumerate(extra))
            net = net.replace(".options", lines + ".options")
        jobs.append(net)
    off, on = spice.run(jobs)
    return "  ".join(f"{f} Hz {gain(on, f) - gain(off, f):+.2f}" for f in (50, 100, 1000, 10000))


print("2. Loudness boost in dB at 15 % volume, each version's own wiring")
print("   repo netlist          ", loud(SPEC))
print("   final v2.0 (220n/68k) ", loud(fixed))
print("   v1.0 (47n/15k + 1n/100k to ground)", loud(SPEC, [(15e3, 47e-9), (100e3, 1e-9)]))
print("   12k/47n to ground     ", loud(SPEC, [(12e3, 47e-9)]))
print("   5.6k/100n + 10k/15n   ", loud(SPEC, [(5.6e3, 100e-9), (10e3, 15e-9)]))
