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

The **JSON / DSL** tab accepts canonical `circuitlens/1` JSON or line-based DSL. A supplied JSON `schema` must be `circuitlens/1`; unsupported versions and non-string values return a located `SCHEMA-001` error. An omitted schema retains the existing `circuitlens/1` default for backward compatibility. Switching tabs never erases the draft. Press Ctrl/Cmd+Enter to build.

```dsl
title: LED driver
ground: GND
V1 battery "9V" p=VCC n=GND
R1 resistor "330 ohm" a=VCC b=LED_A
D1 led "red" a=LED_A k=GND
```

Quantities need an explicit unit, for example `330 Ω`, `1 kΩ`, `100 nF`, or `{ "number": 9, "unit": "V" }`. Bare numbers are not silently assigned units. Resistors also accept embedded notation such as `4k7` (4.7 kΩ), `0R22` (0.22 Ω), `4M7` (4.7 MΩ), and `4m7` (4.7 mΩ); case is significant for mega- and milli-ohms, and ambiguous bare `M` is rejected. SPICE export writes mega-ohms with the unambiguous `MEG` suffix, such as `4.7MEG`. Each part needs a unique reference, the documented pins, and a `provenance` string. Unknown schema/part/net fields are validation errors; put additional net notes or metadata in circuit `properties` or the relevant part record. Passive resistance, capacitance, and inductance must be positive and finite.

To leave a pin intentionally unconnected, omit its pin assignment and list its endpoint in the top-level array, for example `"no_connect": ["R2.b"]`. A listed endpoint must name an existing documented pin; it cannot also be assigned to a net. Other missing pins remain errors.

Supported part types and pin names are defined in `src/model.js`. The automatic wire router currently recognizes the built-in series, RC, and divider topologies. Other valid circuits use the **labeled-pin** fallback: equal net names identify connections, but no physical wire route is inferred. The manual says this explicitly. Adding a symbol does not add automatic routing. Layout validation requires exactly one placement per circuit part; labeled-pin layouts reject inferred wires, grounds, and junction dots, and wired layouts reject malformed wires, unknown or pin-mismatched net names, and invalid ground-pin references. SVG rendering is blocked for an invalid layout. W3 wire and junction semantics are implemented separately below; W4 independently reads the rendered geometry and must match `circuit.json` before export.

### W1 symbol library

The drawing supports the W1 passive, semiconductor, source, transformer, relay, speaker, microphone, connector, fuse, and test-point part symbols. Ground, supply-label, and no-connect are schematic markers, as described below. `transformer` accepts an optional `CT` tap; `transformer_ct` remains available as an explicit center-tapped type.

The W1 current-source artwork is adapted from Chris Pikul's MIT-licensed `Source-COM-Current.svg` at pinned commit `9c22054b11cb865cda7c817e4a9f4a4d3be6256e`. Its leads are normalized to the existing `p`/`n` coordinates. The source, adaptation, and MIT notice are recorded in `NOTICE.md`; other reviewed internet candidates were not imported. This artwork change does not add automatic routing.

### W2 geometry transforms

Placement `rotation` accepts finite angles in degrees; pins and artwork use the same transform, including non-right angles. A layout-only `mirror` accepts `true` or `x`/`horizontal`, `y`/`vertical`, or `both`. Mirrored artwork text is compensated so labels remain readable. Invalid rotation or mirror values are rejected with `LAY-012`. Automatic routers do not mirror wires: mirroring a routed placement without a separately validated layout is blocked. The W2 tests cover NPN/PNP arrow direction, diode direction, capacitor `+`, rotations, mirrors, and all 445 pinned catalog variants. W3 crossing semantics and W4 independent geometry round trip are covered separately below.

### W3 wire and junction semantics

Every wire segment must be horizontal or vertical. Diagonal segments are rejected with `LAY-002`; zero-length segments and malformed wires are rejected with `LAY-008`. Same-net shared endpoints and T-junctions remain connected, and tees or pin landings inside a wire receive a junction dot.

A four-way crossing is **not joined without a dot**, including when a polyline inserts vertices at the crossing. An internal layout record can declare explicit dots as `"junctions": [{ "x": 100, "y": 100 }]`; an optional `net` label must match the incident wire net. A dot joins all incident same-net wires. A dot between different nets, an off-wire dot, or a malformed dot is rejected with `LAY-013`. Validation and SVG rendering use the same `src/wire-semantics.js` analysis, and invalid layouts are not rendered.

This adds wire/junction semantics only. The existing automatic router is unchanged and no general router or layout overlay is added. W4 below independently verifies the resulting drawing rather than reusing the router’s connection records.

### W4 independent geometry round trip

`src/roundtrip.js` is a separate XML/SVG reader and geometry graph. It does not import the layout router or `src/wire-semantics.js`. It reads absolute pin coordinates, part refs/types/values, labeled-pin net text, orthogonal wire geometry and net titles, junction dots, grounds, and no-connect markers, then rebuilds the pin/net assignments and compares them with `circuit.json`.

