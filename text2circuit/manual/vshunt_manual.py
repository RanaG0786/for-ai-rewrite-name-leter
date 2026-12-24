"""python vshunt_manual.py -> out/V-SHUNT-1_service_manual.pdf + out/vshunt_results.json"""
import copy
import json
import random

import numpy as np

import common
import doc
import iso226
import spice

SPEC = json.loads((doc.HERE.parent / "specs" / "vshunt.json").read_text(encoding="utf-8"))
REV_A = json.loads((doc.HERE.parents[1] / "tool_tests" / "datasheet_check" / "vshunt_rev_a.json").read_text(encoding="utf-8"))
AC = ".ac dec 40 10 40k"
VOL_DB = (-40, 10)  # one scale for every volume and loudness chart
OUT = spice.node("L_OUT")
TEST_POINTS = [("TP1", "U1A_INP", "U1a pin 3 (buffer input)"), ("TP2", "NODE_A", "U1a pin 1 (buffer output)"),
               ("TP3", "NODE_B", "U1b pin 7 (tone output)"), ("TP4", "VOL_WIPER", "VR3 wiper"),
               ("TP5", "U2A_OUT", "U2a pin 1 (gain output)"), ("TP6", "L_OUT", "L_OUT jack")]


def at(result, f, net=OUT):
    """Gain in dB at frequency f."""
    return float(20 * np.log10(np.interp(f, result["frequency"].real, abs(result[f"v({net})"])) + 1e-12))


def curve(result, net=OUT):
    return result["frequency"].real, 20 * np.log10(abs(result[f"v({net})"]) + 1e-12)


def parts_of(spec):
    return {p["ref"]: p for p in spec["parts"]}


def right_channel(source):
    spec = copy.deepcopy(source)
    names = {"J_IN": "J_IN_R", "J_OUT": "J_OUT_R", "U1a": "U3a", "U1b": "U3b", "U2a": "U2b"}
    for p in spec["parts"]:
        p["ref"] = names.get(p["ref"], p["ref"])
        p["value"] = p["value"].replace("L_", "R_")

    def pin(x):
        if not isinstance(x, str):
            return x
        ref, _, name = x.rpartition(".")
        return f"{names.get(ref, ref)}.{name}"

    spec["nets"] = {n.replace("L_", "R_"): [pin(x) for x in pins] for n, pins in spec["nets"].items()}
    spec["wires"] = {n.replace("L_", "R_"): [[pin(x) for x in w] for w in ws] for n, ws in spec["wires"].items()}
    spec["title"] = source["title"].replace("LEFT", "RIGHT")
    spec["notes"] = ["Mirror of the left channel. Part designators without a new number have a twin of the same "
                     "name on the left channel. Supply pins and decoupling: see the power wiring table."]
    spec.pop("source", None)
    return spec


def simulate(spec):
    PARTS = parts_of(spec)
    d = {}
    jobs = {}

    def job(key, **kw):
        analysis = kw.pop("analysis", AC)
        jobs[key] = spice.preamp(spec, analysis, **kw)

    job("op", analysis=".op")
    for x in (0, .05, .1, .15, .2, .25, .3, .4, .5, .6, .7, .8, .85, .87, .9, .95, 1):
        job(("vol", x), pos={"VR3": x})
    for x in (0, .25, .5, .75, 1):
        job(("bass", x), pos={"VR1": x})
        job(("treble", x), pos={"VR2": x})
    for key, v1, v2 in (("both_max", 1, 1), ("both_min", 0, 0)):
        job(key, pos={"VR1": v1, "VR2": v2})
    for x in (.1, .15, .25, .5, .87):
        for loud in (False, True):
            job(("loud", x, loud), pos={"VR3": x}, loud=loud)
    job("zout", drive="out")
    tran = ".tran 5u 404m 400m 5u"  # record after the coupling capacitors settle
    job("sine", analysis=".tran 5u 6m 2m 5u", vin="sin(0 0.1414 1k)")
    job("sq_flat", analysis=tran, vin="pulse(-0.1 0.1 0 1u 1u 499u 1m)")
    job("sq_100", analysis=".tran 50u 440m 400m 50u", vin="pulse(-0.1 0.1 0 1u 1u 4999u 10m)")
    job("sq_10k", analysis=".tran 0.5u 400.4m 400m 0.5u", vin="pulse(-0.1 0.1 0 1u 1u 49u 100u)")
    job("sq_boost", analysis=tran, vin="pulse(-0.1 0.1 0 1u 1u 499u 1m)", pos={"VR1": 1, "VR2": 1})
    job("clip", analysis=".tran 100u 100m 40m 100u", vin="sin(0 2.828 50)", pos={"VR1": 1, "VR3": 1})

    # Tolerance run: BOM tolerances, uniform distribution, fixed seed.
    rng = random.Random(1)
    tol = {"resistor": .01, "potentiometer": .2, "capacitor": .05}
    tight = {"Cb": .02, "Ct1": .02, "Ct2": .02, "C_LT": .02}
    for i in range(200):
        scale = {r: 1 + rng.uniform(-1, 1) * tight.get(r, tol[p["type"]]) for r, p in PARTS.items() if p["type"] in tol}
        job(("mc", i), scale=scale, analysis=".ac dec 10 20 20k")

    faults = [(r, mode) for r, p in PARTS.items() if p["type"] in ("resistor", "capacitor") for mode in ("open", "short")]
    for f in faults:
        job(("f_ac", f), fault=f)
        job(("f_op", f), fault=f, analysis=".op")

    d.update(zip(jobs, spice.run(list(jobs.values()))))
    d["faults"] = faults
    return d


