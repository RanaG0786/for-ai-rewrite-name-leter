"""python la4440_manual.py -> out/LA4440-PP_service_manual.pdf (bias analysis of the push-pull stage)."""
import copy
import json

import numpy as np

import common
import doc
import spice

SPEC = json.loads((doc.HERE.parent / "specs" / "la4440.json").read_text(encoding="utf-8"))
REV_A = json.loads((doc.HERE.parents[1] / "tool_tests" / "datasheet_check" / "la4440_rev_a.json").read_text(encoding="utf-8"))
TEMPS = [0, 25, 40, 55, 70, 85]
EMITTERS = {"upper": ("Q1P_E", "T2_P1"), "lower": ("Q2P_E", "T2_P2")}


def amps(r, side="upper"):
    a, b = (spice.node(n) for n in EMITTERS[side])
    return float(r[f"v({a})"][0] - r[f"v({b})"][0]) / 0.22


def volts(r, net):
    return float(r[f"v({spice.node(net)})"][0])


NETS = [("BIAS", "BIAS (T1 centre tap)"), ("Q1D_B", "Q1 driver base"), ("Q1D_E", "Q1 driver emitter"),
        ("Q1P_E", "Q1 power emitter"), ("Q2D_B", "Q2 driver base"), ("Q2D_E", "Q2 driver emitter"), ("Q2P_E", "Q2 power emitter")]


def faults_of(spec):
    f = [(p["ref"], mode) for p in spec["parts"] if p["type"] == "resistor" for mode in ("open", "short")]
    return f + [(r, "open") for r in ("RV1", "Q3_BIAS") if any(p["ref"] == r for p in spec["parts"])]


def simulate(spec, trims):
    """Idle readings of one version. trims: {line label: trimmer setting}; the old circuit has no trimmer."""
    pot = any(p["type"] == "potentiometer" for p in spec["parts"])
    setting = 1.0
    if pot:
        sweep = spice.run([spice.booster(spec, trim=k / 20) for k in range(21)])
        setting = min(range(21), key=lambda k: abs(amps(sweep[k]) - 0.020)) / 20
    jobs = {("t", name, t): spice.booster(spec, trim=x, temp=t) for name, x in trims.items() for t in TEMPS}
    jobs.update({("base", t): spice.booster(spec, trim=setting, temp=t) for t in TEMPS})
    if pot:
        jobs.update({("rv", k, t): spice.booster(spec, trim=k / 20, temp=t) for k in range(21) for t in (25, 70)})
    jobs.update({("fault", *f): spice.booster(spec, fault=f, trim=0.5) for f in faults_of(spec)})
    jobs[("mid",)] = spice.booster(spec, trim=0.5)
    d = dict(zip(jobs, spice.run(list(jobs.values()))))
    d["setting"] = setting
    return d


def fault_cell(r):
    return [f"{volts(r, 'BIAS'):.2f} V", *[f"{c * 1000:.0f} mA" if c < 1 else f"<b>{c:.1f} A</b>"
                                          for c in (amps(r), amps(r, "lower"))]]


