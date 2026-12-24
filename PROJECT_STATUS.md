# Project Status — combined project (both chats merged)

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

### Addendum 3 — round-3 label review (same date)

- Fixed the four defects the differential review named on `2b56acd`, all at their
  source (symbol art / `label_overrides.json`, never by editing generated SVG):
  LA4440 pin names `VCC`/`OUT2` printed over each other (OUT2 sat 8 art-units above
  its own lead), `R3 1kΩ`/`R1 10Ω` as a 1 px stack, `Cb 82nF` above the sheet title,
  `R_bias2`/`R_bias3` hugging their zigzags at ~8 px.
- New gate `outputs/circuit_draw/qa_labels.py`, wired into `run.sh`: (A) no two
  texts *inside one symbol instance* may overlap, (B) labels >90 % aligned in x must
  keep ≥6 px vertical air, (C) no label within 12 px of the sheet title.
  `tool_tests/test_qa_labels.py` reproduces each original defect and proves the gate
  fires (4/4) — a gate that cannot fail is not evidence.
- `build_component_comparison.py`: `nest_svg` computed its font/xlink normalisation
  and then emitted the raw markup; `cat_order` omitted the `Analog` category, so the
  LA4440 IC was silently dropped from a chart titled "every symbol in one image"
  (60 of 61 shown). Both fixed — the chart now shows `Analog (1)` and its PNG builds.
- `requirements.txt`: `resvg-py>=0.11.0` → `>=0.6.0` (0.11 does not exist on PyPI;
  the old pin made `run.sh` fail from a fresh clone).
- Honest limit: `C_LT 150pF` / `R_LT 120kΩ` are still a two-line block (78 % x-aligned,
  1 px apart) because the pocket between the branch art, `Rf`'s label and the x=1460
  feedback wire is ~13 px short of holding two 37 px lines plus air. Fixing it needs a
  device/wire move, not a label move.
- Gates after the change: collisions 0/0/0/0, label-placement PASS, drafting PASS,
  netlist verify 23/23 + 19/19, geometry round-trip PASS, `run.sh` ALL GATES PASS.

### Addendum 4 — the combined sheet (AMP-1)

- New third sheet `outputs/circuit_draw/amp1.{svg,png,json,spice}`: **one signal
  path built from both projects** — text2circuit's V-SHUNT Rev B preamp and
  LA4440 Rev B booster as blocks, with the input coupling cap, a 6 A rail fuse
  from the fault analysis, and the 8 Ω load. It adopts that project's
  composition conventions (a single baseline of stage bands, centred stage
  captions, a title block with sheet/revision line, short captions) and keeps
  this project's QTY parts list and its separate rail-bar / ground glyphs.
- Composition facts: 10 devices, 8 nets, 0 floating pins, geometry round-trip
  8/8, collision 0/0/0/0, label placement A/B/C = 0, drafting ortho/junction/
  crossing/tether PASS. `run.sh` now builds and gates all three sheets →
  ALL GATES PASS.
- Bugs this sheet exposed and fixed at source: (1) three separate stroke
  annotations per stage band produced eight phantom T-junctions in the drafting
  gate — each band is now a **single polyline** whose end ticks are its own
  vertices; (2) the speaker art's cone base was drawn at x=9, i.e. *inside* the
  14-unit voice-coil circle, so every speaker on every sheet carried a chord
  across its coil — the cone base moved to the tangent at x=14; (3) long title
  and note strings inflated the content bbox (the renderer sizes the canvas from
  text bounds at 1.2 × font-size per character), which is what squeezed the
  LA4440 sheet into the left half of its frame — the new sheet keeps every
  string inside a measured budget and captions are centred with that same
  metric.
- Still open from the round-4 review: the LA4440 re-composition (P0), the
  op-amp input-order rule (`U2a` is drawn −/top while `U1a`/`U1b` are +/top on
  vshunt), and the `C_LT`/`R_LT` two-line block.