def status(ok):
    return "PASS" if ok else "FAIL"


def spec_checks(d):
    """Every claim from the datasheet (uploads/V-SHUNT-ULTIMATE-FINAL-DATASHEET.md) against simulation."""
    unity, rows = d[("vol", .87)], []

    def row(item, claimed, got, ok):
        rows.append([item, claimed, got, "NOT VERIFIED" if ok is None else status(ok)])

    gain = at(d[("vol", 1)], 1000)
    row("Maximum gain", "+5.8 dB", f"{gain:+.2f} dB", abs(gain - 5.8) <= .5)
    u = at(unity, 1000)
    row("Unity gain at 87 % rotation", "0 dB", f"{u:+.2f} dB", abs(u) <= .5)
    dev = [at(unity, f) - u for f in np.geomspace(20, 20000, 200)]
    row("Response 20 Hz–20 kHz, tones centred", "±0.2 dB", f"{min(dev):+.2f} / {max(dev):+.2f} dB",
        max(map(abs, dev)) <= .2)
    for label, key, f, claim in (("Bass boost at 50 Hz", ("bass", 1), 50, 9.5), ("Bass cut at 50 Hz", ("bass", 0), 50, -9.5),
                                 ("Treble boost at 10 kHz", ("treble", 1), 10000, 9.0),
                                 ("Treble cut at 10 kHz", ("treble", 0), 10000, -9.0)):
        got = at(d[key], f) - at(unity, f)
        row(label, f"{claim:+.1f} dB", f"{got:+.2f} dB", abs(got - claim) <= 1)
    mid = at(d["both_max"], 1000) - u
    row("1 kHz change, both tones at maximum", "&lt; 0.5 dB", f"{mid:+.2f} dB", abs(mid) < .5)
    for x, claim in ((.15, -15.7), (.5, -8.3)):
        got = at(d[("vol", x)], 1000)
        row(f"Volume at {int(x * 100)} % rotation", f"{claim} dB", f"{got:.2f} dB", abs(got - claim) <= 1)
    for f, lo, hi in ((50, 6, 8), (100, 6, 7), (1000, 4, 5), (10000, 5, 8)):
        got = at(d[("loud", .15, True)], f) - at(d[("loud", .15, False)], f)
        row(f"Loudness boost at 15 % volume, {f} Hz", f"+{lo} to +{hi} dB", f"{got:+.2f} dB", lo - 1 <= got <= hi + 1)
    fade = max(abs(at(d[("loud", .87, True)], f) - at(d[("loud", .87, False)], f)) for f in (50, 100, 1000, 10000))
    row("Loudness effect at 87 % volume", "&lt; 1 dB", f"{fade:.2f} dB", fade < 1)
    zout = abs(np.interp(1000, d["zout"]["frequency"].real, abs(d["zout"][f"v({OUT})"])))
    row("Output impedance at 1 kHz (100 kΩ load)", "100 Ω", f"{zout:.0f} Ω", abs(zout - 100) <= 10)
    cur = np.interp(1000, unity["frequency"].real, abs(unity["i(vin)"]))
    zin = 1 / cur / 1000
    row("Input impedance at 1 kHz", "47 kΩ", f"{zin:.1f} kΩ", abs(zin - 47) <= 3)
    phase = float(np.degrees(np.angle(np.interp(1000, unity["frequency"].real, unity[f"v({OUT})"]))))
    row("Phase at 1 kHz", "0°", f"{phase:+.1f}°", abs(phase) < 5)
    offset = abs(float(d["op"][f"v({spice.node('U2A_OUT')})"][0])) * 1000
    row("DC offset at U2a output (model: 0.5 mV, 200 nA)", "&lt; 20 mV", f"{offset:.1f} mV", offset < 20)
    for item, claim in (("THD+N", "&lt; 0.003 %"), ("Signal-to-noise", "&gt; 110 dB"), ("Channel separation", "&gt; 85 dB")):
        row(item, claim, "needs a built unit", None)
    return rows


