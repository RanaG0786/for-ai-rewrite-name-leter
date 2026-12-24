"""Calculate every checkable V-SHUNT claim from circuit equations and write docs/V-SHUNT_CALCULATIONS.md.

The solver below is plain nodal analysis in numpy. It does not use SPICE; ngspice is only the second opinion.
Run: text2circuit/.venv/bin/python tool_tests/datasheet_check/calc.py"""
import itertools
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "text2circuit" / "manual"))
import spice  # noqa: E402

SPEC = json.loads((ROOT / "tool_tests/datasheet_check/vshunt_rev_a.json").read_text(encoding="utf-8"))
# Datasheet v2.0 wiring: SW1 returns to the VR3 wiper (the repo netlist returned it after C_couple).
SPEC["nets"]["RG_IN"].remove("SW1.2")
SPEC["nets"]["VOL_WIPER"].append("SW1.2")
KT4 = 4 * 1.380649e-23 * 298.15


class Circuit:
    """Modified nodal analysis of the left channel. Op-amp: gain 1e5 with a 100 Hz pole (10 MHz GBW)."""

    def __init__(self, pos=None, loud=False, change=None):
        pos = {"VR1": .5, "VR2": .5, "VR3": .87, **(pos or {})}
        change = change or {}
        at = {pin: net for net, pins in SPEC["nets"].items() for pin in pins}
        self.r, self.c, self.op, names = [], [], [], {}

        def n(net):
            return -1 if net == "GND" else names.setdefault(net, len(names))

        for p in SPEC["parts"]:
            ref, kind = p["ref"], p["type"]
            pin = lambda k: n(at[f"{ref}.{k}"])  # noqa: E731
            val = change.get(ref)
            if kind == "resistor":
                self.r.append((pin("1"), pin("2"), val or spice.value(p["value"])))
            elif kind == "capacitor":
                self.c.append((pin("1"), pin("2"), val or spice.value(p["value"])))
            elif kind == "potentiometer":
                total, x = spice.value(p["value"]), pos[ref]
                low, high = (x, 1 - x) if ref == "VR3" else (1 - x, x)
                self.r += [(pin("1"), pin("2"), max(total * low, 1)), (pin("2"), pin("3"), max(total * high, 1))]
            elif kind == "switch":
                self.r.append((pin("1"), pin("2"), .01 if loud else 1e9))
            elif kind == "opamp":
                self.op.append((pin("in+"), pin("in-"), pin("out")))
        self.r.append((n("L_OUT"), -1, 100e3))
        self.vin, self.out, self.names = n("L_IN"), n("L_OUT"), names

    def matrix(self, f):
        nn, size = len(self.names), len(self.names) + len(self.op) + 1
        m = np.zeros((size, size), complex)

        def add(row, col, v):
            if row >= 0 and col >= 0:
                m[row, col] += v

        for elements, admittance in ((self.r, lambda v: 1 / v), (self.c, lambda v: 2j * np.pi * f * v)):
            for a, b, v in elements:
                y = admittance(v)
                add(a, a, y), add(b, b, y), add(a, b, -y), add(b, a, -y)
        gain = 1e5 / (1 + 1j * f / 100)
        for k, (p, q, o) in enumerate(self.op):
            row = nn + k
            add(o, row, 1)
            add(row, o, 1), add(row, p, -gain), add(row, q, gain)
        add(self.vin, size - 1, 1), add(size - 1, self.vin, 1)
        return m, gain

    def volts(self, f):
        m, _ = self.matrix(f)
        rhs = np.zeros(len(m), complex)
        rhs[-1] = 1
        return np.linalg.solve(m, rhs)

    def h(self, f):
        return self.volts(f)[self.out]

    def db(self, f):
        return float(20 * np.log10(abs(self.h(f))))

    def noise(self, f, en=5e-9, inn=.7e-12):
        """Output noise density in V/√Hz (adjoint method: one solve gives every source's gain to the output)."""
        m, gain = self.matrix(f)
        rhs = np.zeros(len(m), complex)
        rhs[self.out] = 1
        y = np.linalg.solve(m.T, rhs)
        t = lambda i: y[i] if i >= 0 else 0  # noqa: E731
        total = sum(KT4 / r * abs(t(a) - t(b)) ** 2 for a, b, r in self.r[:-1])
        for k, (p, q, _) in enumerate(self.op):
            total += abs(y[len(self.names) + k] * gain * en) ** 2 + (inn * abs(t(p))) ** 2 + (inn * abs(t(q))) ** 2
        return float(np.sqrt(total))


