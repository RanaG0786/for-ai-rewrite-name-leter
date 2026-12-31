# Master prompt — "text → circuit → service manual" app

A single spec-and-prompt you can hand to any coding AI (strong or weak). Two parts:

* **Part 1** — the copy-paste prompt (short). Use this to start a build.
* **Part 2** — the engineering spec behind it: data model, gates with exact
  thresholds, the simulation contract, the inspect/zoom API, and **the 30 mistakes
  AIs reliably make** with the guardrail and the test that catches each one.

Part 2 is written so a *weak* AI can still succeed: every requirement is a number, a
file, a command, or a test — never "make it clean" or "looks good".

---

## Part 0 — one-paragraph version

> Build a headless pipeline that turns a plain-English circuit description into
> four artifacts that are provably the same circuit: a **netlist JSON** (single source
> of truth), a **schematic sheet** (SVG + PNG, service-manual style), a **SPICE
> netlist with simulation results**, and a **service manual**. Nothing downstream may
> be edited by hand. Every build must print machine-checkable evidence for ~14 gates
> (zero label collisions, junction parity, geometry==netlist, polarity, BOM parity,
> sim==netlist, frame fill…), every gate must have a mutation test proving it can
> fail, every error must name the coordinates and the fix, and there must be an
> `inspect` command that returns a high-resolution crop plus JSON of everything
> inside a region — so an AI with no eyes can still find and fix every defect.

---

## Part 1 — the prompt (copy this)

