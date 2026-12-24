# V-SHUNT + LA4440 drawn in Circuit Draw

Native Circuit Draw projects (the app tested in `tool_tests/REPORT_07_circuit-draw.md`),
built headlessly through the app's own `server/runtime.js` API and verified against the
authoritative example netlists before saving.

| file | what |
|---|---|
| `vshunt.json` / `la4440.json` | project documents — open in the app via `index.html?project=<name>` with `projects_server.py` running |
| `vshunt.svg` / `la4440.svg` | app-faithful render (`runtime.renderSVG`) |
| `vshunt.png` / `la4440.png` | 2200px resvg raster (DejaVu substitution, white bg) |
| `vshunt.spice` / `la4440.spice` | SPICE export from the app's netlist engine |
| `build_projects.js` | the builder + netlist gate + label-override hook |
| `projects_server.py` | static server that answers `GET /project.json?token=` so both projects load in the editor |
| `qa_collisions.py` | **rendered-space collision QA** — text↔text, text↔wire, text↔symbol, margins (exit 0 only at zero) |
| `qa_report.md` | latest QA output (both sheets PASS, all classes 0) |
| `fix_labels.py` | post-routing label placer: searches clearing offsets, writes `label_overrides.json` (ARCHITECTURE.md §5) |
| `label_overrides.json` | absolute label positions the builder merges in (deterministic; regenerable) |
| `label_specs.json` | per-type default label offsets/anchors exported from `components.js` |
| `render_png.py` | resvg rasterizer with the DejaVu font-substitution recipe |

## Verification (executed)

- **Netlist partition vs example netlists:** V-SHUNT 23↔23 PASS, LA4440 19↔19 PASS
  (name-agnostic cluster match over `getPinNets`) — re-run after label fixes: unchanged.
- **checkReport():** V-SHUNT 1 honest warning (no VDD port — ISSUE #6); LA4440 2 style
  warnings (gnd symbols on the IC box / CT tap line).
- **Collision QA — correction of an earlier false claim.** The previous version of this
  README claimed "0 overlaps (38 / 32 labels)" from a text-box↔text-box-only check. That
  was wrong: it never tested text against wires, symbols, or the sheet edge. The new
  rendered-space checker (`qa_collisions.py`, all four classes, 1px clearance, DejaVu
  metrics + italic slant, segment-vs-box for wires) measured the pre-fix sheets at:

  | sheet | (a) text-text | (b) text-wire | (c) text-symbol | (d) margin | total |
  |---|---|---|---|---|---|
  | la4440 (before) | 1 | 12 | 18 | 0 | **31** |
  | vshunt (before) | 7 | 18 | 24 | 0 | **49** |
  | both (after `fix_labels.py`) | 0 | 0 | 0 | 0 | **0** |

  Latest run: `qa_report.md` — **PASS — zero collisions in all four checks**.
- **Raster:** white corners on both PNGs; all 32/38 label boxes contain rendered ink
  (each label visually present at the QA-measured position); both font families in the
  SVG mapped to DejaVu.
- **No topology changes:** label moves only — SPICE exports and netlist verify outputs
  are byte-identical to the pre-fix build.

Reproduce: `node build_projects.js` (from `tools/circuit-draw/`) →
`python3 qa_collisions.py la4440.svg vshunt.svg` → if nonzero,
`python3 fix_labels.py` → rebuild → re-QA → `python3 render_png.py <svg>`.

## Design workarounds (superseded by ARCHITECTURE.md M3)

Still present in these two sheets until the standardized symbol faces land:
two-half pot, rect IC box, annotation speaker/transformer taps. The symbol-registry
milestone (ARCHITECTURE.md §8 M3) replaces them with proper IEEE/IEC faces.

Live preview: `schematic-preview-3e27444b` → `index.html?project=vshunt` / `?project=la4440`.
