"""python vshunt_manual.py -> out/V-SHUNT-1_service_manual.pdf + out/vshunt_results.json"""
import copy
import json
import random

import numpy as np

import doc
import spice

SPEC = json.loads((doc.HERE.parent / "specs" / "vshunt.json").read_text(encoding="utf-8"))
REV_A = json.loads((doc.HERE.parents[1] / "tool_tests" / "datasheet_check" / "vshunt_rev_a.json").read_text(encoding="utf-8"))
AC = ".ac dec 40 10 40k"
OUT = spice.node("L_OUT")
PARTS = {p["ref"]: p for p in SPEC["parts"]}
TEST_POINTS = [("TP1", "U1A_INP", "U1a pin 3 (buffer input)"), ("TP2", "NODE_A", "U1a pin 1 (buffer output)"),
               ("TP3", "NODE_B", "U1b pin 7 (tone output)"), ("TP4", "VOL_WIPER", "VR3 wiper"),
               ("TP5", "U2A_OUT", "U2a pin 1 (gain output)"), ("TP6", "L_OUT", "L_OUT jack")]


def at(result, f, net=OUT):
    """Gain in dB at frequency f."""
    return float(20 * np.log10(np.interp(f, result["frequency"].real, abs(result[f"v({net})"])) + 1e-12))


def curve(result, net=OUT):
    return result["frequency"].real, 20 * np.log10(abs(result[f"v({net})"]) + 1e-12)


def right_channel():
    spec = copy.deepcopy(SPEC)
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
    spec["title"] = SPEC["title"].replace("LEFT", "RIGHT")
    spec["notes"] = ["Mirror of the left channel. Part designators without a new number have a twin of the same "
                     "name on the left channel. Supply pins and decoupling: see the power wiring table."]
    spec.pop("source", None)
    return spec


def simulate():
    d = {}
    jobs = {}

    def job(key, **kw):
        analysis = kw.pop("analysis", AC)
        jobs[key] = spice.preamp(kw.pop("spec", SPEC), analysis, **kw)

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
    for key, v in (("a_bass_max", {"VR1": 1}), ("a_bass_min", {"VR1": 0}), ("a_treble_max", {"VR2": 1}),
                   ("a_treble_min", {"VR2": 0}), ("a_flat", {}), ("a_both", {"VR1": 1, "VR2": 1})):
        job(key, spec=REV_A, pos=v)
    tran = ".tran 5u 404m 400m 5u"  # record after the coupling capacitors settle
    job("sine", analysis=".tran 5u 6m 2m 5u", vin="sin(0 0.1414 1k)")
    job("sq_flat", analysis=tran, vin="pulse(-0.1 0.1 0 1u 1u 499u 1m)")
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


