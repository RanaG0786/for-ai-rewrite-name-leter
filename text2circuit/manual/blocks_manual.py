"""python blocks_manual.py -> pdf/<ID>_service_manual.pdf for the amplifier, phono, supply and protection blocks.
Every number comes from lab_report.json, written by `node report.mjs` in lab/; the text here is by hand."""
import json

import common
import doc

REPORT = json.loads((doc.HERE / "lab_report.json").read_text(encoding="utf-8"))
MAINS = ("DANGER", "Mains voltage can kill. Unplug before opening; keep primary wiring insulated and fused; "
                   "earth a metal case. Have mains wiring checked by a qualified person.")
CHARGE = ("WARNING", "The large capacitors stay charged after switch-off. Measure and discharge before touching.")
HOT = ("CAUTION", "Power transistors, regulators and heatsinks get hot enough to burn skin.")

BLOCKS = {
    "ab50_b": {
        "model": "AB50-B", "title": "50 W Class AB Amplifier", "name": "50 W CLASS AB<br/>AMPLIFIER", "parts": ["2N5401", "2N5551", "BD139", "BD140",
                                                                        "2SC5200", "2SA1943", "1N4148"],
        "use": "One channel of a 50 W audio power amplifier into 8 Ω, fed from the ±35 V supply.",
        "misuse": "Loads below 8 Ω, supplies above ±35 V, running without heatsink, fuses or speaker protection, "
                  "bridging two channels.",
        "hazards": [("WARNING", "±35 V rails: 70 V between them, with enough current to burn wiring. Fuse each rail."),
                    CHARGE, HOT,
                    ("NOTICE", "Many single-part faults put a rail on the speaker (see the fault tables). Never connect "
                               "a speaker until the output DC and idle current are right.")],
        "flow": [("Are both rails present and equal, with no fuse blown?", "Repair the supply (PSU-35 manual)."),
                 ("Is the DC voltage at the output within ±0.1 V?",
                  "Disconnect the speaker. Check the output-DC rows of the symptom table."),
                 ("Is the idle current of Q11 and Q12 near the specified value?",
                  "Check Q8, Rb1, Rb2, Cb, the drivers and output transistors."),
                 ("With a 1 kHz tone, is the gain as specified?", "Trace the signal from Cin; check Rf, Rg, Cg."),
                 ("Is the output clean into a dummy load, with no oscillation?",
                  "Check Cdom, Cb, Rz, Cz, Lout and the wiring of the supply decoupling.")],
        "revisions": [["A", "Basic three-stage amplifier."], ["B", "Short-circuit limiter Q13–Q15 added."]],
    },
    "riaa": {
        "model": "PH-1", "title": "Phono (RIAA) Stage", "name": "PHONO (RIAA)<br/>STAGE", "parts": ["NE5532"],
        "use": "Pre-amplifier for one channel of a moving-magnet record cartridge, fed from ±15 V.",
        "misuse": "Moving-coil cartridges without a step-up stage; supplies above ±18 V.",
        "hazards": [("NOTICE", "Reversed supply rails destroy the op-amp. Check polarity before fitting it."),
                    ("NOTICE", "Gain is high at low frequencies: turn the amplifier down before touching the input.")],
        "flow": [("Are +15 V and −15 V present at the op-amp?", "Repair the supply (PSU-15 manual)."),
                 ("Is the output DC near 0 V?", "Check U1, R1, R2 and the output parts."),
                 ("Is there gain at 1 kHz as specified?", "Check U1, Cin, Rg, Cg, R1."),
                 ("Are the 100 Hz and 10 kHz gains also right?", "Check C1, C2, R1, R2 values.")],
        "revisions": [["A", "First version."]],
    },
    "psu35": {
        "model": "PSU-35", "title": "±35 V Supply", "name": "±35 V<br/>SUPPLY", "parts": ["1N5408"],
        "use": "Unregulated split supply for the 50 W amplifier.",
        "misuse": "Powering equipment that needs a regulated rail; running outside an earthed enclosure.",
        "hazards": [MAINS, CHARGE, ("WARNING", "A shorted diode or capacitor overloads the transformer. The correct "
                                               "primary fuse must be fitted; the simulation does not model it.")],
        "flow": [("Is the primary fuse good?", "Look for a shorted diode or capacitor before fitting a new one."),
                 ("Is the transformer secondary AC present?", "Check mains wiring, switch and transformer."),
                 ("Are both DC rails near the specified voltage?", "Check the diodes and reservoir capacitors."),
                 ("Is the ripple low and equal on both rails?", "A capacitor or one diode is open.")],
        "revisions": [["A", "First version."]],
    },
    "psu15": {
        "model": "PSU-15", "title": "±15 V Regulated Supply", "name": "±15 V REGULATED<br/>SUPPLY", "parts": ["1N5408", "7815", "7915"],
        "use": "Regulated split supply for the preamplifier and phono stage.",
        "misuse": "Loads above the regulator rating; running outside an earthed enclosure.",
        "hazards": [MAINS, CHARGE, HOT, ("NOTICE", "The 78xx and 79xx pin orders differ. Check before fitting.")],
        "flow": [("Is the primary fuse good?", "Look for a shorted diode or capacitor."),
                 ("Is there raw DC at both regulator inputs?", "Check transformer, diodes and reservoir capacitors."),
                 ("Are the outputs +15 V and −15 V?", "Check for a shorted load or capacitor, then the regulator."),
                 ("Is the output quiet on the scope?", "Check the capacitors and the regulator's input voltage.")],
        "revisions": [["A", "First version."]],
    },
    "protect": {
        "model": "SP-1", "title": "Speaker Protection", "name": "SPEAKER<br/>PROTECTION", "parts": ["2N5551", "BD139", "1N4148"],
        "use": "Delays connecting the loudspeaker at switch-on and disconnects it on DC at the amplifier output.",
        "misuse": "As the only protection against fire or short circuit; switching DC above the relay contact rating.",
        "hazards": [("WARNING", "A relay may not be able to break a large DC current: use a relay with a DC rating for "
                                "the rail voltage, or it can arc and stay connected."),
                    ("NOTICE", "Test the trip with a battery or supply on the sense input before trusting a speaker to it.")],
        "flow": [("Is the board supply present?", "Check the supply feed and ground."),
                 ("Does the relay close after the turn-on delay?", "Check Rt, Ct, Dz, Rz, Q1, Q2 and the coil."),
                 ("Does it open for positive DC on the sense input?", "Check Rs, Cs and the positive detector."),
                 ("Does it open for negative DC too?", "Check the negative detector and its resistors."),
                 ("Does it stay closed with loud low-frequency signal?", "Check Cs.")],
        "revisions": [["A", "First version."]],
    },
}


