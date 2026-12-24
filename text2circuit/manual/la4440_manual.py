"""python la4440_manual.py -> out/LA4440-PP_service_manual.pdf (bias analysis of the push-pull stage)."""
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


def main():
    trims = {"minimum": 0.0, "middle": 0.5, "maximum": 1.0}
    jobs = {("t", x, t): spice.booster(SPEC, trim=x, temp=t) for x in trims.values() for t in TEMPS}
    jobs.update({("set", k / 20): spice.booster(SPEC, trim=k / 20) for k in range(21)})
    faults = [(r, mode) for r, p in PARTS.items() if p["type"] == "resistor" for mode in ("open", "short")]
    faults += [("RV1", "open"), ("Q3_BIAS", "open")]
    for f in faults:
        jobs[("fault", *f)] = spice.booster(SPEC, fault=f, trim=0.5)
    d = dict(zip(jobs, spice.run(list(jobs.values()))))

    setting = min((k / 20 for k in range(21)), key=lambda x: abs(amps(d[("set", x)]) - 0.020))
    d[("base",)] = spice.run([spice.booster(SPEC, trim=setting, temp=t) for t in (25, 70)])
    base, warm = d[("base",)]
    cold, hot = amps(base), amps(warm)
    out = doc.HERE / "pdf"
    out.mkdir(exist_ok=True)
    m = doc.Manual(out / "LA4440-PP_service_manual.pdf", "LA4440 Push-Pull Booster — Service Manual", "LA4440-PP · Rev B")
    m.cover("LA4440 PUSH-PULL<br/>BOOSTER", "LA4440-PP", "Service Manual — transformer-coupled output stage, 12 V", [
        ["Simulated", "DC bias of the output stage only"],
        ["Not simulated", "Audio gain, output power, distortion: the transformer ratios and LA4440 circuit are not specified"],
        ["Release status", "<b>Not ready for production.</b> Rev B has never been built."],
        ["Built unit measured", "No. No bench data exists."]])

    m.h1("Safety warnings")
    r9 = amps(d[("fault", "R9", "open")])
    m.p(f"<b>An open R9, open Q3_BIAS or shorted R3 puts the bases near the supply.</b> Simulated current then rises "
        f"to about {r9:.0f} A per side, limited only by the simulation's ideal supply. Expect destroyed transistors or "
        "a damaged transformer. Fit a fuse in the 12 V lead; its rating has not been calculated.")
    m.p("Set RV1 to <b>maximum</b> resistance before first power. Power up through a current-limited bench supply "
        "(1 A). Mount Q3_BIAS on the output heatsink (insulated), and fit the output transistors before applying power.")

    m.h1("Idle current", new_page=False)
    m.p(f"Q3_BIAS replaces the fixed resistor R4 of Rev A. Its voltage falls as it warms, so idle current does not "
        f"run upward. With RV1 set for 20 mA at 25 °C the simulation gives {cold * 1000:.0f} mA at 25 °C and "
        f"{hot * 1000:.0f} mA at 70 °C, all parts at the same temperature. Rev A went from about 85 to 187 mA. "
        "A real heatsink warms Q3 later and less than the output junctions, so check by measurement.")
    m.plot([(TEMPS, [amps(d[("t", x, t)]) * 1000 for t in TEMPS], f"RV1 {name}", "o-") for name, x in trims.items()],
           "Idle current per side against temperature", "mA", "Temperature (°C)", log=False)
    m.table([["RV1 resistance", *[f"{t} °C" for t in TEMPS]],
             *[[name, *[f"{amps(d[('t', x, t)]) * 1000:.0f} mA" for t in TEMPS]] for name, x in trims.items()]])

    m.h1("Block diagram and circuit description")
    m.blocks([("", [("LA4440", "pre-drive IC"), ("T1", "phase split"), ("BD139 ×2", "drivers"),
                    ("2SC5200 ×2", "output"), ("T2", "combine"), ("SPEAKER", "load")])])
    m.p("The LA4440's two outputs drive T1. T1's centre-tapped secondary gives two opposite-phase signals that "
        "sit on the BIAS voltage, fed through R3, held by Q3_BIAS with R9, R10 and RV1, and smoothed by C2. Each half "
        "is a BD139 driver followed by a 2SC5200 emitter follower. R7 and R8 give a little current feedback and a "
        "place to measure current. T2 combines the halves and drives the speaker.")
    m.p("Not on this netlist, so not drawn: LA4440 input, bootstrap and supply capacitors. Take them from the "
        "LA4440 datasheet before building.")
    m.sheet(SPEC, "Schematic")

    m.h1("DC voltage chart")
    m.p("12.0 V supply, no signal, 25 °C, RV1 set for 20 mA, meter to ground. SIM values; winding resistance "
        "assumed 0.5 Ω per T1 half and 0.1 Ω per T2 half.")
    nets = [("BIAS", "BIAS (T1 centre tap)"), ("Q1D_B", "Q1 driver base"), ("Q1D_E", "Q1 driver emitter"),
            ("Q1P_E", "Q1 power emitter"), ("Q2D_B", "Q2 driver base"), ("Q2D_E", "Q2 driver emitter"), ("Q2P_E", "Q2 power emitter")]
    m.table([["Point", "Volts"], *[[label, f"{volts(base, n):.3f}"] for n, label in nets]], [3, 1])

    m.h1("Adjustment and test procedure", new_page=False)
    m.table([["Step", "Action", "Expected (SIM)"],
             ["1", "Power off: set RV1 to maximum resistance", "5 kΩ from wiper to the ground end"],
             ["2", "No signal, speaker connected, current-limited supply", "no smoke or fast rise"],
             ["3", "Measure BIAS to ground", f"about {volts(base, 'BIAS'):.1f} V"],
             ["4", "Turn RV1 slowly while reading DC across R7", f"{cold * 220:.1f} mV ( = {cold * 1000:.0f} mA)"],
             ["5", "Check R8", "close to R7"],
             ["6", "Wait 10 minutes warm, measure again", "about the same or lower; if it keeps rising, remove power"]],
            [0.5, 3, 2.5])

    m.h1("Troubleshooting (from fault simulation)")
    m.p("Parts were opened and shorted in simulation with RV1 in the middle. Measure BIAS and the DC across R7 and "
        "R8. Do not leave a unit powered while R7 or R8 reads far above normal.")
    mid = d[("t", 0.5, 25)]
    rows = [["Fault", "BIAS", "Upper side", "Lower side"], ["none", f"{volts(mid, 'BIAS'):.2f} V",
                                                            f"{amps(mid) * 1000:.0f} mA", f"{amps(mid, 'lower') * 1000:.0f} mA"]]
    for ref, mode in faults:
        if ref in ("R7", "R8"):
            continue  # the current is measured across these parts
        r = d[("fault", ref, mode)]
        rows.append([f"{ref} {mode}", f"{volts(r, 'BIAS'):.2f} V",
                     *[f"{c * 1000:.0f} mA" if c < 1 else f"<b>{c:.1f} A</b>" for c in (amps(r), amps(r, "lower"))]])
    m.table(rows, [2, 1, 1, 1])
    m.p("R7 or R8 open: that side passes no current. Check the resistor with the power off.")

    m.h1("Parts list")
    rows = [["Ref", "Type", "Value"]] + [[p["ref"], p["type"], p["value"]] for p in SPEC["parts"]]
    m.table(rows, [1, 1.5, 2])
    m.p("Ratings for R7, R8, the transformers, the fuse and the heatsink are not specified by the netlist and have "
        "not been calculated.")
    m.save()
    print(f"RV1 {setting:.2f} of track: idle {cold * 1000:.0f} mA @25C, {hot * 1000:.0f} mA @70C; R9 open {r9:.1f} A")


if __name__ == "__main__":
    main()