def main():
    d = simulate()
    out = doc.HERE / "pdf"
    out.mkdir(exist_ok=True)
    checks = spec_checks(d)
    fails = [r for r in checks if r[3] == "FAIL"]
    passes = sum(r[3] == "PASS" for r in checks)
    unity = d[("vol", .87)]
    (out / "vshunt_results.json").write_text(json.dumps(checks, ensure_ascii=False, indent=1), encoding="utf-8")

    m = doc.Manual(out / "V-SHUNT-1_service_manual.pdf", "V-SHUNT ULTIMATE PREAMP — Service Manual", "V-SHUNT-1 · Rev B")
    m.cover("V-SHUNT ULTIMATE<br/>PREAMP", "V-SHUNT-1", "Service Manual — stereo tone and volume preamplifier", [
        ["Electrical checks", f"SIM: {passes} datasheet claims met, {len(fails)} NOT met — see section 1"],
        ["Release status", "<b>Not ready for production.</b> Calculated and simulated only; Rev B has never been built."],
        ["Built unit measured", "No. No bench data exists."]])

    m.h1("Verification summary")
    m.p("Each claim in the project datasheet was compared with an ngspice simulation of the Rev B netlist. "
        "A FAIL means the datasheet figure is not met; section 2 says why. (Left channel; the right channel has the same parts and connections).")
    m.table([["Item", "Claimed", "SIM result", "Status"], *checks], [3.2, 1.3, 1.6, 1], status=3)

    m.h1("Revision B: changes and remaining limits")
    m.table([["Part", "Rev A", "Rev B", "Reason"],
             ["R1, R2", "4.7 kΩ", "18 kΩ", "tone range"], ["Ct1, Ct2", "4.7 nF", "5.6 nF", "treble range"],
             ["Cb", "82 nF", "100 nF", "bass range"], ["C_couple", "2.2 µF", "10 µF", "20 Hz response"],
             ["R_bias3", "5.6 kΩ", "16 kΩ", "matches Rf"], ["R_LB, C_LB", "1.5 kΩ, 10 µF", "2.2 kΩ, 220 nF", "loudness"],
             ["SW1 wiring", "see Rev A", "new", "series R-C to ground at the switch"],
             ["R_psu (each rail)", "100 Ω", "10 Ω", "keeps supply voltage at the ICs"]], [1.4, 1.2, 1.2, 2])
    rows = [["Setting", "Rev A", "Rev B"]]
    for label, a, b, f in (("Bass max, 50 Hz", "a_bass_max", ("bass", 1), 50), ("Bass min, 50 Hz", "a_bass_min", ("bass", 0), 50),
                           ("Treble max, 10 kHz", "a_treble_max", ("treble", 1), 10000),
                           ("Treble min, 10 kHz", "a_treble_min", ("treble", 0), 10000),
                           ("Treble max, 3 kHz", "a_treble_max", ("treble", 1), 3000),
                           ("Both max, 1 kHz", "a_both", "both_max", 1000)):
        rows.append([label, f"{at(d[a], f) - at(d['a_flat'], f):+.1f} dB", f"{at(d[b], f) - at(unity, f):+.1f} dB"])
    m.h2("Tone range")
    m.table(rows, [2, 1, 1])
    m.p("The honest rating is about ±8 dB bass at 50 Hz and ±6 dB treble at 10 kHz. The datasheet's ±9.5 / ±9 dB "
        "is not reached: with this circuit, more treble at 10 kHz also means much more lift at 3 kHz.")
    m.plot([(*curve(d[k]), l, st) for k, l, st in (("a_bass_max", "bass max, Rev A", "C0--"), ("a_bass_min", "bass min, Rev A", "C1--"),
                                                   (("bass", 1), "bass max, Rev B", "C0"), (("bass", 0), "bass min, Rev B", "C1"),
                                                   ("a_treble_max", "treble max, Rev A", "C2--"), (("treble", 1), "treble max, Rev B", "C2"))],
           "Tone range: Rev A and Rev B", "Gain (dB)")
    m.h2("Loudness")
    rel = lambda x, f: (at(d[("loud", x, True)], f) - at(d[("loud", x, False)], f)
                        - at(d[("loud", x, True)], 1000) + at(d[("loud", x, False)], 1000))
    m.table([["Rotation", "Level change at 1 kHz", "100 Hz against 1 kHz", "10 kHz against 1 kHz"],
             *[[f"{int(x * 100)} %", f"{at(d[('loud', x, True)], 1000) - at(d[('loud', x, False)], 1000):+.1f} dB",
                f"{rel(x, 100):+.1f} dB", f"{rel(x, 10000):+.1f} dB"] for x in (.1, .15, .25, .5, .87)]], [1, 1.5, 1.5, 1.5])
    m.p("Switching loudness on lowers the midrange and keeps more of the bass, so the sound gets quieter as well as "
        "fuller. The datasheet's absolute boost figures therefore show as FAIL. The effect is still present at the "
        "87 % (unity) position and disappears only at maximum volume. The treble lift is small.")
    m.h2("Headroom")
    peak = float(np.max(abs(d["clip"][f"v({OUT})"])))
    m.p(f"With bass and volume at maximum, a 2 V RMS 50 Hz input reaches {peak:.1f} V peak, at the op-amp's limit, "
        "so it clips. Keep the source below about 1.7 V RMS when using full bass boost.")

    m.h1("Block diagram and circuit description")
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
        "linear track toward a logarithmic feel. SW1 connects R_LB with C_LB (to ground) and R_LT with C_LT to the wiper.")
    m.h2("Output gain (U2a / U2b)")
    m.p("Inverting gain Rf/Rg = 16k/8.2k = +5.8 dB. R_out (100 Ω) and C_out isolate the output. Two inverting "
        "stages give a non-inverted output.")

    m.sheet(SPEC, "Schematic — left channel")
    m.sheet(right_channel(), "Schematic — right channel")

    m.h1("DC voltage chart")
    m.p("Supply ±15 V, no signal, meter to ground. SIM values. The op-amp model has typical bias current and "
        "offset; a real unit will differ by some millivolts.")
    m.table([["Test point", "Location", "DC (mV)", "AC at 1 kHz (mV RMS, 100 mV RMS in)"],
             *[[tp, where, f"{float(d['op'][f'v({spice.node(n)})'][0]) * 1000:+.1f}",
                f"{100 * 10 ** (at(unity, 1000, spice.node(n)) / 20):.1f}"] for tp, n, where in TEST_POINTS]], [1, 3, 1, 2])
    m.p("AC values: tones centred, volume at 87 %, loudness off.")
    m.h2("IC and power wiring")
    m.table([["IC", "Half A (pins 1, 2, 3)", "Half B (pins 5, 6, 7)", "Pin 8", "Pin 4"],
             ["U1", "left buffer (U1a)", "left tone (U1b)", "+15 V", "−15 V"],
             ["U2", "left gain (U2a)", "right gain (U2b)", "+15 V", "−15 V"],
             ["U3", "right buffer (U3a)", "right tone (U3b)", "+15 V", "−15 V"]], [1, 3, 3, 1, 1])
    m.p("Each supply pin: 100 nF ceramic and 10 µF to ground, close to the IC. Each rail: 10 Ω series and 100 µF. "
        "The supply network is from the datasheet and was not simulated.")

    m.h1("Waveforms")
    t = d["sine"]["time"] * 1000
    m.plot([(t, d["sine"][f"v({spice.node('L_IN')})"], "input"), (t, d["sine"][f"v({OUT})"], "output")],
           "1 kHz sine, 100 mV RMS in, volume 87 %", "Volts", "Time (ms)", log=False)
    m.plot([(d[k]["time"] * 1000, d[k][f"v({OUT})"], l) for k, l in (("sq_flat", "tones centred"), ("sq_boost", "bass and treble max"))],
           "1 kHz square wave at the output", "Volts", "Time (ms)", log=False)
    m.plot([(d["clip"]["time"] * 1000, d["clip"][f"v({OUT})"], "output")],
           "Overload: 2 V RMS 50 Hz, bass and volume maximum", "Volts", "Time (ms)", log=False)

    m.h1("Frequency response and control curves")
    pct = {0: "min", .25: "25 %", .5: "centre", .75: "75 %", 1: "max"}
    for key, name in (("bass", "Bass"), ("treble", "Treble")):
        m.plot([(*curve(d[(key, x)]), pct[x]) for x in pct], f"{name} control", "Gain (dB)", ylim=(-10, 10))
    m.plot([(*curve(d[("vol", x)]), f"{int(x * 100)} %") for x in (.05, .15, .3, .5, .87, 1)], "Volume control", "Gain (dB)")
    m.plot([(*curve(d[("loud", x, l)]), f"{int(x * 100)} % {'loud' if l else 'normal'}", ("-" if l else "--"))
            for x in (.1, .5) for l in (False, True)], "Loudness off and on", "Gain (dB)")
    xs = [x for x in (.05, .1, .15, .2, .25, .3, .4, .5, .6, .7, .8, .85, .87, .9, .95, 1)]
    m.table([["Rotation", *[f"{int(x * 100)}%" for x in xs[::2]]], ["1 kHz gain (dB)", *[f"{at(d[('vol', x)], 1000):.1f}" for x in xs[::2]]]],
            [2.4] + [1] * len(xs[::2]))

    m.h1("Tolerance analysis")
    rows = [["Frequency", "Nominal", "Lowest", "Highest", "Spread"]]
    for f in (20, 100, 1000, 10000, 20000):
        v = [at(d[("mc", i)], f) for i in range(200)]
        rows.append([f"{f} Hz", f"{at(unity, f):+.2f} dB", f"{min(v):+.2f}", f"{max(v):+.2f}", f"{max(v) - min(v):.2f} dB"])
    m.p("200 random builds with resistors ±1 %, pots ±20 % track resistance, capacitors ±5 % (tone capacitors "
        "±2 %). Volume pot at 87 % of travel, tones centred. Two channels can differ by up to the spread. "
        "Pot taper and gang tracking errors are not included.")
    m.table(rows)

    m.h1("Adjustment and test procedure")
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

    m.h1("Troubleshooting (from fault simulation)")
    m.p("Every resistor and capacitor was opened and shorted one at a time in simulation. Find the symptom, "
        "then check the listed test point first: it is the first one that differs from the voltage chart. "
        "Tones are centred and loudness is off, so faults in the tone and loudness parts may not show here. "
        "Op-amp, pot and switch faults are not simulated.")
    m.table([["Symptom", "First bad TP", "Suspect parts and failure"], *troubleshooting(d)], [2, 0.9, 4.2])

    m.h1("Parts list (stereo)")
    bom = {}
    for p in SPEC["parts"]:
        if p["type"] in ("resistor", "capacitor", "potentiometer", "switch"):
            bom.setdefault((p["type"], p["value"]), []).append(p["ref"])
    rows = [["Type", "Value", "Designators (each channel)", "Qty"]]
    for (kind, val), refs in sorted(bom.items()):
        ganged = kind in ("potentiometer", "switch")
        rows.append([kind, val, ", ".join(refs), f"{len(refs)} dual" if ganged else 2 * len(refs)])
    rows += [["IC", "NE5532P DIP-8", "U1, U2, U3", 3], ["resistor", "10Ω 0.5 W", "R_psu (one per rail)", 2],
             ["capacitor", "100nF", "IC supply decoupling", 6], ["capacitor", "10µF/25V", "IC supply decoupling", 6],
             ["capacitor", "100µF/25V", "rail bulk", 2]]
    m.table(rows, [1.4, 1.6, 3.5, 0.8])
    m.p("Tolerance and dielectric: 1 % metal film resistors; polypropylene film for Cb and Ct; C0G for C_LT.")

    m.h1("Wiring list (left channel)")
    m.p("Every connection, generated from the netlist. The right channel is identical with U3a, U3b and U2b.")
    m.table([["Net", "Connect together"], *[[n, ",  ".join(p)] for n, p in SPEC["nets"].items()]], [1.2, 5])

    m.h1("Method and limits")
    m.p("ngspice (compiled to WebAssembly, npm package eecircuit-engine). Op-amp: behavioural model of the NE5532 "
        "(100 dB, 10 MHz, ±13 V swing, 200 nA, 0.5 mV). It does not model noise, distortion, slew limiting or "
        "crosstalk, so those claims stay unverified. Load: 100 kΩ. Source impedance: zero. Pots: ideal linear "
        "tracks. No PCB layout is included because none has been designed or checked. This manual is not a "
        "substitute for measurements on a built unit, or for a safety review of the power supply.")
    m.save()
    print(f"claims: {passes} pass, {len(fails)} fail")
    for r in checks:
        print("  ", " | ".join(r))


if __name__ == "__main__":
    main()
