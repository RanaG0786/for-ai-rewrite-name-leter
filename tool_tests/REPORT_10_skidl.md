# REPORT_10 — SKiDL (Python circuit definitions → netlist/schematic)

**Date:** 2026-12-23 · **Branch:** `arena/25f1b808-for-ai-rewrite-name-leter`
**Source:** https://github.com/xesscorp/skidl (found via web research, see RESEARCH_LOG round 2)
**Install:** `pip install skidl` → **3.1.0** (pulls InSpice, graphviz py, schematizer, hierplace…)

## What it is

Programmatic circuit description in Python (nets/parts in code instead of drawing),
with ERC, netlist export (SPICE/KiCad/…) and a placed-and-routed schematic SVG generator.

## Tests executed (real output)

| # | Test | Result |
|---|------|--------|
| 1 | `import skidl` | **PASS** — 3.1.0 (warns: no `KICAD*_SYMBOL_DIR` set) |
| 2 | Bundled offline parts: `SchLib("Device", tool=SKIDL)` | **PASS** — native sklib ships with the wheel: **595 parts** (R, C, LED, Battery, …) + 4xxx/74xx/Transistor_BJT/Transformer/… libs under `skidl/tools/skidl/libs/` |
| 3 | Build circuit (R1 1k, R2 10k, C1 1u divider), nets via `pin += Net(...)` | **PASS** |
| 4 | `generate_netlist(tool=SPICE)` with parts from a local `.subckt` lib | **PASS** — real output: `.include /tmp/skidl_parts.lib` + `X1 VIN MID R` / `X2 MID GND R` / `X3 MID GND C` (valid deck; subckt-style, values live inside the lib, not on the X lines) |
| 5 | `generate_svg()` (kicad10 engine) with bundled Device sklib parts | **FAIL** — `AttributeError` at `schematic_netlist._pin_geometry`: sklib parts carry pins but **no symbol geometry** (`pin.x` missing) |
| 6 | Same with hand-assigned pin x/y/orientation/length | **FAIL** — `schematizer.engine.place.PlacementFailure: Placement of "" didn't settle` (empty symbol body → placer cannot settle) |
| 7 | Find any `*.kicad_sym` on the system | only `schematizer/data/power.kicad_sym` (power symbols) — **no Device library** |
| 8 | `generate_graph` fallback | **FAIL** — graphviz `dot` binary not installed (no sudo) |

## Verdict

- **Netlist side: PASS.** Real offline flow works (bundled sklib + SPICE `.subckt` lib → valid SPICE deck).
- **Drawing side: BLOCKED in this sandbox.** `generate_svg`/`generate_schematic` need KiCad symbol
  geometry (pins x/y + body graphics) that the bundled sklib conversion dropped and no KiCad
  libraries exist here. Without them the placement engine cannot settle.
- **Fit for our pipeline:** SKiDL is a *definition/netlist* tool, not a drop-in replacement for
  circuit-draw/schemdraw/netlistsvg as a renderer. Worth re-testing only if a KiCad symbol
  library becomes installable (`KICAD*_SYMBOL_DIR` pointing at `Device.kicad_sym`).

## Caveats / gotchas recorded

- `Part(name="R", num_pins=2)` without lib/part_defn → `ValueError`; SPICE `part_defn` path
  creates templates with **0 pins** (`parse_lib_part` is a no-op for SPICE).
- SPICE export requires `part.pyspice["add"]` — only set by the SPICE library loader
  ("Part has no SPICE model" otherwise).
- Auto-created scratch files in CWD: `skidl_sklib.py`, `skidl.log`, `skidl.erc`, `skidl.net`
  (removed after test).