def troubleshooting(d):
    good_ac, good_op = d[("vol", .87)], d["op"]
    groups = {}
    for f in d["faults"]:
        ac, op = d[("f_ac", f)], d[("f_op", f)]
        delta = {x: at(ac, x) - at(good_ac, x) for x in (50, 1000, 10000)}
        dc = float(op[f"v({spice.node('U2A_OUT')})"][0])
        if abs(dc) > 1:
            symptom = "Large DC voltage at U2a output"
        elif delta[1000] < -20:
            symptom = "No output"
        elif delta[1000] < -1.5:
            symptom = "Output too quiet"
        elif delta[1000] > 1.5:
            symptom = "Output too loud"
        elif delta[50] < -1.5:
            symptom = "Weak bass"
        elif delta[10000] < -1.5:
            symptom = "Weak treble"
        elif max(abs(v) for v in delta.values()) > 1.5:
            symptom = "Bass or treble boosted"
        else:
            symptom = "No audible change (find by inspection)"
        first = "—"
        for tp, net, _ in TEST_POINTS:
            n = spice.node(net)
            dv = abs(float(op[f"v({n})"][0]) - float(good_op[f"v({n})"][0]))
            if dv > .5 or max(abs(at(ac, x, n) - at(good_ac, x, n)) for x in (50, 1000, 10000)) > 1.5:
                first = tp
                break
        groups.setdefault((symptom, first), []).append(f"{f[0]} {f[1]}")
    order = ["No output", "Large DC voltage at U2a output", "Output too quiet", "Output too loud", "Weak bass",
             "Weak treble", "Bass or treble boosted", "No audible change (find by inspection)"]
    return [[s, tp, ", ".join(v)] for (s, tp), v in sorted(groups.items(), key=lambda kv: (order.index(kv[0][0]), kv[0][1]))]


