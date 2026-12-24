# Project Status — combined project (both chats merged)

> **Revision B (2026-12-23):** corrected circuits and manuals, see `docs/REVISION_B.md`. Simulated only, not built.

_Last updated: 2026-12-23 (arena session `25f1b808`)_

## What this repository is now
Single combined project: the restored old-workspace project (layout/schematic
rules, generator package, netlist source of truth, uploads, issue ledger) plus
this session's tool-test research and fresh layouts:

- `AGENTS.md` — standing rules (read first; electrical rules above aesthetics).
- `schemdraw_reference.md` — layout learnings from the old chat.
- `CHAT_HANDOFF_HISTORY.md` — old-chat sync record (research roundup).
- `examples/vshunt_preamp_left.py` — **authoritative V-SHUNT netlist** (31 comps, 23 nets).
- `schematic_generator/` — model/symbols/validate/layout/router/render/qa package.
- `build_vshunt.py` (old layout, paths point at `/home/user/...`), `build_schematic.py`,
  `gen_schematic.py`, `schematic_qa.py`.
- `docs/ISSUE_LEDGER.md` (8 open items), `docs/SOURCE_REGISTER.md`.
- `uploads/` — original chat uploads, **unchanged** (content preserved byte-for-byte).
- `outputs/rev_2`, `rev_2026-12-22` (old session), `rev_3` (re-verification of rev_2,
  honestly labeled), `rev_4` (fresh layout), **`rev_ultimate` (hybrid, current best)**.
- `tool_tests/` — REPORT_01…09 free-text→schematic tool research + verifiers.
- `RESEARCH_LOG.md` — findings matrix, render lessons, layout bake-off.