def section(m, rev, spec, trims, d):
    """Everything about one circuit version: warnings, readings, chart, schematic, service data."""
    tag = rev["tag"]
    base, warm = d[("base", 25)], d[("base", 70)]
    cold, hot = amps(base), amps(warm)
    pot = any(p["type"] == "potentiometer" for p in spec["parts"])

    def h1(title, new_page=True):
        m.h1(f"{tag} · {title}", new_page)

    h1("Circuit status and safety")
    m.p(rev["intro"])
    m.p(rev["danger"])
    m.p("Power up only through a current-limited bench supply (1 A). Fit the output transistors on a heatsink first.")

    h1("Idle current readings", new_page=False)
    m.p(rev["idle"].format(cold=cold * 1000, hot=hot * 1000))
    m.plot([(TEMPS, [amps(d[("t", n, t)]) * 1000 for t in TEMPS], n, "o-") for n in trims],
           f"{tag}: idle current per side against temperature", "mA", "Temperature (°C)", log=False)
    m.table([["Setting", *[f"{t} °C" for t in TEMPS]],
             *[[n, *[f"{amps(d[('t', n, t)]) * 1000:.0f} mA" for t in TEMPS]] for n in trims]])
    m.plot([(TEMPS, [12 * amps(d[("t", n, t)]) for t in TEMPS], n, "o-") for n in trims],
           f"{tag}: idle heat in each output transistor (12 V × current)", "W", "Temperature (°C)", log=False,
           height=2.2)
    if pot:
        ohms = spice.value(next(p["value"] for p in spec["parts"] if p["ref"] == "RV1"))
        x = [ohms * k / 20 for k in range(21)]
        m.plot([(x, [amps(d[("rv", k, t)]) * 1000 for k in range(21)], f"{t} °C", "o-") for t in (25, 70)],
               f"{tag}: idle current against RV1 resistance in circuit", "mA per side", "RV1 (Ω)", log=False,
               height=2.3, limits=((20, "20 mA target"),))

    h1("Block diagram and circuit description")
    m.blocks([("", [("LA4440", "pre-drive IC"), ("T1", "phase split"), ("BD139 ×2", "drivers"),
                    ("2SC5200 ×2", "output"), ("T2", "combine"), ("SPEAKER", "load")])])
    m.p("The LA4440's two outputs drive T1. T1's centre-tapped secondary gives two opposite-phase signals that "
        "sit on the BIAS voltage, smoothed by C2. " + rev["bias"] + " Each half is a BD139 driver followed by a "
        "2SC5200 emitter follower. R7 and R8 give a little current feedback and a place to measure current. T2 "
        "combines the halves and drives the speaker.")
    m.p("Not on this netlist, so not drawn: LA4440 input, bootstrap and supply capacitors. Take them from the "
        "LA4440 datasheet before building.")
    m.sheet(spec, f"{tag} · Schematic")

    h1("DC voltage chart")
    m.p("12.0 V supply, no signal, 25 °C, meter to ground. SIM values; winding resistance assumed 0.5 Ω per T1 "
        "half and 0.1 Ω per T2 half." + (" RV1 set for 20 mA." if pot else ""))
    m.table([["Point", "Volts"], *[[label, f"{volts(base, n):.3f}"] for n, label in NETS]], [3, 1])

    h1("Adjustment and test procedure", new_page=False)
    m.table([["Step", "Action", "Expected (SIM)"], *rev["steps"](base, warm)], [0.5, 3, 2.5])

    h1("Troubleshooting (from fault simulation)")
    m.p("Parts opened and shorted in simulation" + (" with RV1 in the middle" if pot else "") + ". Do not leave a "
        "unit powered while R7 or R8 reads far above normal.")
    rows = [["Fault", "BIAS", "Upper side", "Lower side"], ["none", *fault_cell(d[("mid",)])]]
    rows += [[f"{ref} {mode}", *fault_cell(d[("fault", ref, mode)])] for ref, mode in faults_of(spec)
             if ref not in ("R7", "R8")]  # the current is measured across R7 and R8
    m.table(rows, [2, 1, 1, 1])
    m.p("R7 or R8 open: that side passes no current. Check the resistor with the power off.")

    h1("Parts list")
    m.table([["Ref", "Type", "Value"]] + [[p["ref"], p["type"], p["value"]] for p in spec["parts"]], [1, 1.5, 2])
    m.p("Ratings for R7, R8, the transformers, the fuse and the heatsink are not specified by the netlist and have "
        "not been calculated.")