def section(m, rev, spec, d):
    """Everything about one circuit version: checks, schematics, readings, charts, service data."""
    tag, unity = rev["tag"], d[("vol", .87)]
    PARTS = parts_of(spec)

    def h1(title, new_page=True):
        m.h1(f"{tag} · {title}", new_page)

    h1("Circuit status and datasheet checks")
    m.p(rev["intro"])
    m.p("Each claim in the project datasheet compared with an ngspice simulation of this version (left channel; "
        "the right channel has the same parts and connections). All readings in this part are SIM, this version only.")
    m.table([["Item", "Claimed", "SIM result", "Status"], *spec_checks(d)], [3.2, 1.3, 1.6, 1], status=3)

    h1("Block diagram and circuit description")
    stages = [("BUFFER", "unity gain"), ("TONE", "bass / treble"), ("VOLUME", "shunt + loudness"), ("GAIN", "+5.8 dB")]
    m.blocks([("LEFT", [("L_IN", "jack"), *stages, ("L_OUT", "jack")]),
              ("RIGHT", [("R_IN", "jack"), *stages, ("R_OUT", "jack")])])
    m.h2("Input buffer (U1a / U3a)")
    m.p("A voltage follower. C_in blocks DC from the source and R_bias1 (47 kΩ) sets the input impedance.")
    m.h2("Tone control (U1b / U3b)")
    m.p("An inverting stage with R1 and R2 as its main input and feedback resistors. VR1 with Cb changes the low "
        "frequencies; VR2 with Ct1 and Ct2 changes the high frequencies.")
    m.h2("Volume and loudness (VR3, SW1)")
    m.p("VR3 is a linear 50 kΩ pot. Rg (8.2 kΩ) connects its wiper to the virtual earth of U2a, which bends the "
        "linear track toward a logarithmic feel. " + rev["sw1"])
    m.h2("Output gain (U2a / U2b)")
    m.p("Inverting gain Rf/Rg = 16k/8.2k = +5.8 dB. R_out (100 Ω) and C_out isolate the output. Two inverting "
        "stages give a non-inverted output.")

    m.sheet(spec, f"{tag} · Schematic — left channel")
    m.sheet(right_channel(spec), f"{tag} · Schematic — right channel")

    h1("DC voltage chart")
    m.p("Supply ±15 V, no signal, meter to ground. SIM values. The op-amp model has typical bias current and "
        "offset; a real unit will differ by some millivolts.")
    m.table([["Test point", "Location", "DC (mV)", "AC at 1 kHz (mV RMS, 100 mV RMS in)"],
             *[[tp, where, f"{float(d['op'][f'v({spice.node(n)})'][0]) * 1000:+.1f}",
                f"{100 * 10 ** (at(unity, 1000, spice.node(n)) / 20):.1f}"] for tp, n, where in TEST_POINTS]], [1, 3, 1, 2])
    m.p("AC values: tones centred, volume at 87 %, loudness off.")
    m.h2("Headroom")
    peak = float(np.max(abs(d["clip"][f"v({OUT})"])))
    m.p(f"Simulated: 2 V RMS at 50 Hz with bass and volume at maximum gives {peak:.1f} V peak at the output "
        "(the NE5532 typically reaches only about ±13 V on ±15 V rails" +
        (", so a real unit would clip here)." if peak > 13 else ")."))
    m.h2("IC and power wiring")
    m.table([["IC", "Half A (pins 1, 2, 3)", "Half B (pins 5, 6, 7)", "Pin 8", "Pin 4"],
             ["U1", "left buffer (U1a)", "left tone (U1b)", "+15 V", "−15 V"],
             ["U2", "left gain (U2a)", "right gain (U2b)", "+15 V", "−15 V"],
             ["U3", "right buffer (U3a)", "right tone (U3b)", "+15 V", "−15 V"]], [1, 3, 3, 1, 1])
    m.p("Each supply pin: 100 nF ceramic and 10 µF to ground, close to the IC. Each rail: " + rev["rpsu"] + " series and 100 µF. "
        "The supply network is from the datasheet and was not simulated.")

    h1("Waveforms")
    ms = lambda k: (d[k]["time"] - d[k]["time"][0]) * 1000  # noqa: E731
    t, vin = ms("sine"), d["sine"][f"v({spice.node('L_IN')})"]
    m.plot([(t, vin * 1000, "input (thick)", "C0-"), (t, d["sine"][f"v({OUT})"] * 1000, "output (dashed)", "k--")],
           "1 kHz sine, 100 mV RMS in, volume 87 % (0 dB, so the two traces coincide)", "mV", "Time (ms)",
           log=False, height=2.3)
    for key, title in (("sq_100", "100 Hz square wave (sag shows the low-frequency limit)"),
                       ("sq_flat", "1 kHz square wave"), ("sq_10k", "10 kHz square wave (rounding shows the top end)")):
        lines = [(ms(key), d[key][f"v({spice.node('L_IN')})"] * 1000, "input", "C7:"),
                 (ms(key), d[key][f"v({OUT})"] * 1000, "output, tones centred")]
        if key == "sq_flat":
            lines.append((ms("sq_boost"), d["sq_boost"][f"v({OUT})"] * 1000, "output, bass and treble max"))
        m.plot(lines, f"{title}, ±100 mV in", "mV", "Time (ms)", log=False, height=2.0)
    m.plot([(ms("clip"), d["clip"][f"v({OUT})"], "output")],
           "Overload: 2 V RMS 50 Hz in, bass and volume maximum", "Volts", "Time (ms)", log=False, height=2.3,
           limits=((13, "typical NE5532 swing on ±15 V, about ±13 V"), (-13, "_")))
    m.p("The op-amp model limits softly at about ±13.7 V and has no slew-rate limit. A real NE5532 clips "
        "earlier and more sharply, and may look different at fast edges.", doc.SMALL)

    h1("Frequency response and control curves")
    pct = {0: "min", .25: "25 %", .5: "centre", .75: "75 %", 1: "max"}
    for key, name in (("bass", "Bass"), ("treble", "Treble")):
        m.plot([(*curve(d[(key, x)]), pct[x]) for x in pct], f"{name} control, volume 87 %", "Gain (dB)", ylim=(-10, 10))
    m.plot([(*curve(d[("vol", x)]), f"{int(x * 100)} %") for x in (.05, .15, .3, .5, .87, 1)],
           "Volume control, tones centred", "Gain (dB)", ylim=VOL_DB)

    h1("Volume law and loudness")
    steps = (0, .05, .1, .15, .2, .25, .3, .4, .5, .6, .7, .8, .85, .87, .9, .95, 1)
    law = [(100 * x, at(d[("vol", x)], 1000)) for x in steps[1:]]
    m.plot([([x for x, _ in law], [y for _, y in law], "simulated", "o-")], "Volume law at 1 kHz", "Gain (dB)",
           "Knob rotation (%)", log=False, ylim=VOL_DB,
           marks=[(x, y, "datasheet claim") for x, y in ((15, -15.7), (50, -8.3), (87, 0), (100, 5.8))])
    xs = (.05, .1, .15, .25, .5, .7, .87, 1)
    m.table([["Rotation", *[f"{int(x * 100)} %" for x in xs]],
             ["1 kHz gain (dB)", *[f"{at(d[('vol', x)], 1000):+.1f}" for x in xs]]], [2.4] + [1] * len(xs))
    m.plot([(*curve(d[("loud", x, loud)]), f"{int(x * 100)} % {'loudness' if loud else 'normal'}",
             f"C{k}{'-' if loud else '--'}") for k, x in enumerate((.1, .25, .5)) for loud in (False, True)],
           "Loudness off (dashed) and on (solid)", "Gain (dB)", ylim=VOL_DB)
    shape = []
    for x in (.1, .15, .25, .5, .87):
        f, on = curve(d[("loud", x, True)])
        diff = on - curve(d[("loud", x, False)])[1]
        shape.append((f, diff - np.interp(1000, f, diff), f"{int(x * 100)} %"))
    m.plot(shape, "Tone shape added by the loudness switch (1 kHz set to 0 dB)", "Boost against 1 kHz (dB)")

    h1("Phase and impedance")
    f = unity["frequency"].real
    m.plot([(f, np.degrees(np.angle(unity[f"v({OUT})"])), "output against input")], "Phase, tones centred",
           "Degrees", height=2.2)
    fz = d["zout"]["frequency"].real
    m.plot([(fz, abs(d["zout"][f"v({OUT})"]), "output impedance")], "Output impedance", "Ω", height=2.2,
           ylim=(0, None))
    m.plot([(f, 1 / np.maximum(abs(unity["i(vin)"]), 1e-12) / 1000, "input impedance")], "Input impedance", "kΩ",
           height=2.2, ylim=(0, None))

    h1("Tolerance analysis")
    rows = [["Frequency", "Nominal", "Lowest", "Highest", "Spread"]]
    for f in (20, 100, 1000, 10000, 20000):
        v = [at(d[("mc", i)], f) for i in range(200)]
        rows.append([f"{f} Hz", f"{at(unity, f):+.2f} dB", f"{min(v):+.2f}", f"{max(v):+.2f}", f"{max(v) - min(v):.2f} dB"])
    m.p("200 random builds with resistors ±1 %, pots ±20 % track resistance, capacitors ±5 % (tone capacitors "
        "±2 %). Volume pot at 87 % of travel, tones centred. Two channels can differ by up to the spread. "
        "Pot taper and gang tracking errors are not included.")
    m.table(rows)
    f = d[("mc", 0)]["frequency"].real
    runs = np.array([curve(d[("mc", i)])[1] for i in range(200)])
    nominal = np.interp(np.log(f), np.log(unity["frequency"].real), curve(unity)[1])
    m.plot([(f, nominal, "nominal", "k-")], "Spread of 200 simulated builds", "Gain (dB)",
           band=(f, runs.min(0), runs.max(0), "lowest to highest build"))

    h1("Adjustment and test procedure")
    m.p("There are no trimmers. Test in this order. Limits come from the simulation above; allow ±1 dB on a real unit.")
    g = lambda key, f: at(d[key], f) - at(unity, f)
    m.table([["Step", "Set up", "Measure", "Expected"],
             ["1", "Power off, ICs out", "Resistance from each rail to ground", "no short circuit"],
             ["2", "±15 V, no signal", "DC at TP6 and every op-amp output", "within ±20 mV"],
             ["3", "1 kHz 100 mV RMS, controls centred, volume 87 %", "AC at L_OUT", f"{100 * 10 ** (at(unity, 1000) / 20):.0f} mV RMS"],
             ["4", "As step 3, volume maximum", "AC at L_OUT", f"{100 * 10 ** (at(d[('vol', 1)], 1000) / 20):.0f} mV RMS"],
             ["5", "50 Hz, bass maximum then minimum", "Change from centre", f"{g(('bass', 1), 50):+.1f} / {g(('bass', 0), 50):+.1f} dB"],
             ["6", "10 kHz, treble maximum then minimum", "Change from centre", f"{g(('treble', 1), 10000):+.1f} / {g(('treble', 0), 10000):+.1f} dB"],
             ["7", "20 Hz, controls centred", "Change from 1 kHz", f"{at(unity, 20) - at(unity, 1000):+.1f} dB"],
             ["8", "Repeat 2 to 7 on the right channel", "Compare with left", "within 1 dB"]], [0.5, 3, 2.3, 1.7])

    m.h2("Optional modification: less hiss")
    m.p("Replace R_bias3 (16 kΩ, at the U2A input; the matching part on the right channel too) with a wire link. "
        "Simulated with the lab's op-amp model: output noise falls from 5.9 to 4.3 µV A-weighted (about 2.9 dB) with the same "
        "gain at 20 Hz, 1 kHz and 20 kHz. Not yet built or measured; check output DC offset after fitting. "
        "The drawings and parts list show the unit without this change. See docs/V-SHUNT_NOISE.md.")
    h1("Troubleshooting (from fault simulation)")
    m.p("Every resistor and capacitor was opened and shorted one at a time in simulation. Find the symptom, "
        "then check the listed test point first: it is the first one that differs from the voltage chart. "
        "Tones are centred and loudness is off, so faults in the tone and loudness parts may not show here. "
        "Op-amp, pot and switch faults are not simulated.")
    m.table([["Symptom", "First bad TP", "Suspect parts and failure"], *troubleshooting(d)], [2, 0.9, 4.2])

    h1("Parts list (stereo)")
    bom = {}
    for p in spec["parts"]:
        if p["type"] in ("resistor", "capacitor", "potentiometer", "switch"):
            bom.setdefault((p["type"], p["value"]), []).append(p["ref"])
    rows = [["Type", "Value", "Designators (each channel)", "Qty"]]
    for (kind, val), refs in sorted(bom.items()):
        ganged = kind in ("potentiometer", "switch")
        rows.append([kind, val, ", ".join(refs), f"{len(refs)} dual" if ganged else 2 * len(refs)])
    rows += [["IC", "NE5532P DIP-8", "U1, U2, U3", 3], ["resistor", rev["rpsu"] + " 0.5 W", "R_psu (one per rail)", 2],
             ["capacitor", "100nF", "IC supply decoupling", 6], ["capacitor", "10µF/25V", "IC supply decoupling", 6],
             ["capacitor", "100µF/25V", "rail bulk", 2]]
    m.table(rows, [1.4, 1.6, 3.5, 0.8])
    m.p("Tolerance and dielectric: 1 % metal film resistors; polypropylene film for Cb and Ct; C0G for C_LT.")

    h1("Wiring list (left channel)")
    m.p("Every connection, generated from the netlist. The right channel is identical with U3a, U3b and U2b.")
    m.table([["Net", "Connect together"], *[[n, ",  ".join(p)] for n, p in spec["nets"].items()]], [1.2, 5])

    h1("Method and limits")
    m.p("ngspice (compiled to WebAssembly, npm package eecircuit-engine). Op-amp: behavioural model of the NE5532 "
        "(100 dB, 10 MHz, ±13 V swing, 200 nA, 0.5 mV). It does not model noise, distortion, slew limiting or "
        "crosstalk, so those claims stay unverified. Load: 100 kΩ. Source impedance: zero. Pots: ideal linear "
        "tracks. No PCB layout is included because none has been designed or checked. This manual is not a "
        "substitute for measurements on a built unit, or for a safety review of the power supply.")