```text
ROLE
You are a senior EDA/drafting engineer + build engineer. You will build "FOUNDRY", a
headless text-to-circuit application. You write code and tests only; you never hand-edit
generated artifacts.

THE PRODUCT (four artifacts, one source of truth)
1. netlist.json   — authoritative: devices, values, pins, nets, sheet/rev/title block.
2. sheet.svg/.png — service-manual drawing generated FROM netlist.json + layout rules.
3. circuit.spice  — exported from the same JSON, plus results.json from ngspice.
4. manual.md/.pdf — theory, specs, BOM, test points, alignment, fault table, safety.
Rule: SVG/PNG/SPICE/manual are BUILD OUTPUTS. Editing them is a bug. The only inputs are
netlist.json + layout hints (label offsets, sheet size).

USERS, IN ORDER OF IMPORTANCE
(a) An AI agent with NO vision and NO memory between calls. It must be able to: describe a
    circuit in text -> build -> read evidence -> find defects -> fix -> re-verify, using only
    CLI commands and JSON.
(b) A beginner who needs the manual to be followable without electronics knowledge.
(c) An expert who needs values, tolerances, derating and citations.

HARD INVARIANTS (each has a test)
I1  Determinism: same input -> byte-identical outputs; build twice, diff.
I2  Single source: no artifact is edited by hand; CI fails if generated files contain
    content not derivable from netlist.json.
I3  Evidence: every command prints a JSON envelope {ok, artifacts, evidence, warnings,
    next_actions}. Exit 0 only when all gates pass.
I4  Gates can fail: every gate ships a mutation test that injects the defect it targets
    and asserts the gate fires. A gate that never fails is deleted.
I5  Fonts: bundle the fonts; render a canary glyph and assert non-blank pixels (no silent
    font substitution, no invisible text).
I6  Nets are geometry-derived, not declared: recompute connectivity from wire coordinates
    + pin transforms and require partition equality with the declared netlist.
I7  Simulation uses the SAME exported netlist that drew the sheet (hash it, print it).
I8  Units validated: every value parses to {number, unit, tolerance}; Ω/kΩ/MΩ, pF/nF/µF,
    V/mV, A/mA, W, %, ±x% — reject "0.1uf" vs "0.1µF" mismatches in one BOM.
I9  Every error carries: artifact, coordinates or object id, expected vs actual, and one
    concrete fix suggestion.
I10 No network at build time; no interactive prompts; no "TODO" left in a shipped path.

REQUIRED CLI (headless, idempotent, --json everywhere, no prompts)
foundry new      "..."            -> netlist.json (parse text; ask nothing, choose sane
                                     defaults and list them as `assumptions`)
foundry build                     -> sheet.svg/.png, circuit.spice, bom.json, manual.md
foundry gates [--gate NAME|all]   -> evidence table, non-zero exit on any failure
foundry inspect --rect X1,Y1,X2,Y2 [--scale 3]   -> crop PNG + JSON of every object inside
                                     + relations (nearest label, min gaps, crossings)
foundry inspect --device R3 | --net BIAS          -> same, scoped
foundry sim --analysis op|dc|ac|tran|thd|noise    -> results.json (+ plots as PNG)
foundry faults --all-open --all-short             -> fault table with predicted vs simulated
foundry manual check                              -> completeness lint of the manual
foundry diff --against prev.sheet.svg             -> what changed, in objects not pixels

DRAFTING STANDARDS (measured by the gates, not by taste)
- Grid 10 units; orthogonal wires only; wire width 3.2; 8 px minimum clearance.
- One stage = one band: bracket + caption, ALL captions on ONE baseline (y = const).
- Captions are centred using the renderer's real text metric, and no caption may be wider
  than its band (compute width = measure(str, font), not len(str)*k).
- Junction dot iff degree >= 3 at that point (T, 4-way, or pin landing mid-wire).
  A crossing WITHOUT a dot means "not connected" and both wires must be classified.
- Power rails: bar glyph at top; ground: 3-bar glyph at bottom. Never reuse the ground
  glyph for a rail (two sheets were rejected for this).
- Polarity must be drawn correctly: NPN emitter arrow points AWAY from the base, PNP
  points INTO it. Mirroring a symbol must not flip its arrow. Test both.
- Pin names and refdes live OUTSIDE symbol art; transformer taps are labelled outside the
  windings; IC boxes list pin names inside with >= 6 units of air per line.
- Labels: pick a slot (N/S/E/W of the part), never over art, never over a wire, never
  stacked into one block with another label, never within 12 px of the title.
- Canvas: viewport = content bbox + 40 pad, and WARN if content fills < 60% of the frame
  area or aspect is outside 1.2–2.0 — that warning is what catches "everything crammed
  into the left half with 40% white space".
- Title block bottom-right: project, sheet x of y, rev, date, drawn-by, scale, and every
  gate that passed. Notes above the parts list. Parts list: QTY | REFDES | VALUE | DEVICE
  in up to 3 columns, sorted by device then value.

SIMULATION CONTRACT
- ngspice headless; models in models/ with every required parameter present and cited.
- Analyses: op, dc sweep, ac (10 Hz..100 kHz, 100 pts/dec), tran (>= 20 ms), thd, noise.
- Assertions live in netlist.json: e.g. {"gain_at":"1k","db":5.8,"tol":"5%"} and the gate
  compares measured vs asserted; failures print measured, expected, and the sweep point.
- Results carry the netlist hash and a run id; a stale run must be impossible (bug class:
  "simulation returned the previous circuit's numbers").
- Faults: open and short every two-terminal part; report predicted mechanism + current
  (e.g. "R4 open -> bias divider floats -> ~6 A per side") and whether a fuse is required.

THE MISTAKE-FINDER (this is the core feature, not a lint)
- 14 gates minimum: collisions(text-text / text-wire / text-symbol / margin),
  label-art-text, label-stack, title-clearance, ortho, junction-parity,
  crossing-classification, tether<=60px, netlist-partition, geometry-round-trip,
  frame-fill, bom-parity, sim-netlist-parity, unit-consistency.
- Each gate returns: name, severity, count, and per-hit {object ids, coordinates,
  measured value, limit, suggested fix}.
- `gates --fix-plan` prints an ordered list of fixes (move label / move device / reroute /
  change value / add fuse) with the objects to touch — the plan must be executable by a
  dumb agent one step at a time.
- Mutation suite: tests/mutations/*.json — 14 injected defects, each MUST be caught by its
  gate. Report "catch rate"; anything < 100% fails the build.

MANUAL GENERATOR
Sections in this order: safety -> what it does -> block diagram -> theory of each stage ->
spec table (measured values from sim, each row citing the analysis that produced it) ->
parts list with substitutions and derating -> assembly notes -> test points expected
voltages -> alignment procedure (numbered, each step with expected reading) -> fault table
(symptom -> cause -> test -> fix) -> appendix (design equations used).
Hard rules: no number appears in the manual that is not in results.json or a cited
datasheet; no step says "adjust until it sounds right"; every step names a test point and
an expected value with tolerance.

DELIVERABLES
- repo that builds from scratch in <= 3 minutes with no network: `make` or `./run.sh`.
- three golden sheets (a small amplifier, a preamp with tone control, a power supply),
  each with evidence printed and committed.
- the mutation report, the sim assertion report, and a 1-page README telling an AI agent
  exactly which 6 commands to run and how to read the JSON.
```