def compare(m, old, new):
    a, b = ({p["ref"]: p["value"] for p in s["parts"]} for s in (REV_A, SPEC))
    m.h1("COMPARE · Old and new: parts")
    m.p("Old = Rev A, the original netlist. New = Rev B. Every figure in this part is SIM, not measured.")
    m.table([["Part", "Old", "New"], *[[r, a.get(r, "not fitted"), b.get(r, "removed")]
                                        for r in [*a, *[x for x in b if x not in a]] if a.get(r) != b.get(r)]])
    m.h1("COMPARE · Readings and chart", new_page=False)
    series = [[amps(d[("base", t)]) * 1000 for t in TEMPS] for d in (old, new)]
    m.plot([(TEMPS, series[0], "old", "C3o--"), (TEMPS, series[1], "new, RV1 set for 20 mA", "C0o-")],
           "Idle current per side, old and new", "mA", "Temperature (°C)", log=False, height=2.2)
    m.table([["Temperature", "Old", "New", "Change"],
             *[[f"{t} °C", f"{x:.0f} mA", f"{y:.0f} mA", f"{y - x:+.0f} mA"] for t, x, y in zip(TEMPS, *series)]])
    m.h2("DC voltages at 25 °C")
    m.table([["Point", "Old", "New"], *[[label, f"{volts(old[('base', 25)], n):.3f} V", f"{volts(new[('base', 25)], n):.3f} V"]
                                         for n, label in NETS]], [3, 1, 1])
    m.h2("Faults that matter")
    worst = lambda d, ref, mode: amps(d[("fault", ref, mode)])  # noqa: E731
    m.table([["Fault", "Old, upper side", "New, upper side"],
             ["Bias lower leg fails open (old R4, new R9)", f"{worst(old, 'R4', 'open'):.1f} A", f"{worst(new, 'R9', 'open'):.1f} A"],
             ["R3 shorted", f"{worst(old, 'R3', 'short'):.1f} A", f"{worst(new, 'R3', 'short'):.1f} A"]], [3, 1.3, 1.3])
    m.p("The new circuit fixes the temperature rise. It does <b>not</b> remove the danger from these faults.")


def old_steps(base, warm):
    return [["1", "No signal, speaker connected, current-limited supply", "no smoke or fast rise"],
            ["2", "Measure BIAS to ground", f"{volts(base, 'BIAS'):.2f} V"],
            ["3", "Measure DC across R7, then R8", f"{amps(base) * 220:.0f} mV ( = {amps(base) * 1000:.0f} mA)"],
            ["4", "Wait 10 minutes warm, measure again", f"rising; {amps(warm) * 220:.0f} mV at 70 °C"],
            ["5", "If it keeps rising, remove power", "this is the Rev A fault"]]


def new_steps(base, warm):
    return [["1", "Power off: set RV1 to maximum resistance", "5 kΩ from wiper to the ground end"],
            ["2", "No signal, speaker connected, current-limited supply", "no smoke or fast rise"],
            ["3", "Measure BIAS to ground", f"about {volts(base, 'BIAS'):.1f} V"],
            ["4", "Turn RV1 slowly while reading DC across R7", f"{amps(base) * 220:.1f} mV ( = {amps(base) * 1000:.0f} mA)"],
            ["5", "Check R8", "close to R7"],
            ["6", "Wait 10 minutes warm, measure again", "about the same or lower; if it keeps rising, remove power"]]


def service_info(d):
    base = d[("base", 25)]
    return {
        "use": "Experimental 12 V transformer-coupled push-pull booster between an LA4440 amplifier and a "
               "loudspeaker. For bench study by an experienced builder.",
        "misuse": "Unattended use, use in a vehicle or a finished product, supply above 12 V, running without "
                  "heatsinks or without a current limit. The design is not released.",
        "hazards": [("WARNING", "A bias fault can draw tens of amperes: parts can burst and wires can burn. Power "
                                "only through a 1 A current-limited supply until all readings are right."),
                    ("WARNING", "Fit a fuse in the 12 V lead close to the battery or supply; a lead-acid battery "
                                "without a fuse can start a fire."),
                    ("CAUTION", "Output transistors and their heatsink get hot enough to burn skin."),
                    ("NOTICE", "Never power without T2 and the load wired as drawn.")],
        "spec": [["Supply", "12 V DC", "design"],
                 ["BIAS voltage, RV1 for 20 mA" , f"{volts(base, 'BIAS'):.2f} V", "SIM"],
                 ["Idle current per side, 25 °C", f"{amps(base) * 1000:.0f} mA", "SIM"],
                 ["Load", "4 Ω (assumed)", "not specified"],
                 ["Gain, power, distortion", "not specified: transformer ratios unknown", "—"]],
        "parts": ["LA4440", "BD139", "2SC5200"],
        "flow": [("Is 12 V present and the current below the limit with no signal?",
                  "Power off. Look for a shorted transistor, C2 or C3, or an open bias part."),
                 ("Is BIAS near the value in the DC voltage chart?", "Check R3, Q3_BIAS, R9, R10, RV1, C2."),
                 ("Are the R7 and R8 voltages low and nearly equal?", "Swap-check Q1, Q2, the drivers and T1 halves."),
                 ("Does the LA4440 show its pin voltages from the component data?",
                  "Check the LA4440 supply and its external parts."),
                 ("Is there signal on both T1 secondary halves?", "Check the LA4440 input, outputs and T1."),
                 ("Is there signal across the loudspeaker?", "Check T2 windings and the speaker leads.")],
        "record": [("Supply current with no signal", "steady, well below the 1 A limit"),
                   ("BIAS to ground", f"about {volts(base, 'BIAS'):.1f} V"),
                   ("DC across R7 and across R8", f"about {amps(base) * 220:.1f} mV each"),
                   ("Same readings after 10 minutes warm", "not rising")],
        "revisions": [["A", "Fixed resistor bias. Idle current rises with temperature."],
                      ["B", "Transistor bias (Q3_BIAS) with trimmer RV1."]],
    }