def service_info(d):
    """The facts common.py needs, computed from the Rev B simulation."""
    unity = d[("vol", .87)]
    zin = 1 / np.interp(1000, unity["frequency"].real, abs(unity["i(vin)"])) / 1000
    zout = abs(np.interp(1000, d["zout"]["frequency"].real, abs(d["zout"][f"v({OUT})"])))
    bass = [at(d[("bass", x)], 50) - at(unity, 50) for x in (1, 0)]
    treble = [at(d[("treble", x)], 10000) - at(unity, 10000) for x in (1, 0)]
    dc = {tp: float(d["op"][f"v({spice.node(net)})"][0]) for tp, net, _ in TEST_POINTS}
    levels = [[f"{tp} {label}", f"{100 * 10 ** (at(unity, 1000, spice.node(net)) / 20):.0f} mV RMS, {dc[tp]:+.3f} V DC"]
              for tp, net, label in TEST_POINTS]
    return {
        "use": "Line-level stereo preamplifier between a source (player, phone, tuner) and a power amplifier, "
               "with bass, treble, loudness and volume controls. Indoor, dry use.",
        "misuse": "Driving loudspeakers or headphones directly; microphone or turntable inputs (no RIAA stage); "
                  "running without the ±15 V regulated supply; outdoor or wet places.",
        "hazards": [("DANGER", "A mains power supply for this unit carries lethal voltage. Unplug before opening; "
                               "use an earthed metal case and a fused inlet."),
                    ("CAUTION", "Electrolytic capacitors fitted the wrong way round can burst."),
                    ("NOTICE", "Turn the connected power amplifier down before power-on: a fault can put DC or a "
                               "loud thump on the output.")],
        "spec": [["Supply", "±15 V DC regulated", "design"],
                 ["Maximum gain at 1 kHz", f"{at(d[('vol', 1)], 1000):+.1f} dB", "SIM"],
                 ["Input impedance, 1 kHz", f"{zin:.0f} kΩ", "SIM"],
                 ["Output impedance, 1 kHz", f"{zout:.0f} Ω", "SIM"],
                 ["Bass at 50 Hz, knob max / min", f"{bass[0]:+.1f} / {bass[1]:+.1f} dB", "SIM"],
                 ["Treble at 10 kHz, knob max / min", f"{treble[0]:+.1f} / {treble[1]:+.1f} dB", "SIM"],
                 ["Signal-to-noise, A-weighted", "about 104 dB", "SIM (lab)"],
                 ["THD", "0.0004 % (ideal op-amp model; real value higher)", "SIM (lab)"],
                 ["Size, weight, power draw", "not defined: no enclosure or PCB", "—"]],
        "parts": ["NE5532"],
        "flow": [("Are +15 V on pin 8 and −15 V on pin 4 of U1, U2, U3?",
                  "Repair the supply first: regulator, fuse, series resistor, shorted capacitor."),
                 ("Is every op-amp output within 20 mV of 0 V DC?",
                  "Check that op-amp, its input resistor to ground and feedback parts."),
                 ("With 100 mV 1 kHz in, is TP2 about 100 mV?", "Check J_IN, C_in, R_bias1, U1a."),
                 ("Is the level at TP3 as in the level table, tones centred?", "Check R1, R2, U1b and the tone network."),
                 ("Does TP4 follow the volume knob?", "Check VR3, SW1 and the loudness parts."),
                 ("Is TP6 as in the level table?", "Check C_couple, Rg, Rf, U2a, R_out, C_out, J_OUT.")],
        "levels": levels,
        "record": [("Supply rails at U1, U2, U3", "+15 V and −15 V, each ±0.5 V"),
                   ("DC offset at L_OUT and R_OUT", "under 20 mV"),
                   ("1 kHz, 100 mV in, tones centred, volume 87 %", "about 100 mV out, both channels"),
                   ("Bass and treble end to end, 50 Hz / 10 kHz", "as in the specification, ±1 dB"),
                   ("Square wave 1 kHz on the oscilloscope", "no ringing or oscillation")],
        "revisions": [["A", "First netlist. Weak tone range, loudness mainly changed level, bass rolled off."],
                      ["B", "Corrected tone, coupling and loudness network. Current released drawing."],
                      ["C", "Candidate only (not in this manual): new tone-network values from the lab optimiser."]],
    }


