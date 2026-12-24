"""Sections every service manual needs, whatever the circuit: safety, specification, component data,
equipment, fault-finding flow chart, checks after repair, disposal, terms and revision history.
Section list follows IEC/IEEE 82079-1 (information for use) and common audio service manuals."""
from reportlab.graphics.shapes import Drawing, Line, Polygon, Rect, String
from reportlab.lib import colors

import doc

SIGNALS = (("DANGER", "#c62828", "Will cause death or serious injury if ignored."),
           ("WARNING", "#ef6c00", "Can cause death or serious injury if ignored."),
           ("CAUTION", "#f9a825", "Can cause minor injury if ignored."),
           ("NOTICE", "#1565c0", "Can damage the unit or other equipment; no injury risk."))

# Values copied from the named datasheet revision. Anything not read there says so.
PARTS_DATA = {
    "NE5532": ["NE5532 dual op-amp (TI SLOS075J)",
               "1 OUT A · 2 IN− A · 3 IN+ A · 4 V− · 5 IN+ B · 6 IN− B · 7 OUT B · 8 V+",
               "Supply ±22 V absolute, ±5 to ±15 V recommended; 0 to 70 °C"],
    "BD139": ["BD139 NPN driver (ST, Rev 5)",
              "ST drawing: 1 base · 2 collector · 3 emitter (SOT-32). Makers may number differently: "
              "find the leads with the meter's diode test before fitting.",
              "VCEO 80 V; IC 1.5 A; 12.5 W at 25 °C case, 1.25 W in free air; hFE 40–250 at 150 mA"],
    "2SC5200": ["2SC5200 NPN output (Toshiba, 2016)",
                "Lead order not verified here: read the maker's package drawing.",
                "VCEO 230 V; IC 15 A; 150 W at 25 °C case; Tj 150 °C; hFE 55–160 at 1 A"],
    "LA4440": ["LA4440 dual power amplifier (Sanyo)",
               "Quiescent volts, pins 1–14 at 13.2 V supply: 1.4, 0.03, 0, 0, 13.0, 0.03, 1.4, 0, 11.9, "
               "6.8, 13.2, 6.8, 11.9, 0",
               "Supply 18 V operating, 25 V no signal (30 s), 50 V surge 0.2 s; 15 W at 75 °C case; load 2–8 Ω per "
               "channel, 4–8 Ω bridged"],
}
# Parts whose datasheets have not been read for this project: no pinout or limit is claimed.
PARTS_DATA.update({ref: [f"{ref} {role}", "Lead order not verified here: read the maker's package drawing.",
                         "Limits not checked here: read the maker's datasheet."]
                   for ref, role in (("2N5551", "NPN small signal"), ("2N5401", "PNP small signal"),
                                     ("BD140", "PNP driver"), ("2SA1943", "PNP output"), ("1N4148", "signal diode"),
                                     ("1N5408", "3 A rectifier diode"), ("7815", "+15 V regulator"),
                                     ("7915", "−15 V regulator"), ("BC547", "NPN small signal"),
                                     ("BC557", "PNP small signal"), ("1N4007", "rectifier diode"),
                                     ("10 A bridge", "bridge rectifier"), ("1N5404", "3 A rectifier diode"))})

for _ref in ("1N4148", "1N5408", "1N4007", "1N5404"):
    PARTS_DATA[_ref][1] = "Two leads; the banded end is the cathode."


def label(word):
    fill = next(c for w, c, _ in SIGNALS if w == word)
    return f'<font color="{fill}"><b>⚠ {word}</b></font>'


def front(m, info):
    m.h1("Read first: use, readers and safety")
    m.h2("Intended use")
    m.p(info["use"])
    m.h2("Not intended for")
    m.p(info["misuse"])
    m.h2("Who may service this unit")
    m.p("A person who can solder, use a multimeter and oscilloscope, and knows the risks of mains voltage and "
        "charged capacitors. This manual does not teach those skills.")
    m.h2("Signal words used in this manual")
    m.table([["Word", "Meaning"], *[[label(w), t] for w, _, t in SIGNALS]], [1, 5])
    m.h2("Warnings for this unit")
    m.table([["Level", "Hazard and what to do"], *[[label(w), t] for w, t in info["hazards"]]], [1, 5])

    m.h1("Specification")
    m.p("SIM = result of an ngspice simulation. No unit has been built, so no value here is a measurement.")
    m.table([["Item", "Value", "Source"], *info["spec"]], [3, 2.2, 1.6])
    m.h2("Component data")
    m.p("For the semiconductors in this unit. Check the maker's current datasheet before ordering.")
    m.table([["Part", "Connections", "Limits"], *[PARTS_DATA[x] for x in info["parts"]]], [1.5, 2.6, 2.4])