---

## Part 2 — the engineering spec

### 2.1 Data model (the only input)

```jsonc
{
  "schema": "foundry.netlist/1",
  "project": { "name": "AMP-1", "rev": "B", "sheet": "3 of 5", "date": "2026-12-24",
               "drawn": "foundry 1.0", "scale": "1:1 A3" },
  "devices": [
    { "id": "R3", "type": "res", "value": "1kΩ", "tol": "5%",
      "x": 720, "y": 280, "rot": 0, "mirror": [false,false],
      "label": "R3 1kΩ", "labelOff": { "x": -146, "y": -6 },
      "pins": { "1": "+12V", "2": "BIAS" } }
  ],
  "wires":   [ { "id": "w12", "points": [[720,320],[720,400]], "net": "BIAS" } ],
  "texts":   [ { "id": "t3", "x": 60, "y": 848, "text": "2 · PREAMP", "size": 22 } ],
  "bands":   [ { "x1": 340, "x2": 700, "caption": "2 · PREAMP" } ],
  "assertions": [ { "analysis": "ac", "measure": "gain_at", "f": "1k", "db": 5.8, "tol": "5%" } ]
}
```

Rules: `pins` names the net per pin (this is what I6 re-derives from geometry);
`labelOff` is the only label hint allowed; anything else the layout engine decides.

### 2.2 The 14 gates, with numbers

| # | gate | method | pass | catches |
|---|---|---|---|---|
| G1 | text–text | bbox overlap, rendered space | 0 pairs | two labels printed on each other |
| G2 | text–wire | text bbox vs every wire segment | 0 | label sitting on a conductor |
| G3 | text–symbol | text bbox vs symbol bbox minus its own text | 0 | "C2 47µF" over its own cap |
| G4 | margin | any object within 8 px of viewBox edge | 0 | clipped art |
| G5 | label-art-text | inside ONE symbol instance, its own texts must not overlap | 0 | `VCC` printed on `OUT2` |
| G6 | label-stack | labels ≥90 % x-aligned must keep ≥6 px vertical air | 0 | `R3 1kΩ` + `R1 10Ω` reading as one label |
| G7 | title-clearance | any label <12 px from the title | 0 | part label merging into the banner |
| G8 | ortho | every segment axis-aligned | 0 diagonals | AI-drawn diagonals |
| G9 | junction-parity | dots vs degree≥3 points | exact match | missing/extra dots |
| G10 | crossing-class | every proper X classified (dot / isolated) | 0 unclassified | "is that a join?" wires |
| G11 | tether | label box → owning part pin-field ≤60 px | 0 | label thrown across the sheet |
| G12 | netlist-partition | pin partition == declared nets | exact | mis-wired pin |
| G13 | geometry-round-trip | clusters from coordinates == netlist clusters | exact | symbol/pin transform drift |
| G14 | frame-fill | content area / frame area | ≥0.60 and aspect 1.2–2.0 | the "left half only" sheet |
| G15 | bom-parity | BOM rows vs devices+values | exact | missing/extra/duplicated rows |
| G16 | unit-consistency | one spelling per unit magnitude | 0 | `1uf` vs `1µF` vs `100nf` in one BOM |
| G17 | polarity | arrow direction vs declared transistor type | 0 | NPN drawn as PNP |
| G18 | sim-netlist-parity | results.netlist_hash == current hash | equal | stale simulation |
| G19 | font-canary | rendered canary glyph non-blank | pass | silent font substitution |