Wired drawings preserve the W3 rule that a dot joins same-net wires while an undotted crossing does not join. Labeled-pin fallback is also read and verified; choosing fallback mode is not itself proof of a round trip. Missing or extra parts, changed pin geometry, altered labels or wires, floating connections, and supplied-net mismatches produce located `W4-*` errors rather than silent repairs. Both supplied `pins` and `endpoints` net records are checked, and an explicitly empty supplied SVG is rejected rather than replaced by a default drawing.

Browser downloads, CLI draw/manual/build commands, API artifacts, validation reports, SPICE decks, and simulation-deck generation require a successful round trip whose rebuilt circuit exactly matches `circuit.json` and which reports no errors. A mismatch or malformed success blocks the export and returns no build artifacts. SPICE calls can verify a supplied SVG or render and verify a default drawing only when the drawing was omitted; PNG export is cancelled if the circuit changes during rasterization. The offline shell is `circuitlens-shell-v14` and includes the reader.

### Full tscircuit catalog integration

The owner selected **Integrate all symbols** for `tscircuit/schematic-symbols`. The pinned `0.0.252` library at commit `964517cd52d0345f83ae27b111aa58aef052a995` is represented by **445 orientation variants** in `src/tscircuit-catalog.js`. The catalog panel in the input panel provides search, a port-labelled preview, and apply/clear actions. Existing W1 artwork remains the default; choosing a variant changes only `properties.symbol_variant`, never part values, pins, or nets. The upstream MIT notice is in `NOTICE.md`.

A compatible fixed part can also be selected in JSON or DSL:

```dsl
R1 resistor "330 ohm" a=VCC b=LED_A symbol_variant=resistor_right
```

`src/tscircuit.js` contains the explicit family and pin-alias mapping rules. For example, `npn_bipolar_transistor_right` maps CircuitLens `B`, `C`, and `E` to the library's `base`, `collector`, and `emitter` ports. The source-verified battery/inductor increment adds these fixed mappings without changing any values, pins, or nets:

- `battery_down`, `battery_horz`, `battery_left`, `battery_right`, `battery_up`, and `battery_vert`: CircuitLens `p` maps to library port `1` (the long, positive plate), and `n` maps to port `2` (the short, negative plate).
- `inductor_down`, `inductor_left`, `inductor_right`, and `inductor_up`: CircuitLens `a` maps to port `1` and `b` to port `2`; these are non-polarized two-terminal end labels.

If a variant does not unambiguously identify the required fixed-type pins, validation returns `LIB-002` instead of guessing. In particular, op-amp input polarity, potentiometer wiper identity, transformer winding roles, and current-source terminal direction still require an explicit mapping rather than an inferred electrical meaning. A fixed part can instead supply `properties.pinout` entries with its documented CircuitLens pin in `name` and the library label in `port`; this overrides only the port choice and cannot add or rename CircuitLens pins. The existing series, RC, and divider routers land on the actual selected ports with orthogonal connections; this is not a general router. Only variants with a compatible horizontal terminal layout use those candidates; vertical, reversed, and same-edge layouts retain the labeled-pin fallback, as do other unsupported topologies.

Every library variant can instead be used as a generic drawing record. `library_symbol` uses reference prefix `X` and requires a complete, explicit port-to-pin table in JSON. The `port` is a label supplied by that variant (its first/canonical label is preferred); every port must be mapped exactly once. A port-less variant such as `usbc` uses an empty array. This record does not assert an electrical function or provide a SPICE model.

```json
{
  "ref": "X1",
  "type": "library_symbol",
  "value": { "text": "example library symbol" },
  "pins": { "input": "IN", "output": "OUT" },
  "properties": {
    "symbol_variant": "resistor_right",
    "pinout": [
      { "name": "input", "port": "1" },
      { "name": "output", "port": "2" }
    ]
  },
  "provenance": "user-supplied symbol and pin mapping"
}
```

For `ic`, `ic_unit`, and `connector`, adding `symbol_variant` likewise requires each `properties.pinout` entry to include its `port`; the ordinary real-pin table is still required. Numeric-only DSL pin names remain unsupported, so use JSON for generic symbol mappings. Applying or clearing a catalog variant does not add a part, remove a connection, or enable automatic routing for an otherwise unsupported topology.

For `ic`, `ic_unit`, and `connector`, the real pin names must be supplied in `properties.pinout`; they are never guessed. The same names must be used in `pins`, and missing, duplicate, or unknown pins fail validation. A part-record shape is:

```json
{
  "ref": "U1",
  "type": "ic",
  "value": { "text": "example IC" },
  "pins": { "1": "VCC", "2": "OUT" },
  "properties": {
    "pinout": [
      { "name": "1", "job": "VCC" },
      { "name": "2", "job": "OUT" }
    ]
  },
  "provenance": "illustrative symbol test data"
}
```

Use separate `ic_unit` records for multiple units, with `properties.unit` (and optionally `properties.ic`) and each unit's own pin table. Numeric-only DSL pin names remain unsupported; use JSON for IC/connector pin tables. A one-pin `port` with `properties.symbol` set to `ground` or `supply` draws that schematic marker. `no_connect` endpoints are drawn as X markers. These explicit records do not invent electrical parts, pin numbers, or supply values.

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
