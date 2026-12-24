"""python la4440_manual.py -> out/LA4440-PP_service_manual.pdf (bias analysis of the push-pull stage)."""
import copy
import json

import numpy as np

import doc
import spice

SPEC = json.loads((doc.HERE.parent / "specs" / "la4440.json").read_text(encoding="utf-8"))
PARTS = {p["ref"]: p for p in SPEC["parts"]}
TEMPS = [0, 25, 40, 55, 70, 85]
EMITTERS = {"upper": ("Q1P_E", "T2_P1"), "lower": ("Q2P_E", "T2_P2")}


def amps(r, side="upper"):
    a, b = (spice.node(n) for n in EMITTERS[side])
    return float(r[f"v({a})"][0] - r[f"v({b})"][0]) / 0.22


def volts(r, net):
    return float(r[f"v({spice.node(net)})"][0])


def r3_variant(value):
    spec = copy.deepcopy(SPEC)
    next(p for p in spec["parts"] if p["ref"] == "R3")["value"] = f"{value}Ω"
    return spec


def main():
    jobs = {("r4", r4, t): spice.booster(SPEC, r4=r4, temp=t) for r4 in (130, 120, 110, 100) for t in TEMPS}
    jobs.update({("r3", r3): spice.booster(r3_variant(r3)) for r3 in (820, 920, 1000, 1100, 1200, 1320)})
    faults = [(r, mode) for r, p in PARTS.items() if p["type"] == "resistor" for mode in ("open", "short")]
    for ref, mode in faults:
        spec = copy.deepcopy(SPEC)
        part = next(p for p in spec["parts"] if p["ref"] == ref)
        part["value"] = "10MΩ" if mode == "open" else "0.001Ω"
        jobs[("fault", ref, mode)] = spice.booster(spec)
    jobs[("cap", "C2", "short")] = spice.booster(SPEC, r4=0.001)
    d = dict(zip(jobs, spice.run(list(jobs.values()))))

    base = d[("r4", 130, 25)]
    cold, hot = amps(base), amps(d[("r4", 130, 70)])
    out = doc.HERE / "out"
    out.mkdir(exist_ok=True)
    m = doc.Manual(out / "LA4440-PP_service_manual.pdf", "LA4440 Push-Pull Booster — Service Manual", "LA4440-PP · Rev A")
    m.cover("LA4440 PUSH-PULL<br/>BOOSTER", "LA4440-PP", "Service Manual — transformer-coupled output stage, 12 V", [
        ["Simulated", "DC bias of the output stage only"],
        ["Not simulated", "Audio gain, output power, distortion: the transformer ratios and LA4440 circuit are not specified"],
        ["Release status", "<b>Not ready for production.</b> Idle current has no temperature compensation."],
        ["Built unit measured", "No. No bench data exists."]])

    m.h1("Safety warnings")
    r4_open, r3_short = amps(d[("fault", "R4", "open")]), amps(d[("fault", "R3", "short")])
    m.p(f"<b>An open R4 or a shorted R3 puts the bases near the supply.</b> Simulated current then rises to "
        f"about {min(r4_open, r3_short):.0f} A per side or more, limited only by the simulation's ideal supply. Expect destroyed "
        "transistors or a damaged transformer.")
    m.p("Power up for the first time through a current-limited bench supply (1 A), or with a fuse or a car "
        "headlamp bulb in series. Fit the output transistors on a heatsink before applying power.")

    m.h1("Engineering finding: idle current", new_page=False)
    m.p(f"With the drawn values (R4 = 130 Ω) each output transistor idles at {cold * 1000:.0f} mA at 25 °C and "
        f"{hot * 1000:.0f} mA at 70 °C, {hot / cold:.1f} times more. The bias is a fixed resistor divider, so nothing "
        "lowers it as the transistors warm up. These are simulated figures with published transistor models; real "
        "parts vary, so set and check the current by measurement.")
    m.plot([(TEMPS, [amps(d[("r4", r4, t)]) * 1000 for t in TEMPS], f"R4 = {r4} Ω", "o-") for r4 in (130, 120, 110, 100)],
           "Idle current per side against transistor temperature", "mA", "Temperature (°C)", log=False)
    m.table([["R4", *[f"{t} °C" for t in TEMPS]],
             *[[f"{r4} Ω", *[f"{amps(d[('r4', r4, t)]) * 1000:.0f} mA" for t in TEMPS]] for r4 in (130, 120, 110, 100)]])
    m.h2("Proposed change (not applied to the schematic)")
    m.p("Replace R3 with 820 Ω in series with a 500 Ω trimmer, set to <b>maximum</b> resistance before first power. "
        "If the trimmer wiper opens, the bias falls instead of rising. For temperature tracking, a transistor or two "
        "diodes mounted on the output heatsink should replace R4; that circuit has not been designed or simulated.")
    m.table([["Total R3", "Bias voltage (SIM)", "Idle per side at 25 °C (SIM)"],
             *[[f"{r} Ω", f"{volts(d[('r3', r)], 'BIAS'):.2f} V", f"{amps(d[('r3', r)]) * 1000:.0f} mA"]
               for r in (1320, 1200, 1100, 1000, 920, 820)]])

    m.h1("Block diagram and circuit description")
    m.blocks([("", [("LA4440", "pre-drive IC"), ("T1", "phase split"), ("BD139 ×2", "drivers"),
                    ("2SC5200 ×2", "output"), ("T2", "combine"), ("SPEAKER", "load")])])
    m.p("The LA4440's two outputs drive T1. T1's centre-tapped secondary gives two opposite-phase signals that "
        "sit on the BIAS voltage from R3 and R4, smoothed by C2. Each half is a BD139 driver followed by a 2SC5200 "
        "emitter follower. R7 and R8 give a little current feedback and a place to measure current. T2 combines the "
        "halves and drives the speaker.")
    m.p("Not on this netlist, so not drawn: LA4440 input, bootstrap and supply capacitors. Take them from the "
        "LA4440 datasheet before building.")
    m.sheet(SPEC, "Schematic")

    m.h1("DC voltage chart")
    m.p("12.0 V supply, no signal, 25 °C, meter to ground. SIM values; winding resistance assumed 0.5 Ω per T1 half "
        "and 0.1 Ω per T2 half.")
    nets = [("BIAS", "BIAS (T1 centre tap)"), ("Q1D_B", "Q1 driver base"), ("Q1D_E", "Q1 driver emitter"),
            ("Q1P_E", "Q1 power emitter"), ("Q2D_B", "Q2 driver base"), ("Q2D_E", "Q2 driver emitter"), ("Q2P_E", "Q2 power emitter")]
    m.table([["Point", "Volts"], *[[label, f"{volts(base, n):.3f}"] for n, label in nets]], [3, 1])

    m.h1("Adjustment and test procedure", new_page=False)
    m.table([["Step", "Action", "Expected (SIM)"],
             ["1", "No signal, speaker connected, current-limited supply", "supply current settles, no smoke or fast rise"],
             ["2", "Measure BIAS to ground", f"{volts(base, 'BIAS'):.2f} V"],
             ["3", "Measure DC across R7, then R8", f"{cold * 220:.0f} mV ( = {cold * 1000:.0f} mA)"],
             ["4", "Wait 10 minutes warm, measure again", f"rising; {hot * 220:.0f} mV at 70 °C junctions"],
             ["5", "If it keeps rising, remove power", "lower the bias (finding, section 2)"]], [0.5, 3, 2.5])

    m.h1("Troubleshooting (from fault simulation)")
    m.p("Each resistor was opened and shorted in simulation. Measure BIAS and the DC across R7 and R8. "
        "Do not leave a unit powered while R7 or R8 reads far above normal.")
    rows = [["Fault", "BIAS", "Upper side", "Lower side"], ["none", f"{volts(base, 'BIAS'):.2f} V",
                                                          f"{cold * 1000:.0f} mA", f"{cold * 1000:.0f} mA"]]
    for ref, mode in faults:
        r = d[("fault", ref, mode)]
        cur = [amps(r, s) for s in ("upper", "lower")]
        if ref in ("R7", "R8"):
            continue  # the current is measured across these parts
        rows.append([f"{ref} {mode}", f"{volts(r, 'BIAS'):.2f} V",
                     *[f"{c * 1000:.0f} mA" if c < 1 else f"<b>{c:.1f} A</b>" for c in cur]])
    rows.append(["C2 short", "0.00 V", *[f"{amps(d[('cap', 'C2', 'short')], s) * 1000:.0f} mA" for s in ("upper", "lower")]])
    m.table(rows, [2, 1, 1, 1])
    m.p("R7 or R8 open: that side passes no current. Check the resistor with the power off.")

    m.h1("Parts list")
    rows = [["Ref", "Type", "Value"]] + [[p["ref"], p["type"], p["value"]] for p in SPEC["parts"]]
    m.table(rows, [1, 1.5, 2])
    m.p("Ratings for R7, R8, the transformers, the fuse and the heatsink are not specified by the netlist and have "
        "not been calculated.")
    m.save()
    print(f"idle {cold * 1000:.0f} mA @25C, {hot * 1000:.0f} mA @70C; R4 open {r4_open:.1f} A; R3 short {r3_short:.1f} A")


if __name__ == "__main__":
    main()