## Current deliverable: `outputs/rev_ultimate/` (the ULTIMATE layout)
User compared both existing layouts ("old is also not perfect … take something
from here then make one"). Bake-off table in `RESEARCH_LOG.md`. Summary:

- **From old rev_2:** tone networks local to U1b (bass ABOVE, treble BELOW),
  short direct wiper risers, compact proportions, loudness RC above-right of NODE_B.
- **From rev_4:** op-amp labels above triangles (collision fixes), stage captions,
  NODE A/B labels, white bg + `data-qa-bg="white"`, full QA pipeline.
- **New guard:** body-crossing check — no wire may pass through a passive
  (rev_4's trunkB-through-C_LB bug impossible by construction).
- One command: `python outputs/rev_ultimate/build_ultimate.py` runs, in order:
  netlist validation → draw → geometry verification (**66 terminals, 31 wires,
  23 nets ↔ 23 clusters bijective, 0 shorts, 0 splits**) → content audit →
  body-crossing check → SVG → PNG (corners white, ink 0.031).
- Visual inspection performed via region crops (chat full-image channel serves
  stale frames intermittently — crops with fresh filenames are reliable).

## Tool-test research (this session)
REPORT_01 circuitmark PASS · 02 circuitgen PASS · 03 netlistsvg PASS ·
04 doee 404 + netlist_viewer blocked · 05 NetlistDraw PASS (best SPICE→schematic) ·
06 wavedrom npm PASS/PyPI FAIL · 07 circuit-draw PASS (live :8642) ·
09 netlistsvg full 31-comp netlist PASS (verifier 3/3, caveats documented).
Verdicts + quirks: `tool_tests/REPORT_*.md`, matrix in `RESEARCH_LOG.md`.

## Carried open (never silently resolved)
- All **8 items** in `docs/ISSUE_LEDGER.md` remain OPEN — incl. #6 no ±15V
  power sheet (netlistsvg op-amp VCC/VEE deliberately dangling to reflect this).
- rev_3 honestly labeled: re-verification of rev_2, not a redesign.

## Environment notes
- Preview: :8642 serves `tools/circuit-draw/vshunt.html` (landing: rev_4 +
  netlistsvg renders; rev_ultimate linked from repo) + 555 page.
- `tools/circuit-draw` is an embedded git clone: `git add` refuses paths inside
  it — track landing files via `hash-object` + `update-index --add --cacheinfo`.
- resvg text trap: schemdraw's generic `font-family="sans"` must be
  string-replaced with `DejaVu Sans` before render (see RESEARCH_LOG).
- schemdraw 0.23 drawing-angle leak: reset `d.theta=0` before `.at()`-only adds
  after any downward `.to()` (theta wrapper in both build scripts).

## Next action
Await user: accept rev_ultimate as the final layout, or tune further; then
ISSUE_LEDGER electrical items / right-channel sheet / more tool tests
(SKiDL, tscircuit, atopile still untested).

## Task 2026-12-23-2 — V-SHUNT + LA4440 drawn *in* Circuit Draw (tools/circuit-draw)

- **What:** both circuits built as Circuit Draw project documents through the app's own
  headless `server/runtime.js` API, live in the preview editor via
  `index.html?project=vshunt` / `?project=la4440` (token loader = new
  `projects_server.py`, replaces plain serve.py for this preview).
- **Files (embedded repo `tools/circuit-draw`):** `projects/build_projects.js` (builder +
  netlist gate), `projects/{vshunt,la4440}.{json,svg,png,spice}`, `projects_server.py`,
  `vshunt.html` gained a "Made in Circuit Draw" section with both PNGs + editor links.
- **Gates (all executed, output captured):**
  - Netlist partition verify vs authoritative example netlists: V-SHUNT **23↔23 PASS**,
    LA4440 **19↔19 PASS** (name-agnostic cluster match over `getPinNets`).
  - `checkReport()`: V-SHUNT all pins connected + 1 honest warning "No VDD port found"
    (no ±15V in the sheet — ISSUE #6 stands); LA4440 all pins connected + 2 style
    warnings (gnd symbol intentionally sits on the IC box / CT tap line, no wire).
  - Label-box collision detector over all rendered `<text>`: **0 overlaps**
    (V-SHUNT 38 labels, LA4440 32 labels).
  - resvg render → PNG: white corners (255,255,255) on both, DejaVu font substitution
    (both font-family spellings in the SVG), 2200px wide.
  - HTTP: `project.json?token=vshunt|la4440` → correct JSON; bogus token → 404;
    PNG/SVG/landing → 200 (live preview `schematic-preview-3e27444b`).
- **Honest caveats:** chat image channel served stale/wrong frames during QA (verified
  by sha256 that files on disk are correct — crop hashes match their source PNGs);
  geometry QA is therefore programmatic (netlist + text-box + pixel-corner checks) plus
  the earlier full-view inspection of the first render (topology correct, label pileups
  found and fixed from that view).
- **Design notes:** pots = two `var_res` + wiper `pin_dot` (app has no 3-pin pot);
  LA4440 IC = rect annotation + 4 pin ports; transformer CT taps = gnd symbol on tap
  line; V-SHUNT unity buffer U1a has IN−/OUT on one net (fb is a plain wire) per netlist.

### Addendum — component library grown50 → 58 (same date)

- Added to `tools/circuit-draw/components.js`: **LED, Zener, Battery, Pot (3-pin wiper),
  SPDT switch, Speaker, Fuse, Crystal** — new art in the app's own style (zener/LED flag
  geometry matched to schemdraw's `Zener`/`LED` ground truth), pins on the 20px grid,
  labelSpec entries, normalize-compatible defaultParams.
- `netlist.js`: explicit SPICE + Spectre cases (led/zener → `D… model`, battery → `V… dc`,
  pot → `X… pot` with A/W/B order, spdt/spk/fuse/xtal → subckt calls like the switches).
- Gates: `npm test` **36/36 PASS** before and after; end-to-end smoke doc (10 devices
  through normalize → netlist → SPICE) emits correct lines (`V1 net1 0 dc 9V`,
  `XR2 net1 net6 net5 pot`, `D2 … zener`, …); component export now **58 symbols**;
  comparison image rebuilt (68 tiles = 58 app + 10 old-chat) with per-tile ink check
  (0 empty tiles) and 161 text elements.
- Insert dialog picks new components up automatically (`ComponentLib.all()`).

### Addendum 2 — round-2 tool research (same date)

- `tool_tests/REPORT_10_skidl.md` — SKiDL 3.1.0: netlist PASS offline, schematic SVG blocked
  (no KiCad symbol geometry in sandbox).
- `tool_tests/REPORT_11_tscircuit.md` — tscircuit headless pipeline **PASS**:
  `tool_tests/tscircuit/test_schematic.mjs` → `divider_schematic.{svg,png}` (54-element
  circuit-json, 4 traced components, pixel-verified render).
- RESEARCH_LOG round 2: Blockpic, mufasir-fazili SPICE→journal-SVG, toolchain-rejection
  precedents recorded for future rounds.

## Service manuals (2026-12-23)

`./text2circuit/manual/run.sh` builds both manuals from ngspice simulation. Open engineering items:
V-SHUNT tone range is about ±3.7 dB, not ±10 dB (proposal R1=R2=22k, not applied); loudness only raises
level; 20 Hz is -0.4 dB. LA4440 stage idle current is 85 mA at 25 °C and 187 mA at 70 °C with no thermal
compensation. Nothing has been measured on a built unit.

## Lab bench tools and lessons (2026-12-23)

Added for the existing circuits (no new circuit blocks, owner's instruction): probe on any node, level
diagram and test points, fault quiz, heat and heatsink, hot and loudspeaker-like load on the safe
operating area chart, guided lessons. The AB50-B, PH-1, PSU and SP-1 manuals carry the level diagrams and
heat results. `R_bias3` link confirmed in SPICE (2.9 dB less preamp noise). Simulation only.

Later the same day: sheet grid references, manual pages for safety-critical parts, final test and idle
check, and a system level check (`docs/SYSTEM_LEVELS.md`): a 5 mV cartridge gets only 21 W; optional PH-1
`Rg` 130 Ω fixes it. Lab tests: 28 pass. Still open: see `TASKS.md`.