def measurements(d):
    """(name, value, unit) read from one version's simulation."""
    unity = d[("vol", .87)]
    u = at(unity, 1000)
    tone = lambda key, f: at(d[key], f) - at(unity, f)  # noqa: E731
    loud = lambda f: at(d[("loud", .15, True)], f) - at(d[("loud", .15, False)], f)  # noqa: E731
    mc = [at(d[("mc", i)], 1000) for i in range(200)]
    checks = spec_checks(d)
    return [
        ("Maximum gain, 1 kHz", at(d[("vol", 1)], 1000), "dB"), ("Gain at 87 % rotation, 1 kHz", u, "dB"),
        ("Response at 20 Hz against 1 kHz", at(unity, 20) - u, "dB"),
        ("Bass max, 50 Hz", tone(("bass", 1), 50), "dB"), ("Bass min, 50 Hz", tone(("bass", 0), 50), "dB"),
        ("Treble max, 10 kHz", tone(("treble", 1), 10000), "dB"), ("Treble min, 10 kHz", tone(("treble", 0), 10000), "dB"),
        ("Treble max, 3 kHz", tone(("treble", 1), 3000), "dB"), ("Both tones max, 1 kHz", tone("both_max", 1000), "dB"),
        ("Loudness at 15 %: level change, 1 kHz", loud(1000), "dB"),
        ("Loudness at 15 %: 100 Hz against 1 kHz", loud(100) - loud(1000), "dB"),
        ("Loudness at 15 %: 10 kHz against 1 kHz", loud(10000) - loud(1000), "dB"),
        ("Output impedance, 1 kHz", float(abs(np.interp(1000, d["zout"]["frequency"].real, abs(d["zout"][f"v({OUT})"])))), "Ω"),
        ("Output peak, 2 V RMS 50 Hz, bass and volume max", float(np.max(abs(d["clip"][f"v({OUT})"]))), "V"),
        ("Spread over 200 builds, 1 kHz", max(mc) - min(mc), "dB"),
        ("Datasheet claims met", sum(r[3] == "PASS" for r in checks), ""),
        ("Datasheet claims not met", sum(r[3] == "FAIL" for r in checks), "")]


