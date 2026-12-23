# REPORT_11 — tscircuit (TypeScript/React circuits → circuit-json → schematic SVG)

**Date:** 2026-12-23 · **Branch:** `arena/25f1b808-for-ai-rewrite-name-leter`
**Sources:** https://github.com/tscircuit/tscircuit · https://github.com/tscircuit/circuit-to-svg
(found via web research, see RESEARCH_LOG round 2)
**Install:** `npm install @tscircuit/core circuit-to-svg` in `tool_tests/tscircuit/`

## What it is

"React for Electronics": circuits written as components (`<resistor>`, `<led>`, …) render to
**Circuit JSON**, which `circuit-to-svg` converts to schematic/PCB/assembly SVG (also Gerbers,
BOM,3D — beyond this test). Core has a **non-React class API** (`new Resistor({...})`) so it runs
headless in Node — that is what this report exercises.

## Tests executed (real output)

| # | Test | Result |
|---|------|--------|
| 1 | `npm install @tscircuit/core@0.0.2559 circuit-to-svg@0.0.436` | **PASS with friction** — published `core` **imports ~20 packages it does not declare** (`@tscircuit/matchpack`, `miniflex`, `copper-pour-solver`, `soup-util`, `manifold-2d`, `three`, `react`, …). Resolved by a scan-all-dist-files loop installing every missing bare import (`--legacy-peer-deps` needed: ERESOLVE conflicts) |
| 2 | Headless build: `new Circuit()` + `Board` + `VoltageSource/Resistor/Led` class elements | **PASS** — required props enforced (`resistance` Required → clear `InvalidProps` error) |
| 3 | `circuit.getCircuitJson()` | **PASS** — 39 elements (no traces) → 54 with traces; ports are `source_port` named `pin1/pin2` (hints: `anode/cathode/pos/neg/left/right`); `schX/schY` props position `schematic_component` correctly |
| 4 | Wiring via `new Trace({ from: ".V1 > .pin1", to: ".R1 > .pin1" })` | **PASS** — all 4 links registered (`source_pin_missing_trace_warning` count drops to 0; remaining warnings are advisory: refdes convention, unnamed traces, PCB footprints/MPN) |
| 5 | `convertCircuitJsonToSchematicSvg(json, {width:1200, height:600})` | **PASS** — `divider_schematic.svg` **44,356 bytes**: CSS-styled sheet (cream paper `rgb(245,241,237)`, dark-red components, green text), 31 paths / 9 circles / 8 texts (`V1 5V R1 1kΩ L1 R2 2kΩ`),5 rects |
| 6 | resvg → `divider_schematic.png` (1200×600) | **PASS** — 209 unique colors; component-red strokes, green trace/text pixels, non-bg ink present in all four component quadrants (pixel forensics; chat image channel was serving stale frames) |

## Verdict

**PASS — headless text→schematic pipeline works end-to-end in the sandbox:**
code → circuit-json → schematic SVG → PNG, with real net connectivity (traces) and auto-placed
symbols/labels. This is the strongest new find of round 2: a *programmable* schematic tool like
our schemdraw flow, but with PCB/3D export in the same ecosystem.

## Caveats / gotchas recorded

- Dependency whack-a-mole: install missing packages **as a set** (scan all `dist/*.js` imports),
  otherwise `npm install` prunes earlier manual adds; use `--legacy-peer-deps`.
- Port accessors on class instances are not stable (`R1.pin1` undefined before render) —
  discover port names from `getCircuitJson()` (`source_port.name`) and wire with selector strings.
- `convertCircuitJsonToSchematicSvg` output uses CSS classes + `font-family="sans-serif"`
  (resvg: pass `font_family="DejaVu Sans"`); sheet background comes via CSS, rendered fine.
- PCB-side warnings (missing footprints/MPN) are irrelevant for schematic-only exports.
- Artifacts: `tool_tests/tscircuit/{test_schematic.mjs,divider_schematic.svg,divider_schematic.png,package.json}`
  (`node_modules/` git-ignored, 254 MB).
