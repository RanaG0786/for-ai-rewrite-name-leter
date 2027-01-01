# CircuitLens Studio

CircuitLens is a local, netlist-first workspace for turning a circuit description into a checked SVG schematic, a bill of materials, SPICE/netlist exports, and a service record. It is designed for people and AI agents who need an explicit record rather than a plausible-looking but unverified drawing.

## Run

```sh
npm install
npm start
```

Open the local preview at `http://localhost:3000` (the server binds to `0.0.0.0` for the workspace preview). No API key or external circuit service is used. The browser workspace is saved in `localStorage`; simulation runs on the app server.

```sh
npm test                 # unit, export, manual, and real-engine tests
npm run trace            # enforce the due-ID bracketed tests
./t2m validate divider --json
./t2m check rc --json
./t2m draw divider --out /tmp/circuitlens-sheet.svg
./t2m sim rc --analysis ac --json
./t2m manual divider --simulate op --out /tmp/circuitlens-manual.md
./t2m inspect divider --json
node cli.js build divider --out /tmp/circuitlens-divider
```

The **Complex RC** example button loads a six-part, two-stage JSON circuit with four named nets. Its topology uses the existing **labeled-pin** drawing fallback, so the parts and net connections are visible without inventing automatic wire routes. The same demo is available as `complex-rc` in the CLI.

The `t2m` adapter also supports `validate`, `check`, `draw`, `sim`, `manual`, and `inspect`; the original `node cli.js` commands remain available. The CLI `build` command writes `circuit.json`, `sheet.svg`, `bom.csv`, `netlist.json`, `manual.md`, `manual.html`, and `report.json`. A requested successful simulation also writes `results.json`.

## Input

The **Describe** tab accepts the three built-in plain-text patterns, JSON, or DSL. Ambiguous descriptions return questions/errors instead of guessing parts or connections.

```text
A 9V battery powers a red LED through a 330 ohm resistor in series.
An RC low pass filter with a 1k resistor and a 100nF capacitor, driven by a 1V AC source.
A 12V voltage divider with a 10k resistor and a 20k resistor.
```

The **JSON / DSL** tab accepts canonical `circuitlens/1` JSON or line-based DSL. Switching tabs never erases the draft. Press Ctrl/Cmd+Enter to build.

```dsl
title: LED driver
ground: GND
V1 battery "9V" p=VCC n=GND
R1 resistor "330 ohm" a=VCC b=LED_A
D1 led "red" a=LED_A k=GND
```

Quantities need an explicit unit, for example `330 Ω`, `1 kΩ`, `100 nF`, or `{ "number": 9, "unit": "V" }`. Bare numbers are not silently assigned units. Resistors also accept embedded notation such as `4k7` (4.7 kΩ), `0R22` (0.22 Ω), `4M7` (4.7 MΩ), and `4m7` (4.7 mΩ); case is significant for mega- and milli-ohms, and ambiguous bare `M` is rejected. SPICE export writes mega-ohms with the unambiguous `MEG` suffix, such as `4.7MEG`. Each part needs a unique reference, the documented pins, and a `provenance` string. Unknown schema/part/net fields are validation errors; put additional net notes or metadata in circuit `properties` or the relevant part record. Passive resistance, capacitance, and inductance must be positive and finite.

To leave a pin intentionally unconnected, omit its pin assignment and list its endpoint in the top-level array, for example `"no_connect": ["R2.b"]`. A listed endpoint must name an existing documented pin; it cannot also be assigned to a net. Other missing pins remain errors.

Supported part types and pin names are defined in `src/model.js`. The automatic wire router currently recognizes the built-in series, RC, and divider topologies. Other valid circuits use the **labeled-pin** fallback: equal net names identify connections, but no physical wire route is inferred. The manual says this explicitly.

## Outputs and evidence

- **Schematic:** SVG with reference designators, values, pins, nets, grounds, and a circuit hash. PNG export is also available in the browser.
- **Checks:** schema, references, pin assignments, net connectivity, ground, layout geometry, and supported formula checks. A structural pass is not a safety certification.
- **Parts & nets:** component register and derived pin-to-net table. Click a part to inspect its supplied fields.
- **Simulation:** local `eecircuit-engine` 2.2.0 adapter for operating-point, AC, and transient analyses where the exported deck is supported. A result is labeled `SIMULATED` only after actual engine output is returned and its circuit hash matches.
- **Service manual:** HTML, Markdown, print/PDF, and the complete canonical JSON. It includes component/pin/net records, values, ratings, provenance, supplied notes/properties, calculations, test points, sources, safety notes, validation evidence, and raw simulation output when available.
- **Exports:** circuit JSON, SVG, PNG, BOM CSV, netlist JSON, SPICE deck, manual HTML/Markdown, and validation report.

`CALCULATED` means a formula result. `SIMULATED` means actual local engine output. `MEASURED` is reserved for user-entered bench evidence. `UNKNOWN` means the information was not supplied or could not be checked. The app does not invent datasheets, measurements, physical pinouts, board layouts, or circuit-specific repair procedures. Generic safety checks are not a substitute for qualified review.

The supplied LED example deliberately demonstrates a review warning: its stated example forward voltage calculates a current above the supplied maximum LED current rating. Resolve that warning and confirm the actual datasheet before building.

## Simulation limits

The SPICE exporter supports passive R/C/L parts and voltage sources for the currently implemented engine path. Diodes/LEDs/Zeners require a user-supplied model and `.model` or `.subckt` card; no generic model is substituted. Unsupported parts, missing waveforms, invalid settings, and engine failures return `NOT RUN` with the error or deck for inspection. Engine output is evidence from that engine, not an independent accuracy certification or a bench measurement.

## Safety

The built-in examples are low-voltage learning examples. Mains and high voltage require qualified review. Disconnect power before wiring changes or continuity checks, and never build from an unchecked AI drawing.

## Project layout

- `src/model.js`, `src/validate.js`: canonical schema, normalization, hashing, and fail-closed checks.
- `src/parser.js`, `src/units.js`: text/JSON/DSL input and unit handling.
- `src/layout.js`, `src/symbols.js`, `src/render.js`: deterministic layouts and SVG.
- `src/calculations.js`, `src/simulation.js`: formula evidence and local engine adapter.
- `src/export.js`, `src/manual.js`: exports and service records from the same circuit model.
- `app.js`, `views.js`, `chart.js`, `styles.css`: browser workspace.
- `server.js`, `cli.js`, `t2m`: HTTP API and command-line workflows.
- `tests/`: repeatable Node tests; browser smoke tests are separate from the test suite.
- `AGENTS.md`, `STATUS.md`, `DECISIONS.md`, `RESEARCH.md`, `NOTICE.md`: project memory and M0 evidence.

## M0 verification and publication

`npm run build` copies only browser assets to the ignored `build/site/` directory and writes CLI smoke output to `build/cli-smoke/`. `npm run trial:m0` checks a two-node `elkjs@0.12.2` layout and real RC operating-point/AC runs through `eecircuit-engine@2.2.0`.

The owner has chosen **Arena preview only** for M0; GitHub Pages is not used. The verified live preview is the Arena **CircuitLens Website** on port 3000, started with `npm start`. That server also provides the UI simulation API. The ngspice trial itself runs in Node and CI. No `elkjs` or engine package is bundled into the static site.

See `RESEARCH.md` for candidate licences and `NOTICE.md` for dependency distribution limits.

## Scope note

This is a focused CircuitLens implementation, not a universal circuit compiler or a production safety system. The automatic drawing router, plain-text grammar, supported simulation models, and formula set are intentionally explicit. Expand them only with reviewed tests and source-backed definitions.