def compare(m, old, new):
    m.h1("COMPARE · Old and new: parts")
    m.p("Old = Rev A, the original netlist. New = Rev B. Every figure in this part is SIM, not measured on a built unit.")
    a, b = parts_of(REV_A), parts_of(SPEC)
    rows = [["Part", "Old", "New"]] + [[r, a[r]["value"], b[r]["value"]] for r in a if a[r]["value"] != b[r]["value"]]
    rows += [[r, "not fitted", b[r]["value"]] for r in b if r not in a]
    rows += [["R_psu, each rail (not in netlist)", "100 Ω", "10 Ω"],
             ["SW1 wiring", "switch returns after C_couple",
              "switch returns to the volume wiper"]]
    m.table(rows, [1.6, 1.7, 1.7])

    m.h1("COMPARE · Simulated readings side by side")
    fmt = lambda v, unit: f"{v}" if not unit else (f"{v:+.2f} {unit}" if unit == "dB" else f"{v:.1f} {unit}")  # noqa: E731
    rows = [["Reading", "Old", "New", "Change"]]
    for (name, x, unit), (_, y, _) in zip(measurements(old), measurements(new)):
        rows.append([name, fmt(x, unit), fmt(y, unit), f"{y - x:+.2f} {unit}" if unit else f"{y - x:+d}"])
    m.table(rows, [3, 1.1, 1.1, 1.1])
    m.h2("Datasheet claims, pass or fail")
    m.table([["Item", "Claimed", "Old", "New"],
             *[[x[0], x[1], f"{x[2]} ({x[3]})", f"{y[2]} ({y[3]})"] for x, y in zip(spec_checks(old), spec_checks(new))
               if x[3] != "NOT VERIFIED"]], [2.8, 1.2, 1.6, 1.6])

    m.h1("COMPARE · Charts, old dashed and new solid")

    def both(pairs, title, ylim):
        lines = []
        for k, (key, label) in enumerate(pairs):
            lines += [(*curve(old[key]), f"old {label}", f"C{k}--"), (*curve(new[key]), f"new {label}", f"C{k}-")]
        m.plot(lines, title, "Gain (dB)", ylim=ylim)

    both([(("bass", 1), "bass max"), (("bass", 0), "bass min")], "Bass control", (-10, 10))
    both([(("treble", 1), "treble max"), (("treble", 0), "treble min")], "Treble control", (-10, 10))
    both([(("vol", .87), "87 %")], "Response with tones centred", (-1, .5))
    both([(("loud", .15, False), "normal"), (("loud", .15, True), "loud")], "Loudness at 15 % volume", VOL_DB)
    both([(("vol", .15), "15 %"), (("vol", .5), "50 %"), (("vol", 1), "max")], "Volume control", VOL_DB)