def main():
    trims_old, trims_new = {"fixed bias": 1.0}, {"RV1 minimum": 0.0, "RV1 middle": 0.5, "RV1 maximum": 1.0}
    old, new = simulate(REV_A, trims_old), simulate(SPEC, trims_new)
    out = doc.HERE / "pdf"
    out.mkdir(exist_ok=True)
    m = doc.Manual(out / "LA4440-PP_service_manual.pdf", "LA4440 Push-Pull Booster — Service Manual",
                   "LA4440-PP · Rev A (old) and Rev B (new)")
    m.cover("LA4440 PUSH-PULL<br/>BOOSTER", "LA4440-PP", "Service Manual — old and new circuit, with comparison", [
        ["OLD (Rev A)", "Reference only. Idle current rises with temperature."],
        ["NEW (Rev B)", "Bias transistor and trimmer. Use this one."],
        ["COMPARE", "Parts, readings and chart side by side, at the end"],
        ["Not simulated", "Audio gain, output power, distortion: transformer ratios and LA4440 circuit are not specified"],
        ["Release status", "<b>Not ready for production.</b> Simulated DC bias only; no bench data."]])

    spec_old, spec_new = copy.deepcopy(REV_A), copy.deepcopy(SPEC)
    spec_old["title"] += " (OLD, REV A)"
    spec_old["notes"] = ["OLD circuit, Rev A, kept for reference. " + " ".join(spec_old.get("notes", []))]
    spec_new["title"] += " (NEW, REV B)"
    a = lambda d, ref, mode: amps(d[("fault", ref, mode)])  # noqa: E731
    info = service_info(new)
    common.front(m, info)
    common.service(m, info)
    section(m, {"tag": "OLD", "steps": old_steps,
                "intro": "<b>Old circuit (Rev A), kept for reference. Do not build this version.</b>",
                "danger": f"<b>An open R4 or shorted R3 puts the bases near the supply</b>: about {a(old, 'R4', 'open'):.0f} A "
                          "per side in simulation. Expect destroyed transistors.",
                "idle": "R4 = 130 Ω is a fixed divider. SIM idle current per side: {cold:.0f} mA at 25 °C, {hot:.0f} mA at 70 °C.",
                "bias": "R3 and R4 set that voltage."}, spec_old, trims_old, old)
    section(m, {"tag": "NEW", "steps": new_steps,
                "intro": "<b>New circuit (Rev B).</b> Q3_BIAS replaces R4. Never built.",
                "danger": f"<b>An open R9, open Q3_BIAS or shorted R3 puts the bases near the supply</b>: about "
                          f"{a(new, 'R9', 'open'):.0f} A per side in simulation. Fit a fuse in the 12 V lead; its rating has not "
                          "been calculated. Set RV1 to <b>maximum</b> resistance before first power. Mount Q3_BIAS on the "
                          "output heatsink, insulated.",
                "idle": "With RV1 set for 20 mA the SIM idle current per side is {cold:.0f} mA at 25 °C and {hot:.0f} mA "
                        "at 70 °C, all parts at one temperature. A real heatsink warms Q3 later and less than the "
                        "output junctions, so check by measurement.",
                "bias": "R3 feeds that voltage and Q3_BIAS with R9, R10 and RV1 holds it."}, spec_new, trims_new, new)
    compare(m, old, new)
    common.back(m, info)
    m.save()
    for name, d in (("old", old), ("new", new)):
        print(f"{name}: {amps(d[('base', 25)]) * 1000:.0f} mA @25C, {amps(d[('base', 70)]) * 1000:.0f} mA @70C")


if __name__ == "__main__":
    main()