def cell(key, value):
    if value is None:
        return "—"
    if isinstance(value, str):
        return value
    if "dB" in key and value < -100:
        return "no signal"
    return f"{value:g}"


def differs(key, value, good):
    if value is None or isinstance(value, str) or isinstance(good, str):
        return value != good
    floor = {"mA": 5, "(V)": 0.5, "(dB)": 0.5, "(s)": 0.2, "p-p)": 0.3}
    step = next((v for k, v in floor.items() if key.endswith(k)), 0.1)
    return abs(value - good) > max(step, 0.05 * abs(good))


def symptom(key, value, good):
    if "dB" in key:
        return "no signal" if value < -100 else f"{key.split(' (')[0]} {'low' if value < good else 'high'}"
    name = key.split(" (")[0].removesuffix(" mA")
    if isinstance(value, str) or isinstance(good, str):
        return f"{name}: {value}"
    return f"{name} {'low' if value < good else 'high'}" + (" (current)" if key.endswith("mA") else "")


def fault_pages(m, r):
    good = r["healthy"]
    keys = list(good)
    changed, same, stopped, symptoms = [], [], [], {}
    for f in r["faults"]:
        got = f["got"]
        if got is None:
            stopped.append(f["fault"])
            continue
        hits = [k for k in keys if differs(k, got[k], good[k])]
        if not hits:
            same.append(f["fault"])
            continue
        changed.append([f["fault"], *[f"<b>{cell(k, got[k])}</b>" if k in hits else cell(k, got[k]) for k in keys]])
        for k in hits:
            names = symptoms.setdefault(symptom(k, got[k], good[k]), [])
            if f["fault"] not in names:
                names.append(f["fault"])
    m.h1("Symptom to likely cause")
    m.p("SIM: each part was opened (one lead lifted) and shorted, one at a time. Find what you measure, then check "
        "the parts listed. Compare with the healthy readings in the next table.")
    m.table([["You find", "Faults that produce it"], *[[k, ", ".join(v)] for k, v in sorted(symptoms.items())]], [1.3, 5])
    m.h1("Fault table")
    m.p("Bold = differs from the healthy unit. Very large currents mean parts or fuses would be destroyed; the "
        "simulation has no fuses and no thermal damage.")
    m.table([["Fault", *keys], ["<b>Healthy</b>", *[cell(k, good[k]) for k in keys]], *changed],
            [2.2, *[1] * len(keys)])
    if same:
        m.p("<b>No change in these readings</b> (the fault can still matter for protection, noise, stability or "
            "ripple under other conditions): " + ", ".join(same) + ".")
    if stopped:
        m.p("<b>Not known</b> (the simulation did not finish): " + ", ".join(stopped) + ".")