def a_weight(f):
    r = 12194 ** 2 * f ** 4 / ((f ** 2 + 20.6 ** 2) * (f ** 2 + 12194 ** 2) * np.sqrt((f ** 2 + 107.7 ** 2) * (f ** 2 + 737.9 ** 2)))
    return r * 10 ** (2 / 20)


def noise_rms(circuit, weighted=True, **kw):
    f = np.geomspace(20, 20000, 400)
    d = np.array([circuit.noise(x, **kw) * (a_weight(x) if weighted else 1) for x in f]) ** 2
    return float(np.sqrt(np.sum((d[1:] + d[:-1]) / 2 * np.diff(f))))


def dB(x):
    return 20 * np.log10(abs(x))


def par(*r):
    return 1 / sum(1 / x for x in r)


def tone_ranges(change):
    flat = Circuit(change=change)
    return (Circuit({"VR1": 1}, change=change).db(50) - flat.db(50),
            Circuit({"VR2": 1}, change=change).db(10000) - flat.db(10000),
            Circuit({"VR1": 1, "VR2": 1}, change=change).db(1000) - flat.db(1000))


def bisect(fn, lo, hi):
    for _ in range(80):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if fn(mid) < 0 else (lo, mid)
    return (lo + hi) / 2


def cross_check():
    """Largest difference between this solver and ngspice over 12 settings and 4 frequencies."""
    cases = [({}, False), ({"VR3": 1}, False), ({"VR3": .15}, False), ({"VR3": .15}, True), ({"VR3": .5}, True)]
    cases += [({k: x}, False) for k in ("VR1", "VR2") for x in (0, 1)] + [({"VR1": 1, "VR2": 1}, False), ({"VR1": .25}, False), ({"VR2": .75}, False)]
    runs = spice.run([spice.preamp(SPEC, ".ac dec 100 20 20k", pos=p, loud=l) for p, l in cases])
    worst = 0
    for (p, l), r in zip(cases, runs):
        c = Circuit(p, l)
        for i in (0, 100, 170, len(r["frequency"]) - 1):
            f = float(r["frequency"][i].real)
            worst = max(worst, abs(c.db(f) - dB(r["v(n_l_out)"][i])))
    return len(cases), worst


def booster_current(temp, vbias=12 * 130 / 1130):
    """Idle current of one output side from the diode equation (no SPICE)."""
    t, t0 = temp + 273.15, 298.15
    vt = 1.380649e-23 * t / 1.602177e-19

    def isat(i0, xti, eg):
        return i0 * (t / t0) ** xti * np.exp(eg / vt * (t / t0 - 1))

    is_d, is_p = isat(2.3985e-13, 3.0, 1.2105), isat(300e-15, 3, .78)
    bf_p, bf_d = 100 * (t / t0) ** 1.72, 244.9 * (t / t0) ** 1.1398

    def excess(i):
        drv = i / bf_p                                      # driver current = power base current
        drops = drv / bf_d * 10 + drv * 100 + i * (.22 + .1)  # R1, R5, R7 + winding
        return vt * np.log(i / is_p) + vt * np.log(drv / is_d) + drops - vbias

    return bisect(excess, 1e-6, 20)


