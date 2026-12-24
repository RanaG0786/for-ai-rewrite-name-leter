"""Check the Revision B circuits: own nodal solver against ngspice, then the figures in docs/REVISION_B.md.

Run after text2circuit/manual/run.sh (it installs ngspice):
  text2circuit/.venv/bin/python tool_tests/datasheet_check/revb.py
"""
import json

import numpy as np

import calc
import spice

load = lambda n: json.loads((calc.ROOT / f"text2circuit/specs/{n}.json").read_text(encoding="utf-8"))  # noqa: E731
calc.SPEC = load("vshunt")
C = calc.Circuit


def main():
    n, worst = calc.cross_check()
    print(f"solver vs ngspice, {n} settings: largest difference {worst:.4f} dB")
    assert worst < 0.05
    flat = C()
    for name, ref, f in (("bass", "VR1", 50), ("treble", "VR2", 10000), ("treble", "VR2", 3000)):
        print(f"{name} at {f} Hz: {C({ref: 1}).db(f) - flat.db(f):+.2f} / {C({ref: 0}).db(f) - flat.db(f):+.2f} dB")
    print(f"20 Hz against 1 kHz: {flat.db(20) - flat.db(1000):+.2f} dB")
    for a in (.15, .5, .87):
        d = lambda f: C({"VR3": a}, loud=True).db(f) - C({"VR3": a}).db(f)  # noqa: E731
        print(f"loudness at {a:.0%}: 1 kHz {d(1000):+.1f} dB, 100 Hz relative {d(100) - d(1000):+.1f} dB, "
              f"10 kHz relative {d(10000) - d(1000):+.1f} dB")
    print(f"A-weighted SNR at unity, 1 V: {-20 * np.log10(calc.noise_rms(C({'VR3': .87}))):.1f} dB")

    booster, temps = load("la4440"), (0, 25, 70, 85)
    hi, lo = spice.node("Q1P_E"), spice.node("T2_P1")
    for trim in (0, .3, .5, 1):
        runs = spice.run([spice.booster(booster, temp=t, trim=trim) for t in temps])
        ma = [(r[f"v({hi})"][0] - r[f"v({lo})"][0]).real / .22 * 1000 for r in runs]
        print(f"booster RV1 {trim:.1f}: " + ", ".join(f"{t} °C {i:.0f} mA" for t, i in zip(temps, ma)))
        assert max(ma) < 60


if __name__ == "__main__":
    main()