def charts(m, analyses):
    for a in analyses:
        if a["name"] == "dc":
            m.h1("Voltages with no signal")
        else:
            m.h1(a["title"])
        for c in a.get("charts", []):
            if c.get("bars") or c.get("xy"):
                continue
            x = [v for s in c["series"] for v in s["x"]]
            audio = c.get("xLog") and min(x) >= 10 and max(x) <= 25000
            lines = [(s["x"], s["y"], s["name"], "o-" if s.get("points") else "--" if s.get("dash") else "-")
                     for s in c["series"]]
            m.plot(lines, c["title"], c["yLabel"], c["xLabel"], log=True if audio else "wide" if c.get("xLog") else False,
                   ylog=bool(c.get("yLog")), height=2.4,
                   limits=[(h["y"], h["label"]) for h in c.get("hLines", [])])
        for t in a.get("tables", []):
            m.h2(t["title"])
            m.table(t["rows"], [1.4, *[1] * (len(t["rows"][0]) - 1)])
        for note in a.get("notes", []):
            m.p(note)


def idle_check(m, good):
    """Idle current from the voltage across the output emitter resistors (no need to break a wire)."""
    m.h1("Idle current and output DC check")
    m.table([["Step", "Meter (DC volts)", "Expected (SIM, 25 °C)"],
             ["1. No speaker, input shorted, fuses fitted", "-", "-"],
             ["2. Switch on; watch the supply current and heatsink", "-", "no rapid heating"],
             ["3. Across Re11 (0.22 Ω)", "mV ÷ 0.22 = mA in Q11", f"{good['Q11 mA'] * 0.22:.0f} mV ({good['Q11 mA']:.0f} mA)"],
             ["4. Across Re12 (0.22 Ω)", "mV ÷ 0.22 = mA in Q12", f"{good['Q12 mA'] * 0.22:.0f} mV ({good['Q12 mA']:.0f} mA)"],
             ["5. Amplifier output to ground", "output offset", f"{1000 * good['Output DC (V)']:.0f} mV (limit ±50 mV)"]], [3, 2.2, 2.2])
    m.p("There is no bias preset: if step 3 or 4 is far from the figure, find the faulty part (fault tables) rather than "
        "changing values. Real transistors spread more than the simulation; no built unit has been measured. "
        "For the first switch-on use a bench supply with a current limit, or resistors in series with each rail.")


