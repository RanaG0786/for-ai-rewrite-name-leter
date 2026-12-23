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
| `build_projects.js` | the builder + netlist gate (run: `node build_projects.js` from `tools/circuit-draw/`) |
| `projects_server.py` | static server that answers `GET /project.json?token=` so both projects load in the editor |

## Verification (executed, outputs in PROJECT_STATUS.md)

- **Netlist partition vs example netlists:** V-SHUNT 23↔23 PASS, LA4440 19↔19 PASS
  (name-agnostic cluster match over `getPinNets`).
- **checkReport():** all pins connected both; V-SHUNT 1 honest warning (no VDD port —
  no ±15V on the sheet, ISSUE #6); LA4440 2 style warnings (gnd symbols sit on the
  IC box / CT tap line).
- **Label collision detector** (text boxes over every `<text>`): 0 overlaps (38 / 32 labels).
- **Render:** white corners on both PNGs; both fonts families in the SVG mapped to DejaVu.

## Design workarounds (app has no schematic-only parts)

- Potentiometer → two `var_res` halves + `pin_dot` wiper tap on the link wire.
- Speaker → circle + rect annotations + 2 pin ports; LA4440 IC → rect + 4 pin ports.
- Transformer center taps → gnd symbol placed on the tap line.
- V-SHUNT unity buffer: U1a IN− and OUT share one net (fb = plain wire) per netlist.

Live preview: `schematic-preview-3e27444b` → `index.html?project=vshunt` / `?project=la4440`.