Minimum viable "world best" bar: all 19 exist, each with a mutation test, 100 % catch rate.

### 2.3 The zoom/inspect contract (how a blind AI sees)

A model with no vision cannot "look at the PNG". So looking must be a query:

```jsonc
// foundry inspect --rect 1540,470,1920,700 --scale 3 --json
{ "ok": true,
  "crop": "build/inspect/rect_1540_470_1920_700@3x.png",
  "objects": [
    { "id":"SPK", "type":"spk", "bbox":[1720,532,1800,588], "rot":270 },
    { "id":"GND_SPK", "type":"gnd", "bbox":[1840,600,1880,632] }
  ],
  "relations": [
    { "a":"SPK.label", "b":"GND_SPK", "min_gap_px": 18.4, "limit": 8, "ok": true },
    { "a":"wire:SPK.in2", "b":"SPK.body", "touch":"pin", "ok": true }
  ],
  "wires_through": [], "unlabelled_devices": [], "notes": [] }
```

`--device`, `--net`, `--gate` are the same envelope scoped. With this, a weak agent can
iterate: run gates → read hits → `inspect` the hit → apply a named fix → rebuild.

### 2.4 Simulation, faults and the "6 A" class of bug

* Export SPICE from the same JSON, print `sha256` of both, compare (G18).
* Assertions in the JSON, not in prose; `tol` mandatory.
* Fault sweep: for every 2-terminal part, open and short; classify each as
  (a) benign, (b) degraded, (c) destructive → destructive MUST come with a **fuse
  recommendation**, a series resistance, and a current estimate in the fault table
  (a real finding in this project: an open bias resistor drew ≈6 A per side).
* Guard the stale-result class explicitly: results carry `run_id` + `netlist_hash`, and
  the reader rejects mismatches.

### 2.5 The 30 mistakes AIs reliably make (and the guardrail for each)

Grouped by where they bite. Every row must exist as a mutation test.

**Layout & composition**

| # | mistake | symptom | guardrail |
|---|---|---|---|
| 1 | leaves 40–50 % of the frame empty, art crammed in one corner | "why is everything small?" | G14 frame-fill ≥0.60 + aspect window |
| 2 | packs devices until bodies touch | `R3` zigzag touching `R1` | device halo (8 px) in the placer; auto-spread on violation |
| 3 | never scales symbols, just nudges coordinates | 40 px transistors on a 2200 px sheet | one global `SYM_SCALE`; all pin offsets derive from it |
| 4 | stage captions on three different baselines | sheet looks hand-glued | captions drawn from one `bands[]` list with a fixed `caption_y` |
| 5 | no stage structure at all | reader can't parse the flow | bands are mandatory in the data model |

**Wiring & junctions**

| # | mistake | symptom | guardrail |
|---|---|---|---|
| 6 | diagonal wires | nothing routes on the grid | G8 |
| 7 | missing junction dots at T's | ambiguous connectivity | G9 parity |
| 8 | dots on plain crossings | false connection | G9 |
| 9 | wires run through symbol bodies or label text | unreadable | G2/G3 |
| 10 | transformer taps labelled *inside* the windings | `L_p` over the coil | pin text must sit outside the art bbox (part of G5) |

**Symbols & polarity**

| # | mistake | symptom | guardrail |
|---|---|---|---|
| 11 | mirrored NPN arrow flips to PNP | half the sheet is "PNP" with NPN part numbers | G17 + mirror-aware art |
| 12 | same glyph for `+12V` and `GND` | only the text distinguishes them | glyph registry: rail glyph ≠ ground glyph |
| 13 | op-amp `±` order flips between units of one package | `U1a` +/top, `U2a` −/top | one orientation rule per symbol family, tested |
| 14 | pot drawn as a 2-terminal resistor | wiper wiring invented | 3-pin pot symbol, wiper = pin 2 |
| 15 | speaker cone drawn over its coil circle | chord across the coil | art self-check: no polygon edge crosses a circle of the same symbol |
| 16 | IC box with pin names overlapping each other | `VCC` on `OUT2` | G5 |

