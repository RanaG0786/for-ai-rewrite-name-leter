# M0 research

Research checked on 2026-12-31. Decisions are for M0 only; no third-party application code was copied.

| Tool | Decision | Licence | Link |
|---|---|---|---|
| elkjs | **Use for the M0 trial only**, unmodified; not yet a router dependency or Pages bundle. | EPL-2.0 OR GPL-3.0-or-later (npm); repository licence text is EPL-2.0 | [kieler/elkjs](https://github.com/kieler/elkjs), [npm](https://www.npmjs.com/package/elkjs/v/0.12.2) |
| eecircuit-engine | **Use only as the pinned external Node trial/server dependency**; reject static Pages bundling in M0. | MIT package; bundled ECL-2.0, MPL-2.0, and BSD notices also present | [eelab-dev/EEcircuit-engine](https://github.com/eelab-dev/EEcircuit-engine), [npm](https://www.npmjs.com/package/eecircuit-engine/v/2.2.0) |
| netlistsvg | **Take the idea**: JSON netlist + SVG skin + ELK layout; do not adopt its Yosys-oriented pipeline in M0. | MIT | [nturley/netlistsvg](https://github.com/nturley/netlistsvg) |
| circuitmark | **Take the idea**: small text-first, deterministic SVG and Markdown workflow; no code copied. | MIT | [kosys0224-spec/circuitmark](https://github.com/kosys0224-spec/circuitmark) |
| tscircuit | **Take the idea** for component-driven React/TypeScript UI later; no stack rewrite in M0. | MIT | [tscircuit/tscircuit](https://github.com/tscircuit/tscircuit) |
| SKiDL | **Take the idea** of describing circuits in code; no KiCad library files or Python code copied. | MIT | [devbisme/skidl](https://github.com/devbisme/skidl) |
| schemdraw | **Take the idea** of reusable SVG symbol definitions; the existing trial clone was not integrated. | MIT | [cdelker/schemdraw](https://github.com/cdelker/schemdraw) |
| kaib89/CircuitStudio | **Take the idea**: keep circuit data and drawing arrangement separate. | Apache-2.0 | [kaib89/CircuitStudio](https://github.com/kaib89/CircuitStudio) |
| cirfig_gen | **Take the drawing-rules idea; reject AI-written coordinates**, because SPEC requires code to place and route. | MIT | [KwantaeKim/cirfig_gen](https://github.com/KwantaeKim/cirfig_gen) |

## Manufacturer service-manual structures

Reviewed structure only; no manual text, page images, or scanned content was copied.

- **Tektronix TDS 500D/600C/700D/714L**: safety summaries and manual conventions, specifications, theory of operation, performance verification, adjustments, maintenance, troubleshooting, and parts/diagrams. [Manual](https://download.tek.com/manual/071062702.pdf)
- **Fluke 8508A**: introduction and specifications, theory of operation, calibration and verification, maintenance, and replaceable parts. [Manual](https://media.fluke.com/b11b6246-f09f-4ca0-9e48-b10800c2aede_original%20file.pdf)
- **RIGOL DS1000E/DS1000D**: safety notices, specifications, preparation, performance tests, calibration, disassembly, troubleshooting, replaceable parts, and support. [Manual](https://res.cloudinary.com/iwh/image/upload/q_auto,g_center/assets/1/26/Rigol_DS1000E-D_Service_Manual.pdf)

The common useful pattern is explicit safety, specifications, theory, verification/calibration, service procedures, and traceable parts records. CircuitLens will keep missing facts as `UNKNOWN` rather than filling them from these examples.

## Reference archive check

The supplied reference archive was inspected without extraction: 543 file entries, 14,816,032 uncompressed bytes, and zero SHA-256 matches with workspace files. No archive source was integrated.