def flowchart(m, steps):
    """steps = [(question, action when the answer is no)]; yes goes down."""
    step, w, h = 58, doc.WIDTH, 58 * len(steps) + 24
    d = Drawing(w, h)
    left, box, right = 10, w * 0.44, w * 0.56

    def text(x, y, s, bold=False):
        lines, line = [], ""
        for word in s.split():
            if len(line) + len(word) > 46 and line:
                lines.append(line)
                line = ""
            line = f"{line} {word}".strip()
        lines.append(line)
        for i, part in enumerate(lines):
            d.add(String(x, y + 5 * (len(lines) - 1) - 10 * i - 3, part, textAnchor="middle",
                         fontName="DVB" if bold else "DV", fontSize=7.3))

    def arrow(x1, y1, x2, y2, label):
        d.add(Line(x1, y1, x2, y2, strokeColor=doc.NAVY))
        tip = [x2, y2, x2 - 3, y2 + 6, x2 + 3, y2 + 6] if x1 == x2 else [x2, y2, x2 - 6, y2 + 3, x2 - 6, y2 - 3]
        d.add(Polygon(tip, fillColor=doc.NAVY))
        d.add(String((x1 + x2) / 2 + 4, (y1 + y2) / 2 + 2, label, fontName="DV", fontSize=7))

    for i, (question, action) in enumerate(steps):
        y = h - step * i - 40
        d.add(Rect(left, y, box, 36, rx=8, ry=8, fillColor=colors.HexColor("#eef2fa"), strokeColor=doc.NAVY))
        text(left + box / 2, y + 18, question, True)
        d.add(Rect(right, y, w - right, 36, fillColor=colors.HexColor("#fdf1e3"), strokeColor=doc.NAVY))
        text((right + w) / 2, y + 18, action)
        arrow(left + box, y + 18, right, y + 18, "no")
        arrow(left + box / 2, y, left + box / 2, y - 22, "yes")
    d.add(String(left + box / 2, 6, "Go to the checks after repair", textAnchor="middle", fontName="DVB",
                 fontSize=7.5))
    m.story.append(d)


def service(m, info):
    m.h1("Before you repair")
    m.table([["Step", "Action"],
             ["1", "Disconnect mains or supply. Wait, then measure every large capacitor. Discharge any above 2 V "
                   "through a resistor (10 Ω to 1 kΩ, rated for the energy), never with a screwdriver."],
             ["2", "Handle op-amps and ICs with an ESD wrist strap on a grounded mat."],
             ["3", "Look first: burnt parts, bulged capacitors, cracked joints, loose wires."],
             ["4", "Power up through a current-limited bench supply (or a variac and series lamp for mains units)."],
             ["5", "Keep the heatsink fitted whenever output devices are powered."]], [0.6, 6])
    m.h2("Test equipment")
    m.table([["Instrument", "Needed for"],
             ["Digital multimeter with diode test", "supply rails, DC voltages, idle current, part checks"],
             ["Oscilloscope, 20 MHz or more", "waveforms, clipping, oscillation"],
             ["Audio signal generator (sine and square)", "signal tracing, frequency response"],
             ["Current-limited bench supply or variac", "safe first power-up"],
             ["Dummy load, 4 Ω and 8 Ω, rated above the output power", "power tests without a loudspeaker"],
             ["Insulation / earth-leakage tester", "safety check of a mains-powered build"]], [3, 4])
    m.h1("Fault-finding flow chart")
    m.p("Work from the top. " + info.get("tables", "The troubleshooting tables in the OLD and NEW parts name likely parts."))
    flowchart(m, info["flow"])


def back(m, info):
    m.h1("Checks after every repair")
    m.p("Fill in the record. A unit that fails any line goes back to fault-finding.")
    m.table([["Check", "Expected", "Measured", "Pass?"], *[[a, b, "", ""] for a, b in info["record"]],
             ["Earth continuity, mains build: earth pin to metal case", "≤ 0.1 Ω", "", ""],
             ["Leakage current, mains build: accessible metal to earth", "≤ 0.5 mA", "", ""],
             ["All covers, insulators and fuses back with the specified types", "yes", "", ""]], [3.6, 2, 1, 0.6])
    m.table([["Unit serial", "Fault found", "Parts changed", "Name and date"], *[["&nbsp;<br/>&nbsp;<br/>&nbsp;", "", "", ""]] * 3],
            [1.2, 2.4, 2, 1.4])
    m.h1("Disposal, terms and revision history")
    m.h2("Disposal")
    m.p("Electronic waste: take boards, cables and capacitors to an e-waste collection point. Do not burn or put in "
        "household rubbish. Keep leaded solder waste separate.")
    m.h2("Terms")
    m.table([["Term", "Meaning"], ["SIM", "from circuit simulation, not measured"],
             ["Idle current", "current in the output transistors with no signal"],
             ["DC offset", "DC voltage at an output that should be 0 V"],
             ["THD", "total harmonic distortion: unwanted multiples of the test tone"],
             ["TP", "test point"], ["dB", "level ratio; +6 dB is twice the voltage"]], [1.5, 5])
    m.h2("Revision history of the circuit")
    m.table([["Revision", "Change"], *info["revisions"]], [1, 6])