**Text & typography**

| # | mistake | symptom | guardrail |
|---|---|---|---|
| 17 | measures text as `len(s)*k*size` and sizes the canvas from it | long strings inflate the sheet; everything shrinks | real font metrics for bounds; 1.2×chars only as a last-resort over-estimate, and never for canvas sizing |
| 18 | one inconsistent unit casing (`1uf`, `100nf`, `1µF`) | BOM looks amateur | G16 |
| 19 | two labels stacked into one block | `R3 1kΩ` over `R1 10Ω` | G6 |
| 20 | part label parked under the title | reads as part of the banner | G7 |
| 21 | italic serif where the rest is upright sans | inconsistent voice | one typeface per role, declared in the style file |
| 22 | label 200 px from its part | "which resistor is that?" | G11 tether |

**Data & process**

| # | mistake | symptom | guardrail |
|---|---|---|---|
| 23 | edits generated SVG/JSON to "fix" a defect | fix vanishes on rebuild | I2 + CI check |
| 24 | trusts a 0/0/0/0 collision report | three visible defects remain | every gate has a mutation test; visual confirm on the render |
| 25 | gate thresholds tuned until they pass | gate is decoration | thresholds are constants in one file, reviewed, with the defect that motivated each |
| 26 | declares nets in data, never checks geometry | drawn net ≠ declared net | G13 round-trip |
| 27 | simulates one netlist, draws another | numbers don't match the picture | G18 hash parity |
| 28 | returns last run's simulation results after a failed build | wrong numbers, confidently | run_id/hash rejection, plus a "previous circuit" regression test |
| 29 | invents datasheet numbers or "typical" values without citation | manual is fiction | manual lint: every number traceable to results.json or a cited source |
| 30 | depends on a font/package that doesn't exist in the sandbox | invisible labels, `run.sh` dead on a fresh clone | I5 canary + deps pinned to what actually resolves (check PyPI before pinning) |

### 2.6 Acceptance: what "world best" means, measurably

A fresh clone must pass all of this, printed as one table:

1. `./run.sh` → three golden sheets, **19/19 gates green on each**, ≤ 3 min, no network.
2. Mutation suite: **14/14 injected defects caught**, printed with the catching gate.
3. Simulation: every assertion in the JSON measured; **100 % within tolerance**; stale-hash
   test rejects an old result set.
4. Fault sweep: every open/short classified; destructive ones carry a fuse recommendation.
5. Manual lint: 0 unsourced numbers, 0 non-numeric alignment steps, every test point has an
   expected value ± tolerance.
6. Blind-agent trial: an AI with no vision gets a task ("add a 6 A fuse to the +12 V rail
   and prove nothing else changed"), and completes it using only `new/build/gates/inspect`
   — 3 of 3 tasks, no human hints.
7. Human trial: 3 reviewers who did not build it — each must locate every part of a given
   signal path in ≤ 10 s, and rate legibility 8/10+ without knowing the tool.

### 2.7 Build order (do it in this order or you will ship a pretty lie)

1. `netlist.json` schema + parser + **unit validator**.
2. Symbol library from one source with pin transforms + polarity tests.
3. Layout (grid, halos, bands, canvas warnings) and router (ortho, dots, clearances).
4. **Gates 1–11 before the first pretty render.** Write the mutation tests with the gates.
5. Renderer + bundled fonts + canary.
6. Netlist export + geometry round-trip (G12/G13).
7. SPICE export, assertions, fault sweep, hash parity (G18).
8. Manual generator with the traceability lint.
9. `inspect` API — this is what makes the app usable by a dumb agent; ship it before polish.
10. Only now: fonts, title block, BOM typography, component-comparison sheet — the things a
    human notices first and an AI notices last.
