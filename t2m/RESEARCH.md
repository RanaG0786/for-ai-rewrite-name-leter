# Research (M0)

Checked 1 Jan 2027 from the npm registry, GitHub licence files and READMEs. Only elkjs and
eecircuit-engine were run (see `tests/`).

| Project | Decision | Why | Licence |
|---|---|---|---|
| [elkjs](https://github.com/kieler/elkjs) 0.12.2 | use | layered layout with fixed ports | EPL-2.0 OR GPL-3.0-or-later; we take EPL-2.0 |
| [eecircuit-engine](https://github.com/eelab-dev/EEcircuit-engine) 2.2.0 | use | ngspice as WebAssembly | MIT (the ngspice inside has its own licences: list them before release) |
| [netlistsvg](https://github.com/nturley/netlistsvg) | idea | JSON netlist to SVG through ELK; skins map pins to ports | MIT |
| [OpenBoardView](https://github.com/OpenBoardView/OpenBoardView) | idea (M8) | boardview file formats | MIT |
| [circuitmark](https://github.com/kosys0224-spec/circuitmark) | reject | the author gives coordinates, which our law 2 forbids | MIT |
| [tscircuit](https://github.com/tscircuit/tscircuit) | reject | a much larger PCB system in React | MIT |
| [SKiDL](https://github.com/devbisme/skidl) | idea | electrical rule checks on a netlist (Python) | MIT |
| [schemdraw](https://github.com/cdelker/schemdraw) | idea | symbol shapes (Python, manual placement) | MIT |
| [CircuitStudio](https://github.com/kaib89/CircuitStudio) | idea | circuit and layout in separate files, kept by part ID | Apache-2.0 |
| [cirfig_gen](https://github.com/KwantaeKim/cirfig_gen) | idea | written drawing rules: line widths, label sizes | MIT |

## Real service manuals
From the older survey in `../docs/SERVICE_MANUAL_SURVEY.md` (Yamaha, Sony and others, partly read):
specifications, adjustments with limits, block diagram, wiring, gridded schematics, parts list with
safety parts marked, numbered test procedure, fault codes. All are covered by SM1.