def write():
    L = []
    w = L.append
    flat = Circuit()
    u = flat.db(1000)
    n_cases, worst = cross_check()
    P, rs, r12, rg, rf = 50e3, 6.8e3, 4.7e3, 8.2e3, 16e3

    w("# V-SHUNT: every checkable claim, calculated\n")
    w("Generated by `tool_tests/datasheet_check/calc.py`. Circuit: left channel, datasheet v2.0 values and wiring, "
      "option B, 100 kΩ load. Nothing here is a measurement of a real unit.\n")
    w("## 0. Two independent methods\n")
    w(f"A nodal-equation solver written for this check (numpy, no SPICE) and ngspice were compared on {n_cases} "
      f"control settings at four frequencies each. Largest difference: **{worst:.4f} dB**.\n")

    w("## 1. Tone control: why ±10 dB is impossible\n")
    w("The (−) input of U1b is held at 0 V by feedback (virtual earth), so the currents into it add to zero. "
      "At low frequencies Cb and Ct are open, leaving only resistors. With bass at maximum, one pot end is at the "
      "wiper (0 Ω) and the other 50 kΩ away:\n")
    g_lf = par(r12, rs + P) / par(r12, rs)
    w("```\nVa/R1 + Va/Rs + Vb/R2 + Vb/(Rs+P) = 0\n"
      "|Vb/Va| = (1/R1 + 1/Rs) / (1/R2 + 1/(Rs+P))\n"
      f"        = (1/4700 + 1/6800) / (1/4700 + 1/56800) = {g_lf:.4f} = {dB(g_lf):+.2f} dB\n```\n")
    k = 1 / (2 * par(P / 2, P / 2) + rs)
    g_hf = (1 / r12 + 1 / rs + k) / (1 / r12 + 1 / (rs + P) + k)
    w("At high frequencies Ct is a short and Cb shorts the bass pot. The bass branch then adds the same amount "
      "k = 1/(2·(25k∥25k) + Rs) = 1/31800 to both sides:\n")
    w(f"```\n|Vb/Va| = (1/R1 + 1/Rs + k) / (1/R2 + 1/(Rs+P) + k) = {g_hf:.4f} = {dB(g_hf):+.2f} dB\n```\n")
    b, t, mid = tone_ranges({})
    w(f"Full solution at the claimed frequencies: bass at 50 Hz **{b:+.2f} dB** (claim +9.5), treble at 10 kHz "
      f"**{t:+.2f} dB** (claim +9.0). Cut is the mirror image. The claims cannot be met with R1 = R2 = 4.7 kΩ.\n")
    w("The datasheet's 18.4 dB is 20·log((50k + 6.8k)/6.8k). That formula leaves R1 and R2 out. Its step to "
      "\"practical ±10 dB\" has no calculation.\n")

    w("## 2. What values would meet the claims\n")
    g = 10 ** (10 / 20)
    r_need = (g - 1) / (1 / rs - g / (rs + P))
    w(f"For +10 dB at the lowest frequencies, solve section 1 for R1 = R2 = R:\n\n```\nR = (g−1) / (1/Rs − g/(Rs+P)),  g = {g:.3f}  →  R = {r_need / 1000:.1f} kΩ\n```\n")
    best = None
    for r, ct, cb in itertools.product((18e3, 22e3, 24e3, 27e3, 33e3, 39e3, 47e3), (4.7e-9, 5.6e-9, 6.8e-9, 8.2e-9, 10e-9),
                                       (47e-9, 56e-9, 68e-9, 82e-9, 100e-9)):
        ch = {"R1": r, "R2": r, "Ct1": ct, "Ct2": ct, "Cb": cb}
        b2, t2, m2 = tone_ranges(ch)
        score = max(abs(b2 - 9.5), abs(t2 - 9.0))
        if abs(m2) < .6 and (best is None or score < best[0]):
            best = (score, r, ct, cb, b2, t2, m2, ch)
    _, r, ct, cb, b2, t2, m2, ch = best
    runs = spice.run([spice.preamp(patched(ch), ".ac dec 100 20 20k", pos=p) for p in ({}, {"VR1": 1}, {"VR2": 1})])
    at = lambda i, f: np.interp(f, runs[i]["frequency"].real, dB(runs[i]["v(n_l_out)"]))  # noqa: E731
    w(f"Search over standard values (both claims, and less than 0.6 dB at 1 kHz with both at maximum):\n\n"
      f"| Part | Now | Calculated replacement |\n|---|---|---|\n| R1, R2 | 4.7 kΩ | **{r / 1000:g} kΩ** |\n"
      f"| Ct1, Ct2 | 4.7 nF | **{ct * 1e9:g} nF** |\n| Cb | 82 nF | **{cb * 1e9:g} nF** |\n\n"
      f"| | Claim | This solver | ngspice |\n|---|---|---|---|\n"
      f"| Bass, 50 Hz | ±9.5 dB | {b2:+.2f} | {at(1, 50) - at(0, 50):+.2f} |\n"
      f"| Treble, 10 kHz | ±9.0 dB | {t2:+.2f} | {at(2, 10000) - at(0, 10000):+.2f} |\n"
      f"| 1 kHz, both maximum | < 0.6 dB | {m2:+.2f} | |\n")

    w("Side effects of the replacement, calculated:\n")
    w("| | Now | Replacement |\n|---|---|---|")
    for label, pos, f in (("Bass maximum, at 1 kHz", {"VR1": 1}, 1000), ("Bass maximum, at 500 Hz", {"VR1": 1}, 500),
                          ("Treble maximum, at 1 kHz", {"VR2": 1}, 1000), ("Treble maximum, at 3 kHz", {"VR2": 1}, 3000)):
        w(f"| {label} | {Circuit(pos).db(f) - u:+.2f} dB | {Circuit(pos, change=ch).db(f) - Circuit(change=ch).db(f):+.2f} dB |")
    w(f"| Signal-to-noise, unity, 1 V | {-20 * np.log10(noise_rms(Circuit())):.1f} dB | {-20 * np.log10(noise_rms(Circuit(change=ch))):.1f} dB |")
    peak = [max(Circuit({"VR1": 1, "VR2": x, "VR3": 1}, change=c).db(f) for x in (.5, 1) for f in np.geomspace(20, 20000, 60)) for c in ({}, ch)]
    w(f"| Highest gain, any control setting | {peak[0]:+.1f} dB | {peak[1]:+.1f} dB |")
    w(f"| Largest input before ±13 V clipping | {13 / 2 ** .5 / 10 ** (peak[0] / 20):.2f} V RMS | {13 / 2 ** .5 / 10 ** (peak[1] / 20):.2f} V RMS |\n")
    w("These values are calculated, not built or listened to. The replacement moves where the controls start to act.\n")

    w("## 3. Volume control and gain\n")
    w("```\ngain(α) = (Rf/Rg) · Rl / ((1−α)·P + Rl),   Rl = α·P ∥ Rg\n```\n")
    w(f"Rf/Rg = {rf / rg:.4f} = {dB(rf / rg):+.2f} dB.\n\n| Rotation α | Formula | Full circuit | Datasheet |\n|---|---|---|---|")
    for a, claim in ((.05, "−22.4"), (.15, "−15.7"), (.25, "−12.9"), (.5, "−8.3"), (.8, "−2.1"), (.87, "0.0"), (1, "+5.8")):
        rl = par(a * P, rg)
        w(f"| {a:.2f} | {dB(rf / rg * rl / ((1 - a) * P + rl)):+.2f} dB | {Circuit({'VR3': a}).db(1000):+.2f} dB | {claim} dB |")
    unity = bisect(lambda a: rf / rg * par(a * P, rg) / ((1 - a) * P + par(a * P, rg)) - 1, .5, .999)
    w(f"\nUnity gain at α = {unity:.3f}. **The volume claims are correct.**\n")

    w("## 4. Low-frequency response\n")
    rth = par(.13 * P, .87 * P)
    stages = [("C_in, 47 kΩ", 47e3, 1e-6), ("C_couple, Thevenin of VR3 + Rg", rth + rg, 2.2e-6), ("C_out, 100 Ω + 100 kΩ", 100100, 4.7e-6)]
    w("Each coupling capacitor is a high-pass with corner f = 1/(2πRC):\n\n| Capacitor, resistance | R | Corner | Loss at 20 Hz |\n|---|---|---|---|")
    total = 0
    for name, res, cap in stages:
        fc = 1 / (2 * np.pi * res * cap)
        loss = -10 * np.log10(1 + (fc / 20) ** 2)
        total += loss
        w(f"| {name} | {res / 1000:.2f} kΩ | {fc:.2f} Hz | {loss:.2f} dB |")
    need = bisect(lambda c: Circuit(change={"C_couple": c}).db(20) - Circuit(change={"C_couple": c}).db(1000) + .2, 1e-6, 100e-6)
    w(f"\nSum {total:.2f} dB; full circuit {flat.db(20) - u:.2f} dB. Claim ±0.2 dB: **not met**. "
      f"C_couple of at least {need * 1e6:.1f} µF would meet it (use 10 µF).\n")

    w("## 5. Loudness switch\n")
    a = .15
    rl, top = par(a * P, rg), (1 - a) * P
    boost = dB((top + rl) / (par(top, 68e3) + rl))
    w("At 15 % volume SW1 puts R_LB + C_LB across the top part of the pot. At 50 Hz C_LB is only "
      f"{1 / (2 * np.pi * 50 * 220e-9) / 1000:.1f} kΩ against R_LB = 68 kΩ, so the branch is almost a plain 68 kΩ at "
      "every audio frequency:\n")
    w(f"```\nboost = (Rtop + Rl) / ((Rtop ∥ 68k) + Rl),  Rtop = {top / 1000:.1f}k,  Rl = {rl / 1000:.2f}k  →  {boost:+.2f} dB\n```\n")
    on, off = Circuit({"VR3": a}, True), Circuit({"VR3": a})
    bass_tilt = (on.db(100) - off.db(100)) - (on.db(1000) - off.db(1000))
    w(f"Full circuit: {', '.join(f'{f} Hz {on.db(f) - off.db(f):+.2f} dB' for f in (50, 100, 1000, 10000))}.\n\n"
      "What loudness compensation is for: by ISO 226, 100 Hz needs 24.4 dB more than 1 kHz at 40 phon and 12.5 dB "
      "more at 80 phon, so turning down from 80 to 40 phon calls for about 24.4 − 12.5 = **11.9 dB** of extra bass. "
      f"This circuit gives **{bass_tilt:+.2f} dB** of bass relative to 1 kHz.\n\n"
      "The older versions hang the parts from the VR3 top terminal to ground. That terminal is U1b's output, which "
      "the op-amp holds at the same voltage whatever current is drawn, so they change nothing.\n")

    w("## 6. Noise\n")
    w("Every resistor adds √(4kTR); each op-amp adds 5 nV/√Hz and 0.7 pA/√Hz (TI typical, 1 kHz). "
      "Integrated 20 Hz–20 kHz, A-weighted, referred to 1 V RMS output.\n\n| Volume | Noise at output | Signal-to-noise |\n|---|---|---|")
    snr = {}
    for name, a in (("unity (87 %)", .87), ("maximum", 1), ("50 %", .5), ("15 %", .15)):
        v = noise_rms(Circuit({"VR3": a}))
        snr[name] = -20 * np.log10(v)
        w(f"| {name} | {v * 1e6:.2f} µV | {snr[name]:.1f} dB |")
    w(f"\nClaim > 110 dB at 1 V: {'**met on paper**' if snr['unity (87 %)'] > 110 else '**not met**'} at unity "
      f"({snr['unity (87 %)']:.1f} dB). A real unit adds hum and layout noise, so it will be worse.\n")

    w("## 7. Other figures\n")
    zo = lambda f: abs(100 + 1 / (2j * np.pi * f * 4.7e-6))  # noqa: E731
    w(f"- **Output impedance:** |100 Ω + C_out| = {zo(1000):.0f} Ω at 1 kHz, {zo(20):.0f} Ω at 20 Hz. The 100 Ω claim holds at 1 kHz.")
    w("- **Input impedance:** 47 kΩ in series with 1 µF; 47 kΩ at 1 kHz. Holds.")
    w("- **Phase:** two inverting stages, 180° + 180° = 0°. Holds.")
    w("- **DC offset, buffer:** 200 nA × 47 kΩ = 9.4 mV typical, 800 nA × 47 kΩ = 37.6 mV worst case. C_out blocks it from the jack.")
    w("- **DC offset, U2a:** C_couple blocks DC through Rg, so bias cancellation needs R_bias3 = Rf = 16 kΩ, not 5.6 kΩ. "
      f"Typical error 200 nA × (16k − 5.6k) = {200e-9 * 10.4e3 * 1000:.1f} mV. Small.")
    w("- **Supply current:** three NE5532 at 6 mA typical = 18 mA per rail, 48 mA worst case (claim about 25 mA).")
    w("- **Supply resistor:** the 100 Ω in each rail drops 1.8 V typical and 4.8 V worst case, leaving ±13.2 V to ±10.2 V "
      "at the ICs. The 8.5 V RMS output claim needs ±12 V of swing, so it is doubtful with R_psu fitted. Use 10 Ω "
      "(0.18 V to 0.48 V drop).")
    w("- **Turnover frequencies:** the datasheet's 1/(2πRC) arithmetic (285 Hz, 4981 Hz) is correct. It says where "
      "the control acts, not how much.\n")
    w("## 8. What calculation cannot prove\n")
    w("Distortion depends on the real IC, and channel separation on the PCB layout and wiring. Neither can be "
      "derived from this netlist, so the datasheet's \"measured\" distortion table stays unconfirmed.\n")

    w("## 9. LA4440 booster idle current, by the diode equation\n")
    w("```\nVbias = Vbe(driver) + Vbe(output) + resistor drops,  Vbe = (kT/q)·ln(I/Is)\n"
      f"Vbias = 12 V × 130/1130 = {12 * 130 / 1130:.3f} V\n```\n")
    w("| Temperature | This calculation | ngspice |\n|---|---|---|")
    spec = json.loads((ROOT / "tool_tests/datasheet_check/la4440_rev_a.json").read_text(encoding="utf-8"))
    hi, lo = spice.node("Q1P_E"), spice.node("T2_P1")
    for temp, r in zip((25, 70), spice.run([spice.booster(spec, temp=t) for t in (25, 70)])):
        w(f"| {temp} °C | {booster_current(temp) * 1000:.0f} mA | {(r[f'v({hi})'][0] - r[f'v({lo})'][0]) / .22 * 1000:.0f} mA |")
    w("\nThe calculation leaves out leakage and high-current effects, so expect the same trend, not the same digit.\n")
    w("## Sources\n")
    w("- NE5532 data (noise, bias current, supply current): https://www.ti.com/lit/ds/symlink/ne5532.pdf")
    w("- Baxandall, Negative-Feedback Tone Control: https://www.effectrode.com/wp-content/uploads/2018/09/negative_feedback_tone_baxandall.pdf")
    w("- Practical Baxandall with range-limiting resistor: https://sound-au.com/project97.htm")
    w("- A-weighting (IEC 61672) formula: https://www.third-octave.com/a-weighting-formula/")
    w("- ISO 226 contour values: https://vitricaudio.com/guides/fletcher-munson-curve")
    (ROOT / "docs/V-SHUNT_CALCULATIONS.md").write_text("\n".join(L) + "\n", encoding="utf-8")


def patched(change):
    """SPEC with new values, for ngspice."""
    spec = json.loads(json.dumps(SPEC))
    for p in spec["parts"]:
        if p["ref"] in change:
            v = change[p["ref"]]
            p["value"] = f"{v * 1e9:g}nF" if v < 1e-3 else f"{v / 1000:g}kΩ"
    return spec


if __name__ == "__main__":
    write()
    print((ROOT / "docs/V-SHUNT_CALCULATIONS.md").read_text(encoding="utf-8"))
