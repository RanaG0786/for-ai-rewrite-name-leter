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
| [schematic-symbols](https://github.com/tscircuit/schematic-symbols) 0.0.252 | use shapes (checked 23 Dec 2026) | symbol geometry for parts we lack (op-amp, switch, fuse, JFET, SCR, triac, crystal, speaker, transformer); check each by eye: `potentiometer_horz` is drawn as a four-diode bridge. Picture: `screenshots/symbol-library.png` | MIT, copy notice with the shapes |
| [electronic-symbols](https://github.com/chris-pikul/electronic-symbols) 9c22054 | first choice for shapes (checked 23 Dec 2026) | 116 clean symbols on one 150×150 grid, including op-amp, switches, fuse, pot, transformer with centre tap, relay, JFET, speaker, microphone, crystal; no bridge. Use schematic-symbols only for gaps. Picture: `screenshots/pikul-library.png` | MIT (Chris Pikul, 2022), copy notice with the shapes |
| [Weave paper](https://arxiv.org/abs/2607.03835), [code](https://github.com/senolgulgonul/weave) | idea used | layered layout (`src/core/flow.ts`) plus special placement rules for known shapes, every drawing read back and checked. Rules are next: feedback loops, divider legs, shunts | MIT (stated in its README; an earlier note here wrongly said no licence). No code copied |
| [NetlistDraw](https://github.com/flxkrlv/NetlistDraw) | possible later | netlist to schematic with elkjs; candidate if our own placing reaches its limit (not tried on our circuits) | MIT |
| [SKiDL](https://github.com/devbisme/skidl) | idea | electrical rule checks on a netlist (Python) | MIT |
| [schemdraw](https://github.com/cdelker/schemdraw) | idea | symbol shapes (Python, manual placement) | MIT |
| [CircuitStudio](https://github.com/kaib89/CircuitStudio) | idea | circuit and layout in separate files, kept by part ID | Apache-2.0 |
| [cirfig_gen](https://github.com/KwantaeKim/cirfig_gen) | idea | written drawing rules: line widths, label sizes | MIT |

## Real service manuals
From the older survey in `../docs/SERVICE_MANUAL_SURVEY.md` (Yamaha, Sony and others, partly read):
specifications, adjustments with limits, block diagram, wiring, gridded schematics, parts list with
safety parts marked, numbered test procedure, fault codes. All are covered by SM1.

## Reading large drawings on a phone
Schematic viewers keep the drawing whole and let the reader move: pan, pinch, fit, full screen
(KiCad Web Viewer https://climbers.net/sbc/kicad-web-viewer/, Web-Circuit-Viewer
https://github.com/RolandThsive/Web-Circuit-Viewer, CircuitLab https://www.circuitlab.com/docs/touch/).
Taken as ideas; no code copied. Cutting the circuit into rows for narrow screens was removed.

## Projects read for drawing chip circuits (December 2026)

- tscircuit/matchpack (MIT): one block of surrounding parts per chip, then pack the blocks; parts wired only to
  supply and ground set apart. **Used** in `src/core/chips.ts` (the idea only, no code).
- flxkrlv/NetlistDraw (MIT): recognise a structure from its connections, lay it out by its own rule, fall back
  to a general engine. **Used** as the same shape: `chips.ts` returns null for what it does not understand.
- tscircuit/schematic-trace-solver (MIT): a clean-up pass after routing that removes extra bends. Not used yet.
- nturley/netlistsvg (MIT): ELK, which this app already uses. SeimSoft/Netlist2Schematic (MIT): placement learned
  from corrections, needs Python. Neither used.
- netlistdraw 0.2.4 and netlistsvg 1.0.2 were later run on our circuits, outside the project, with quick
  input converters and default settings (so not necessarily their best). On the amplifier, NE555, CA-869K and
  35-part circuit our drawing read better (`screenshots/other-tools-ca869k.png`). On a differential pair
  (`problem/diffpair.json`) NetlistDraw was clearly better: pair mirrored, loads above, tail below
  (`screenshots/other-tools-diffpair.png`). NetlistDraw drops a chip unless the netlist declares a `.subckt`.
- tscircuit (MIT) is in the engine menu: drew every part of our circuits in under 2 s in Node, using net
  labels. Not added: d3-hwschematic (digital-hardware boxes, EPL), @rich-netlist/runtime (draws netlists
  that already carry positions), @vessel-dsp/core (no automatic placement found in its readme), ALIGN (chip
  layout, not schematics), auto-canvas (placement not written yet). Those were judged from readmes only.
