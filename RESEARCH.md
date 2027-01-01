# M0 research

Research checked on 2026-12-31. The M0 decisions below remain scoped to M0; the separate W1 internet-artwork review is recorded at the end. No third-party application code was copied.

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

## W1 internet artwork review — 2026-12-31

- **Adopted:** Chris Pikul's `Source-COM-Current.svg` at commit `9c22054b11cb865cda7c817e4a9f4a4d3be6256e`, under the repository's MIT license (copyright 2022 Chris Pikul). The pinned SVG and license were inspected. CircuitLens normalizes the horizontal circle/arrow to the existing `p`/`n` coordinates and extends the leads; the MIT notice is in `NOTICE.md`. [Source](https://github.com/chris-pikul/electronic-symbols/blob/9c22054b11cb865cda7c817e4a9f4a4d3be6256e/SVG/Source-COM-Current.svg) · [License](https://github.com/chris-pikul/electronic-symbols/blob/9c22054b11cb865cda7c817e4a9f4a4d3be6256e/LICENSE)
- **Reviewed, not imported:** `basverdoes/ElectricalSymbolLibrary` has explicit CC0 1.0 metadata in the individual `src/symbols/` files, but its current-source approximation and rotated loudspeaker did not improve on the final pin-compatible drawing. Other repository files are CC BY-NC-SA 4.0 and were not used. [Repository](https://github.com/basverdoes/ElectricalSymbolLibrary) · [Pinned commit](https://github.com/basverdoes/ElectricalSymbolLibrary/tree/ed1c2a3a910969b6de2483249515cce10cfd0a07)
- **Adopted after a separate schema/pin-mapping trial:** `tscircuit/schematic-symbols` version `0.0.252` at commit `964517cd52d0345f83ae27b111aa58aef052a995`, under its top-level MIT license (copyright 2024 tscircuit). The final integration uses the library's executed `SchSymbol` primitives and real port labels, not raw SVG placeholders or debug crosses. All **445** variants are catalogued; fixed-type mappings are explicit (including an optional user-supplied port override), and other variants require a complete user-supplied `library_symbol` pinout. [Repository](https://github.com/tscircuit/schematic-symbols) · [Pinned commit](https://github.com/tscircuit/schematic-symbols/tree/964517cd52d0345f83ae27b111aa58aef052a995) · [License](https://github.com/tscircuit/schematic-symbols/blob/964517cd52d0345f83ae27b111aa58aef052a995/LICENSE)
- **Rejected for pin compatibility:** Chris Pikul's `Audio-COM-Loudspeaker.svg` is MIT-licensed but has both electrical terminals on the same side. Importing it would require changing CircuitLens' fixed speaker pin geometry, which is outside this artwork-only step. [Source](https://github.com/chris-pikul/electronic-symbols/blob/9c22054b11cb865cda7c817e4a9f4a4d3be6256e/SVG/Audio-COM-Loudspeaker.svg)

## Weave and other-project source review — 2026-12-31

- The attached `weave-1.3.1.zip.txt` was extracted read-only for inspection. Its README describes a local SPICE-netlist-to-LTspice `.asc` converter using elkjs and a round-trip verifier, not CircuitLens' text2circuit implementation. The README says Weave's own code is MIT, but the archive contains no LICENSE/LICENCE/COPYING/NOTICE file and the upstream `senolgulgonul/weave` repository has no repository license file or GitHub license metadata. No Weave code or artwork was imported.
- The separate remote commit `22e1373fdd71012961912980238519c7ccae46eb` (branch `arena/80825fcf-for-ai-rewrite-name-leter`) does contain `text2circuit/` and `t2m/`; it is distinct from the previously inspected `arena/25f1b808` artifacts. No license file was found anywhere in that commit, and its `t2m/STATUS.md` still lists op-amp and other W1 symbols as missing. It was used only for engineering comparison, not copied.
- The pinned MIT `tscircuit/schematic-symbols` catalog remains the library source. The approved increment adds only the six battery and four inductor fixed-type mappings documented in `README.md`; ambiguous op-amp, potentiometer, transformer, and current-source mappings remain explicit-pinout-only.