def hazard(key, got, good):
    """Why a single-part fault is dangerous, judged from its simulated readings; None if it is not."""
    if got is None:
        return None
    if key == "ab50_b":
        if abs(got["Output DC (V)"]) > 1:
            return f"{got['Output DC (V)']:.0f} V DC on the speaker output"
        if max(got["Q11 mA"], got["Q12 mA"]) > 200:
            return f"idle current {max(got['Q11 mA'], got['Q12 mA']):.0f} mA: output transistors overheat"
    if key == "riaa" and abs(got["Output DC (V)"]) > 1:
        return f"{got['Output DC (V)']:.0f} V DC at the output"
    if key == "psu15" and max(abs(got["+15 V out (V)"]), abs(got["−15 V out (V)"])) > 16.5:
        return "regulated rail too high for the op-amps"
    if key in ("psu15", "psu35") and got["Ripple (V p-p)"] > 5 * max(good["Ripple (V p-p)"], 0.5):
        return "very high ripple: diode, capacitor or transformer overstressed"
    if key == "protect" and got["Relay on after (s)"] != "never" and "no trip" in (got["+DC trip (s)"], got["−DC trip (s)"]):
        return "relay still closes but no longer trips on DC (hidden failure)"
    return None


def critical_parts(m, key, r):
    rows = [[f["fault"], why] for f in r["faults"] if (why := hazard(key, f["got"], r["healthy"]))]
    if not rows:
        return
    m.h1("Safety-critical parts")
    m.p("The failures below damage something or remove a protection. Replace these parts only with the same value, "
        "type and rating, then repeat the final test. The list comes from simulating single open and short faults "
        "of the parts shown in the fault tables. Wiring faults, drift and combined faults are not covered, so it is "
        "not complete.")
    m.table([["Failure", "Result (SIM)"], *rows], [2, 5])


def final_test(m, r):
    """Pass limits for a finished or repaired unit; the limits are this design's goals."""
    def limit(t):
        parts = ([f"≥ {t['min']:g}"] if t.get("min") is not None else []) + ([f"≤ {t['max']:g}"] if t.get("max") is not None else [])
        return " and ".join(parts) + f" {t['unit']}"
    m.h1("Final test record")
    m.p("Fill in after building or repairing. Limits are design goals checked in simulation only. Use a dummy "
        "load, not a loudspeaker.")
    m.table([["Test", "Pass limit", "Measured", "Pass?"],
             *[[t["label"], limit(t), "", ""] for t in r["targets"] if t["id"] not in ("pm", "gm", "short")]], [4, 2, 1.3, 0.8])


def build_one(key, info):
    r = REPORT[key]
    spec = json.loads((doc.HERE.parent / "specs" / f"{key}.json").read_text(encoding="utf-8"))
    title = info["title"]
    info = {**info, "tables": "The symptom table and the fault table name likely parts."}
    info["spec"] = [[t["label"], f"{0 if abs(t['value']) < 1e-6 else t['value']:.4g} {t['unit']}", "SIM" if t["ok"] else "SIM, misses claim"]
                    for t in r["targets"]]
    good = r["healthy"]
    info["record"] = [(k, f"{cell(k, v)} (SIM)") for k, v in good.items()]
    out = doc.HERE / "pdf"
    out.mkdir(exist_ok=True)
    m = doc.Manual(out / f"{info['model']}_service_manual.pdf", f"{title} — Service Manual", info["model"])
    m.cover(info["name"], info["model"], "Service Manual", [
        ["Circuit", r["name"]],
        ["Evidence", "Simulation only (ngspice, simplified device models). <b>No unit has been built.</b>"],
        ["Release status", "<b>Not ready for production.</b> No bench measurements, no safety approval."]])
    common.front(m, info)
    m.h1("How it works")
    m.p(r["about"])
    m.sheet(spec, "Schematic and parts list")
    common.service(m, info)
    if key == "ab50_b":
        idle_check(m, good)
    if key == "riaa":
        m.h1("Optional change: more gain for record players")
        m.p("With this preamplifier and amplifier a 5 mV cartridge reaches only about 21 W at full volume. Changing Rg "
            "from 200 Ω to 130 Ω (and Cg to 330 µF) adds 3.7 dB, giving the full 50 W, with RIAA error still within "
            "0.35 dB and unchanged noise. Simulated only; drawing and parts list show the unit without it. "
            "See docs/SYSTEM_LEVELS.md.")
    fault_pages(m, r)
    critical_parts(m, key, r)
    final_test(m, r)
    charts(m, r["analyses"])
    common.back(m, info)
    m.save()
    print(info["model"], "ok")


if __name__ == "__main__":
    for key, info in BLOCKS.items():
        build_one(key, info)
