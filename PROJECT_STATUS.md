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