def loudness_theory(m, new):
    m.h1("COMPARE · Loudness: formulas and target")
    m.p("Equal-loudness level by ISO 226:2003: Lp = (10/af)·lg(Af) − Lu + 94, with "
        "Af = 4.47e-3·(10^(0.025·Ln) − 1.15) + [0.4·10^((Tf+Lu)/10 − 9)]^af. The extra boost needed at f when the "
        "level falls from Ln1 to Ln2 is [Lp(f,Ln2) − Lp(1k,Ln2)] − [Lp(f,Ln1) − Lp(1k,Ln1)].")
    got = lambda f: (at(new[("loud", .15, True)], f) - at(new[("loud", .15, False)], f)  # noqa: E731
                     - at(new[("loud", .15, True)], 1000) + at(new[("loud", .15, False)], 1000))
    m.table([["Extra against 1 kHz", "80 to 70 phon", "80 to 60 phon", "80 to 40 phon", "New circuit, 15 %"],
             *[[f"{f} Hz", *[f"{iso226.extra(f, quiet=q):+.1f} dB" for q in (70, 60, 40)], f"{got(f):+.1f} dB"]
               for f in (50, 100, 10000)]], [1.6, 1, 1, 1, 1.2])
    m.p("The datasheet asks for +6 to +8 dB at 50 Hz with +4 to +5 dB at 1 kHz, so only about 2 to 3 dB of extra bass. "
        "The new circuit meets those figures. By ISO 226 that compensates a small drop in level (roughly 10 phon), "
        "not a large one. Real loudness also depends on speaker and room levels, which no fixed network knows.")


def main():
    old, new = simulate(REV_A), simulate(SPEC)
    out = doc.HERE / "pdf"
    out.mkdir(exist_ok=True)
    checks = {"rev_a": spec_checks(old), "rev_b": spec_checks(new)}
    (out / "vshunt_results.json").write_text(json.dumps(checks, ensure_ascii=False, indent=1), encoding="utf-8")
    count = {k: (sum(r[3] == "PASS" for r in v), sum(r[3] == "FAIL" for r in v)) for k, v in checks.items()}

    m = doc.Manual(out / "V-SHUNT-1_service_manual.pdf", "V-SHUNT ULTIMATE PREAMP — Service Manual",
                   "V-SHUNT-1 · Rev A (old) and Rev B (new)")
    m.cover("V-SHUNT ULTIMATE<br/>PREAMP", "V-SHUNT-1", "Service Manual — old and new circuit, with comparison", [
        ["OLD (Rev A)", f"SIM: {count['rev_a'][0]} datasheet claims met, {count['rev_a'][1]} not met. Reference only."],
        ["NEW (Rev B)", f"SIM: {count['rev_b'][0]} datasheet claims met, {count['rev_b'][1]} not met."],
        ["COMPARE", "Parts, readings and charts side by side, at the end"],
        ["Release status", "<b>Not ready for production.</b> Calculated and simulated only."],
        ["Built unit measured", "No. No bench data exists."]])

    spec_old = copy.deepcopy(REV_A)
    spec_old["title"] += " (OLD, REV A)"
    spec_old["notes"] = ["OLD circuit, Rev A, kept for reference. " + " ".join(spec_old.get("notes", []))]
    spec_new = copy.deepcopy(SPEC)
    spec_new["title"] += " (NEW, REV B)"
    info = service_info(new)
    common.front(m, info)
    common.service(m, info)
    m.h2("Expected signal levels (Rev B): 100 mV RMS 1 kHz in, volume 87 %, tones centred")
    m.table([["Test point", "SIM level and DC"], *info["levels"]], [3, 3])
    m.p("Test-point positions on a board: not defined, there is no PCB layout. Use the pins named above.")
    m.h2("Power and ground wiring")
    m.blocks([("", [("±15 V SUPPLY", "regulated"), ("SERIES R", "10 Ω each rail"), ("RESERVOIR", "100 µF each"),
                    ("AT EACH IC", "100 nF + 10 µF")])])
    m.p("Ground every input, output and decoupling part to one star point; join it to the chassis at one place.")
    section(m, {"tag": "OLD", "rpsu": "100 Ω",
                "sw1": "SW1 adds the R_LB/C_LB and R_LT/C_LT paths around C_couple.",
                "intro": "<b>Old circuit (Rev A), kept for reference. Do not build this version.</b> Tone range is under "
                         "half the claim, the loudness switch mainly raises the level, and 20 Hz is rolled off."},
            spec_old, old)
    section(m, {"tag": "NEW", "rpsu": "10 Ω",
                "sw1": "SW1 connects two paths from the tone output to the wiper: R_LB and R_LB2 with C_LB and R_LB3 to ground at their junction (bass), and C_LT with R_LT (treble).",
                "intro": "<b>New circuit (Rev B).</b> Tone range is about ±8 dB bass and ±6 dB treble, short of the "
                         "claim. Loudness adds level and a little extra bass and treble, and fades out as the volume is turned up. Never built."},
            spec_new, new)
    compare(m, old, new)
    loudness_theory(m, new)
    common.back(m, info)
    m.save()
    for k, (ok, bad) in count.items():
        print(f"{k}: {ok} pass, {bad} fail")


if __name__ == "__main__":
    main()
