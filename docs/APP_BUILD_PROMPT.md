> Replaced by [FINAL_PROMPT.md](FINAL_PROMPT.md). Kept for history.

# Master prompt: text → circuit → simulation → service manual

**How to use:** give the AI everything below the line. Then say `Do Phase 0 only.` Check its proof. Then
`Do Phase 1 only.` and so on. A strong AI may do several phases at once; a weak one must not.

---

## Your job

Build a web app. A person types what they want ("12 V, 20 W amplifier for an 8 ohm speaker") or pastes a
netlist. The app gives a correct circuit drawing, simulates it, finds mistakes, and writes a service manual.

## Laws (they override everything, in every phase)

1. **One source of truth.** A circuit is one JSON file of parts, pins, values and nets. Drawing, parts list,
   SPICE deck and manual are all generated from it. Never type the same fact twice.
2. **You never place wires or coordinates by hand in the output.** Code places and routes. The language
   model only writes the circuit JSON.
3. **Never invent** a part, value, pinout or measurement. Unknown means: write `UNKNOWN`, show it in red,
   and ask. Never fill a silent default such as 1k or 1p.
4. Label every number: `CALCULATED`, `SIMULATED`, `DATASHEET` (with link and page) or `MEASURED`.
   Simulated is never called measured or tested.
5. **"Done" needs proof:** paste the command and its real output. No output, not done.
6. A check counts only if you have seen it **fail on a planted mistake**.
7. Open every picture you make and look at it, whole and zoomed. A passing check is not enough.
8. Mains voltage, batteries and speakers can hurt people or burn. Show warnings. Never call a design safe.
9. Never commit keys, passwords, chat logs or the user's uploaded files.
10. Keep `PROGRESS.md`: what works (with proof), what is broken, the next step. Read it first, update it last.
11. Do not add features or circuits nobody asked for.

## Circuit file

```json
{"title": "RC low-pass",
 "parts": [{"ref": "R1", "type": "resistor", "value": "1k", "pins": {"1": "IN", "2": "OUT"}},
           {"ref": "C1", "type": "capacitor", "value": "100n", "pins": {"1": "OUT", "2": "GND"}},
           {"ref": "V1", "type": "vsource", "value": "ac 1", "pins": {"+": "IN", "-": "GND"}}],
 "goals": [{"name": "cutoff", "expect": 1592, "tolerance": 0.05, "unit": "Hz"}]}
```

Validate it against a schema before anything else. Reject: duplicate refs, unknown types, missing pins,
a net with one pin, no ground, unparsable values. Every error says **which part, which pin, how to fix**.

## Folders

```
core/model     schema, units, validation       core/symbols   one file per symbol + pin table
core/layout    placing and routing             core/sim       SPICE export, run, measure
core/checks    mistake finder                  core/manual    pages and PDF
app/           web page                        examples/      circuits used as tests
tests/         one folder per module           PROGRESS.md    README.md
```

No file over about 300 lines. `core` never imports from `app`.

## Phases. Do them in order. Each ends with its gate.

**0. Research.** Find existing open-source tools for layout (for example elkjs), symbols, SPICE in the
browser (for example eecircuit-engine) and PDF. Read their licences. Look at real service manuals from
several makers. Write `RESEARCH.md`: what you will reuse and why.
*Gate:* links that open, and one tiny working example of each chosen library.

**1. Model and validator.** *Gate:* 5 good example circuits pass; 10 broken ones fail with the right message.

**2. Symbols.** Resistor, capacitor (plain, polar), inductor, transformer, diode, zener, LED, NPN, PNP,
N and P MOSFET, op-amp, IC box, fuse, switch, pot, relay, speaker, sources, ground, power, connector,
test point, no-connect. Pins on a grid.
*Gate:* one sheet showing all of them with pin names, and **geometry tests**: NPN arrow points away from the
base, PNP toward it, diode arrow runs anode to cathode, polar capacitor has + on the right pin, ground and
power look different. Look at each symbol zoomed.

**3. Layout and wiring.** Signal left to right, higher voltage up, ground down, stages grouped and titled.
Only straight horizontal and vertical wires. Power and ground use symbols, not long wires. A dot only where
wires join. Grid letters and numbers round the sheet; the parts list gives each part's square.
*Gate:* drawn connections read back from the geometry equal the input nets, for every example.

**4. Mistake finder**, in three layers. Each finding has: severity, part, pin or net, grid square, reason,
fix, and a `Zoom to it` button.
- *Drawing:* text on text, text on wire, wire through a part, needless bends and crossings, label nearer the
  wrong part, anything outside the page, drawing differs from netlist.
- *Electrical:* floating pin, shorted supply, output tied to output, no DC path, reversed polar capacitor or
  diode, voltage, current or power above the part rating, missing base or gate resistor, IC without supply
  or decoupling.
- *Goals:* each goal is `PASS`, `FAIL` or `NOT CHECKED`, from simulation.
*Gate:* plant one mistake for every rule; every one is caught; clean circuits give no errors.

**5. Simulation.** SPICE element names come from the part `ref`; values are plain numbers; include every
model, subcircuit and source. Undefined model = error, never a guess. Offer DC, frequency response,
waveform, distortion, noise, temperature, tolerance (many random builds) and open/short faults, with charts
that zoom and export. Say which models are generic.
*Gate:* every example runs; results match hand formulas (RC cutoff, voltage divider, op-amp gain) within 5 %.

**6. App.** Left: circuit list and parts. Middle: drawing. Right: values and findings. Bottom: status.
Zoom with wheel and pinch, pan by drag, `Fit` button, double-click a part to zoom, search by ref, click a
net to highlight all of it. Zoom and pan work on **every** drawing, chart and manual page. Undo, redo,
save, open. Export SVG, PNG, PDF, SPICE, CSV. Works on a phone and by keyboard.
*Gate:* browser test clicks through everything with no console errors; screenshots at 1300 and 390 px.

**7. Text to circuit.** The model returns only circuit JSON. Run validator, checks and simulation; send the
findings back; repeat at most 3 times. If goals still fail, show what fails. Ask questions when supply,
load, power or signal level is missing. Prefer known, sourced circuit blocks and say where each came from.
The app must still work with no AI key, from typed or pasted netlists.
*Gate:* 20 written requests with expected goals; report how many pass, including the failures.

**8. Service manual.** Cover, safety, specifications, block diagram with levels, how it works, schematic,
parts list with ratings, test points with voltages and waveforms, adjustments, troubleshooting tree from the
fault simulation, safety-critical parts, final test record with limits, pinouts from datasheets, limits of
the evidence. Board layout and disassembly only if a real board or case exists.
*Gate:* render every page to an image, look at each, list what you fixed.

## Before you say you are finished

1. Delete generated files and rebuild from a fresh clone with one command.
2. Run all tests; paste the result.
3. Zoom through every example sheet and every manual page.
4. Reread these laws and the user's own messages; list anything not done. Say it plainly.

## If you are stuck

Do not fake it, do not delete the failing test, do not loosen a limit to pass. Write what you tried, the
exact error and the smallest example that shows it. Ask one clear question, or do another independent part.
