# Text-to-Schematic Tool Testing Log

**Goal:** Test free apps/websites/OSS tools that turn TEXT descriptions into circuit diagrams, one by one.
**Storage:** This GitHub repo (branch `arena/25f1b808-for-ai-rewrite-name-leter`).
**Date:** 2026-12-23 (UTC)

## Testing rules (honesty)
- Every tool gets a real run in this sandbox — no claims without actual command output.
- Outputs saved under `tool_tests/<tool_name>/`.
- Sandbox network allowlist: github.com, codeload, api.github.com, registry.npmjs.org, pypi.org, files.pythonhosted.org only.
  → Plain-HTML web apps (CircuitMaker.ai, ChatDiagram, etc.) CANNOT be run here; they are marked **[WEB-APP: not runnable in sandbox]**, not falsely "tested".

## Test matrix (final — all runs 2026-12-23 in this repo)

| # | Tool | Repo/URL | Type | Status | Verdict |
|---|------|----------|------|--------|---------|
| 1 | circuitmark | github.com/kosys0224-spec/circuitmark | Python CLI, Mermaid-style .ckt → SVG | **TESTED** | **PASS** — clean SVG, real ERC (`check -W` caught 2 dangling ends in my draft). No transformer/MOSFET. Report: `REPORT_01` |
| 2 | circuitgen | github.com/ghostfix-pm/circuitgen | Python, JSON netlist → SVG + ERC | **TESTED** | **PASS** — real ERC (parallel sources, bypassed R); my geometric verifier 9/9 on 3 circuits. AI plain-English path needs API key (none in sandbox). Report: `REPORT_02` |
| 3 | netlistsvg | github.com/nturley/netlistsvg | Node, Yosys JSON → SVG (ELK) | **TESTED** | **PASS** — 9/9 geometric checks on 3 circuits; analog skin has transformer+opamp; silent generic fallback without `--skin`; npm dev-install peer-dep broken (use published pkg). Report: `REPORT_03` |
| 4 | doee-hc/schematic | github.com/doee-hc/schematic | JSON → SVG/.drawio | **404 — NOT AVAILABLE** | repo does not exist publicly (API+git both 404); earlier research claim unverifiable. Report: `REPORT_04` |
| 5 | netlist_viewer | github.com/MatthewFreestone/netlist_viewer | SPICE → Qt viewer | **BLOCKED** | repo exists; needs Python ≥3.12 (3.11 syntax error), no way to get 3.12 here (standalone builds on blocked host, no build deps). UNTESTED — environment, not defect. Report: `REPORT_04` |
| 6 | **NetlistDraw** (bonus find) | github.com/flxkrlv/NetlistDraw | SPICE/CDL/Spectre → semantic layout → SVG | **TESTED** | **PASS — best SPICE→schematic**: 167/167 own tests; diff-pair render textbook. ELK occasionally degrades (logged). Report: `REPORT_05` |
| 7 | WaveDrom | github.com/wavedrom/wavedrom (npm) | WaveJSON timing diagrams/bitfields → SVG | **TESTED** | **PASS (npm CLI)** / **FAIL (PyPI python port = broken)**. Quirks: array shorthand drops waves; CLI viewBox wrong; headless needs pt→px font fix. Report: `REPORT_06` |
| 8 | circuit-draw (Schematic Canvas) | github.com/Lway-ai/circuit-draw | Zero-dep browser editor + SPICE/Spectre export | **TESTED (live)** | **PASS** — 36/36 connectivity tests; **LIVE PREVIEW running on port 8642**. Editor, not text→diagram. Report: `REPORT_07` |
| 9 | CircuitMaker.ai / ChatDiagram / ChatFlowchart / TikzMaker | plain-English web apps | WEB-APP | **not runnable in sandbox** | network allowlist = github/npm/pypi only; honest: UNTESTED, not "failed" |
| 10 | Falstad CircuitJS | browser simulator | WEB-APP | **not runnable in sandbox** | same network restriction |
| 11 | tscircuit / SKiDL / atopile | EDA frameworks | heavyweight | **not yet tested** | SKiDL needs KiCad for full flow; next candidates if wanted |

## Standing headless-render lessons (cost real debugging time)

1. **resvg text traps:** default serif = "Liberation Serif" (absent → text silently dropped);
   CSS `font-size: Npt` → **ALL text dropped** (use px); generic lists like
   `ui-sans-serif, system-ui` don't match — pass explicit `serif_family/sans_serif_family/
   monospace_family` + `font_dirs`. Always composite RGBA over white before pixel counting.
2. **Chat image previews can show stale/blank frames** — verify content with pixel stats +
   crops (fresh filename) before believing a blank render.
3. **Wavedrom CLI output needs viewBox fix**; PyPI `wavedrom` is a broken legacy port.

---

## Layout bake-off: old rev_2 vs rev_4 → ULTIMATE (2026-12-23)

User: "old layout is also not perfect see both compare everything take something
from here then make one." Both renders inspected fresh; verdicts:

| Aspect | OLD rev_2/3 | rev_4 | Taken into ULTIMATE |
|---|---|---|---|
| Tone networks | local: bass ABOVE U1b, treble BELOW, short wipers | stranded at y=−4/−8, long trunks | **old** |
| VR2 wiper | short direct riser | detour around bottom-left quadrant | **old** |
| Compactness | tight ~3:1 band | tall/loose, wasted space | **old** |
| Wire-through-body | none | trunkB cut through C_LB/C_LT bodies | **old** (by construction) |
| Op-amp labels | collisions (R_bias2↔U1b, U2a↔R_bias3) | fixed (labels above triangles) | **rev_4** |
| Stage captions / NODE labels | none | yes | **rev_4** |
| Verification | visual only | bijective geometry proof | **rev_4** |
| QA pipeline | check_png | + content audit + pixel corners | **rev_4** |

Result: `outputs/rev_ultimate/` — old's compact local structure + rev_4's
verification/labels/captions. New guard: **body-crossing check** (any wire
intersecting a passive strictly inside its terminal span, not at a terminal,
fails the build). One-command pipeline: netlist validation → draw → geometry
verification (66 terminals, 31 wires, 23↔23 bijective, 0 shorts/splits) →
content audit → body-crossing check → SVG → PNG (corners white, ink 0.031).

## New resvg lesson (cost another debug round)
Generic `font-family="sans"` in schemdraw SVG output **cannot be resolved by
resvg even with font_dirs + font_family/sans_serif_family all set** — usvg
logs `No match for "sans"` and silently drops ALL text. Fix: string-replace
`font-family="sans"` → `font-family="DejaVu Sans"` in the SVG before
rendering, plus `skip_system_fonts=True, font_dirs=[mpl-data/fonts/ttf]`.
Also: `matplotlib.font_manager.findSystemFonts()` no longer surfaces mpl-data
fonts in this venv (returns [] with that filter) — build the path from
`Path(fm.__file__).parent/"mpl-data"/"fonts"/"ttf"` directly.

## 2026-12-23 — Circuit Draw used as a builder (V-SHUNT + LA4440 projects)

**Task:** draw both circuits with Circuit Draw itself (the tool tested in REPORT_07),
loaded in the live preview editor, netlist-verified.

- **Headless API** (`tools/circuit-draw/server/runtime.js`): `normalize/load/netlist/save/
  device/pin/create/renderSVG` — build a document in Node, `netlist(p)` gives
  `buildNetGraph()/getPinNets()/checkReport()/generateSPICE()`, `renderSVG(p)` emits the
  exact editor SVG (auto junction dots, white bg). `server/mcp-server.js` shows the higher
  level: `check_project` = checkReport + instanceTable, `export_project` svg/spice/spectre.
- **`?project=token` load path:** `index.html?project=X` → `fetch("project.json?token=X")`
  → deserialize. The vendored `serve.py` is a plain static server (same file for every
  token), so `projects_server.py` maps `/project.json?token=` → `projects/<token>.json`.
- **Net-name semantics (from netlist.js):** ports (pin/gnd/vdd devices) name their cluster
  from `params.net`; gnd symbols land on `"0"`; unnamed clusters get `netN`; two clusters
  with the same name are one net for export. Consequence: a `pin` labeled `GND` splits from
  gnd-symbol `"0"` clusters — tap pins must use `net:"0"`, or just use a gnd symbol.
  Verification therefore compares **partitions** (name-agnostic), not net names.
- **Symbol workarounds (no schematic-only parts):** potentiometer → two `var_res` halves
  + a `pin_dot` wiper tap on the link wire; speaker → circle+rect annotations + 2 pins;
  transformer CT → gnd symbol on the tap line; IC → rect annotation + pin ports.
- **QA pipeline:** `projects/build_projects.js` asserts every pin's net against the
  authoritative example netlists (23↔23 V-SHUNT, 19↔19 LA4440) before saving; a
  text-box overlap detector (anchor/width estimate over all `<text>`) gates labels
  (0 collisions on both); resvg render with DejaVu substitution + white-canvas checks.

## 2026-12-23 — Round 2: more circuit makers found on the internet

Searches: "open source circuit diagram schematic generator netlist to SVG",
"tscircuit npm react for electronics export SVG schematic".

**Hands-on tested this round:**
- **SKiDL 3.1.0** (pypi) → `tool_tests/REPORT_10_skidl.md`: netlist side PASS offline
  (bundled Device sklib = 595 parts; SPICE deck via .subckt lib), schematic SVG BLOCKED
  (needs KiCad symbol geometry; no KiCad libs in sandbox; graphviz dot absent).
- **tscircuit** (npm: @tscircuit/core + circuit-to-svg) → `tool_tests/REPORT_11_tscircuit.md`:
  **PASS** headless code → circuit-json → schematic SVG → PNG. Gotcha: core's published
  package imports ~20 undeclared deps (install loop + --legacy-peer-deps).

**Researched, not hands-on (documented for future rounds):**
- **Blockpic** (github.com/filmil/blockpic, Apache-2.0, Go): Yosys netlist → gate-level SVG in
  AMD UG474 style; Bazel + Yosys toolchain → heavy for this sandbox.
- **mufasir-fazili.github.io** (github.com/mufasir-fazili/mufasir-fazili.github.io): SPICE →
  journal-page-faithful SVG/PDF/PNG (true pt line/text sizes, drag-to-fix layout); browser app,
  everything local. Candidate for a fetch-and-run test next round.
- **Precedent rejections** (codeandcircuits.com article): CircuiTikZ (TeX Live), Typst+Zap,
  KiCad + kicad-sch-api, MATLAB Simscape — all need toolchains unavailable here (matches our
  own constraints). Their pipeline converged on netlistsvg (simple) + SKiDL (complex) + ngspice.
- Already covered in REPORT_01–07/09: circuitmark, circuitgen, netlistsvg, NetlistDraw,
  wavedrom, circuit-draw.

## 2026-12-23 — Round 3: service-manual pipeline research (mandated before any code)

Scope per reviewer instruction: (A) standardized symbol libraries, (B) layout engines /
service-manual conventions, (C) real3-type collision QA. Every source: URL · license · verdict.

### A. Standardized analog symbol libraries

| Source | License | Verdict |
|---|---|---|
| [romanmykh/ELECTRICIANSYMBOLS60617](https://github.com/romanmykh/ELECTRICIANSYMBOLS60617) + [live gallery](https://romanmykh.github.io/iec-60617-symbols/) | **null on API — verify README before reuse** | **CANDIDATE #1.** 526 symbols traced (potrace) directly from official IEC 60617 tables, per-symbol source-page citation, normalized `0 0 120 80` viewBox, one `symbols.json`, SVG/PNG export, offline after first load. Exactly the "IEC 60617 pack" requested. |
| [basverdoes/ElectricalSymbolLibrary](https://github.com/basverdoes/ElectricalSymbolLibrary) | **CC0 (symbols) / CC BY-NC-SA (repo)** | **CANDIDATE #2 (safest license).** Publication-quality ANSI+IEC vector symbols, individual CC0 — free to embed. Covers analog basics incl. polarized caps, transistors, switches. |
| [Acheron Electric Symbols](http://acheronproject.com/electric_symbols/electric_symbols/) | modified **BSD-3** | **CANDIDATE #3 for IEEE 315.** Explicitly follows **IEEE/ANSI 315-1975**, 1 mm grid, 1 mm strokes, layered (Values/Designators/Anchors/Drawings) Inkscape SVG. Anchors layer = built-in pin-anchor concept. |
| [qelectrotech/qelectrotech-elements](https://github.com/qelectrotech/qelectrotech-elements) ([EN 60617 browse](https://download.qelectrotech.org/qet/elements/10_electric/91_en_60617/index.html)) | GPL tool / element terms vary | **BULK SOURCE, format friction:** EN 60617 element library, downloadable as SVG per symbol, but native format is proprietary `.elmt`. Use as cross-check, not pipeline input. |
| [KiCad official kicad-symbols](https://gitlab.com/kicad/libraries/kicad-symbols) (+ mirrors) | **GPL-3.0+** (libs), KLC conventions | **RESEARCH-ONLY.** Highest-quality standard faces (incl. Device/R, Transistor_BJT, Switch, Transformer, Speaker, `power` flags) and `kicad-cli sym export svg` exists — but no kicad-cli in sandbox and GPL copyleft is a poor fit for this repo. Do not vendor. |
| [davillenah/291_E_IEC60617_Symbols_Generator](https://github.com/davillenah/291_E_IEC60617_Symbols_Generator) | MIT | Partial: IEC 60617 + IRAM but power-switchgear focus (ACB/MCCB/contactors), not analog amplifiers. Skip. |
| schemdraw (already in repo) | BSD-3 | Keep as reference/fallback (our ground truth for LED/Zener flags etc.). |

### B. Layout engines & service-manual conventions

| Source | License | Verdict |
|---|---|---|
| [senolgulgonul/weave](https://github.com/senolgulgonul/weave) | null on API — **read/learn only** | **ARCHITECTURE ROLE MODEL.** SPICE→LTspice: ELK layered layout **plus EE placement patterns** (feedback loop, divider leg, supply corner as patterns, not graph nodes), snaps to grid, symbol table stores pin offsets + bbox, and a **round-trip verifier** re-parses its own output back to a netlist and diffs connectivity net-by-net; ladder of fallback layout modes, never claims success the verifier didn't confirm. Adopt both ideas (patterns + round-trip parity). |
| [GLODI-Engineering/omni-schematics #151 / PR #574](https://github.com/GLODI-Engineering/omni-schematics/issues/151) | **AGPL-3.0 — do not copy code** | **THE label rule, decided by real incident:** labels must be placed **after routing** with access to (1) routed wire segments and (2) real text metrics; document-level block-bbox gates **cannot** see rendered text-vs-wire faults; try faces/offsets until a label clears every wire + symbol; when no face is clear → **fewest-hits + explicit report (pin-or-report), never silent overlap**; gallery metric held at 0. This is our pipeline's label-placement + QA contract. |
| [tscircuit/schematic-trace-solver PR #1212](https://github.com/tscircuit/schematic-trace-solver/pull/1212) | MIT (tscircuit) | Clearance detail: strict crossing tests miss **near-contact/endpoint contact/parallel overlap** — validate candidates with explicit **clearance** (they use 0.05 units), same-net attachment legal, blocked proposals never mutate output. Adopt: QA uses clearance ≥ ~1px, not bare intersection. |
| netlistsvg + ELK (REPORT_03; [codeandcircuits writeup](https://codeandcircuits.com/posts/2026-06-03-programmatic-circuit-schematics/)) | MIT / article | Confirmed limitation: **ELK alone scatters multi-stage amplifiers** — general graph layout ignores EE spatial conventions (L→R stages, rails). Conclusion: keep our deterministic column/stage layout; do not outsource placement to raw ELK. |
| [doee-hc/schematic](https://github.com/doee-hc/schematic) (JSON→ELK orthogonal SVG) | — | **DEAD (404 via API,2026-12-23)** — search index stale, same dead end as before. |
| [Nic30/d3-hwschematic](https://github.com/Nic30/d3-hwschematic) | MIT | ELK-JSON + D3 viewer, PCB-oriented hierarchy. Reference only. |

### C. Real collision QA (text-text, text-wire, text-symbol, margins)

| Source | License | Verdict |
|---|---|---|
| [oguzdogmus/mimir #92 `visual.py`](https://github.com/oguzdogmus/mimir/issues/92) | repo-internal spec (read/learn) | **BLUEPRINT for our QA script:** estimate each text bbox from position/anchor/font-size (+ conservative width), apply transforms, and **refuse** any SVG where a label box intersects a stroked shape (line/polyline/polygon/path/rect/circle/ellipse) or leaves the viewBox; the error **names the label and what it touched**. We upgrade its char-count estimate to real font metrics (PIL + the same DejaVu font resvg renders with). |
| [editnori/GRM PR #185 `chartOverlapCheck`](https://github.com/editnori/Genomic-Resistance-Mapping-GRM-/pull/185) | repo-internal (read/learn) | Report-format role model: oriented boxes (**getBBox + screen CTM**) + **separating-axis** tests for text-vs-text and text-vs-mark, plus viewport-clip checks; results reported **per category** with before→after counts (e.g. 10→0, 13→0) — never a bare "PASS". |
| [SO: detect collision between svg path and text](https://stackoverflow.com/questions/27829329/detect-collision-between-svg-path-and-svg-text) | CC BY-SA | Techniques: `getPointAtLength()` stepping for path-vs-box; `getExtentOfChar()` for tight per-glyph boxes; `getBBox()` is loose (ascender/descender). |
| [SVG checkIntersection polyfill](https://www.xjavascript.com/blog/is-there-a-polyfill-for-getintersectionlist-getenclosurelist-checkintersection-checkenclosure-for-firefox-svg/) | article (read/learn) | Transform-composition + AABB overlap reference; warns AABB gives false positives on diagonal strokes → for wires we test **segments**, not segment bboxes. |

**Synthesis (drives ARCHITECTURE.md):** symbols from CC0/IEC/IEEE-315 packs (A), our own
deterministic stage-column layout with post-routing label placement and net-label stubs (B,
weave + omni-schematics rules), and a Python rendered-space QA gate with three collision
categories + margins + named-violation output held at 0 before any PASS claim (C, mimir + GRM).

## 2026-12-24 — Round 4: review-fix pass on circuit-draw (no new external sources)

Trigger: reviewer critique of `ec70f3e` (4 points: label drift, workaround
symbols, non-reproducible fresh clone, missing service-manual framing/drafting
lint). All fixes are repo-local; no new web sources were needed this round.

Findings recorded from the app's own source (`tools/circuit-draw/`, embedded
local clone, not redistributed):

| Fact | Where | Consequence |
|---|---|---|
| Symbol art renders inside `scale(2)` — art is authored at **half** the pin coordinates (e.g. `SVG_RES` leads end at y±20, pins at y±40) | `server/runtime.js` device group + `components.js` | New symbols (IC box, CT transformers) must be authored half-scale or they render double-size with leads missing the pins (cost one debug round) |
| Junction dots = `buildNetGraph().junctions`: wires split at POIs (vertices + pins) strictly inside segments; dot where **ends + pins ≥ 3** — pure X-crossings stay undrawn (isolated by convention) | `netlist.js` header + `buildNetGraph` | `qa_drafting.py` mirrors this rule exactly and requires the drawn dot set to equal the computed set (covers T, 4-way, pin-on-wire, stale/missing dots) |
| Formatter emits `X<label> … <subckt>` with the device **label** as instance name (spaces included) and never emits `.subckt` bodies | `netlist.js` | App-faithful; documented in README. Old deck was worse: pot halves produced a broken continuation line ` net3 net6 1k`; the new 3-node `pot` call is correct end–wiper–end per `examples/vshunt_preamp_left.py` |
| `vdd`/`gnd`/`pin` are net **ports**: geometry clusters must be name-merged (all gnd → "0") to compare against `getPinNets` | `netlist.js` net naming | geometry round-trip verifier in `build_projects.js` applies the same merge; PASS = 23/23 (vshunt), 19/19 (la4440) |
| Labels-after-routing (omni-schematics #151 rule, round 3) enforced with a **tether**: device label anchor ≤ pin-field half-diagonal + 90 px from device center, free text ≤ 60 px drift; congested pockets solved by shortening the on-sheet label to refdes and keeping the value in `params.value` (PARTS LIST keeps it) — never by throwing the label across the sheet | `fix_labels.py`, `qa_drafting.py` | collision baseline `ec70f3e` 31+49=80 → **0/0/0/0 both sheets**, drafting PASS |

Fresh-clone reproducibility (review point 3): engine vendored to
`outputs/circuit_draw/app_src/` (runtime resolves it when `tools/` is absent),
`run.sh` + `requirements.txt` added; validated by detached `git worktree` run.

## Round 5 — reviewer comparison verdict (2026-12-23): drafting-quality gap vs text2circuit

User pasted a side-by-side verdict: text2circuit (`f75bf1b`, Rev B) beat
circuit-draw (Rev A) — la4440 **9.5 vs 6.5**, vshunt **9.5 vs 7**. Named
defects (both sheets): R3 label drifted next to the title, C2 label far from
its cap, `Q2_PWR` lost its value to fit, U1 `VCC` text grazing the notch,
PARTS LIST one long left column; vshunt: `R_bias2/3` hugging zigzags,
`SW1 (LOUD)`+`Rf` crowded above U2a, `NODE B`/`C_couple`/`Rg` packed.

| Change | Detail |
|---|---|
| **Tether redefined (both QA + fixer)** | label BOX → pin-field bbox **gap ≤ 60 px** (was anchor half-diagonal + 90). Unblocked legal west placements (R3 off(−146,−6), gap 7 px) that the old metric forced across the sheet. `qa_drafting` merges overrides before checking; both use `qa_collisions.text_box` so QA and fixer can never disagree. |
| **Fixer airiness** | two-stage candidate search: +6 px clearance airings first, fallback to clearance-minimum landings. |
| **IC art text nudges** | `SVG_IC_LA4440` VCC x5→14 (off the notch), OUT2 y−34→−38, OUT1 y26→24 (off the OUT leads). |
| **Value labels restored** | `Q2_PWR 2SC5200` back on-sheet (west-south pocket, gap 6 px); full labels kept for Q1_DRV/C2/VR1/C_couple by opening bands: R5 label +60 east, R2 label south, VDD2 label below its symbol, VDD3 moved north with its lead rerouted ortho around the Q1 label band, title shifted up-left, C2 above the cap. |
| **Free text** | `NODE B` re-anchored into the clear pocket south of the Rg trunk (source moved with it, drift 0). |
| **PARTS LIST multi-column** | `serviceSheet()` now lays rows out in `ceil(rows/10)` columns (max 3), each with QTY/REFDES/VALUE/DEVICE headers — the reviewer's "empty right side" is filled. |
| **Seeds over search** | every hard pocket was solved by a targeted sweep (gap-constrained candidate enumeration with per-candidate blocker reports), then written into `build_projects.js` as `labelOff` — the fixer only polishes. |

Gates after the round: collisions **0/0/0/0**, drafting **PASS** (gap tether
0/0, junctions 1/1 + 18/18), netlist verify PASS ×2, geometry round-trip
23/23 + 19/19, `run.sh` → `ALL GATES PASS` exit 0, npm **fail 0**.

Operational note: `qa_collisions.py --report <path>` consumes its argument —
a debug typo `--report la4440.svg` clobbered the sheet; regenerate SVGs from
`node projects/build_projects.js` (deterministic) instead of trusting backups.

Scope kept: engineering completeness (text2circuit Rev B thermal stage /
SW1 rewiring) NOT adopted — netlist remains `examples/*.py` Rev A; would
need explicit user go-ahead.

## Round 6 — crowding ≥6 px + rot-aware tether closure (2026-12-23)

Scope: finish the "every label truly within the tether, zero crowded pairs" acceptance.

**Tether (carried from round 5 patch, now closed):** `qa_drafting.check_tether` and
`fix_labels.tether_ok` rotate pin offsets by device `rot` before the ≤60 px gap. All 8
rot-aware violations (la4440 R5/R6/R7; vshunt VR1/Cb/VR2/Rg/C_out) resolved via a
single-load feasibility solver (`/tmp/feas_plan.json`, `/tmp/planL.json`): R5 gap60,
R6 gap15 (frozen C2/Q2_DRV/R4), vshunt VR2 gap6 / Rg gap59. Q1_PWR required the only
part move (+70 east, wires rerouted) under the label-to-part tether rule.

**Crowding ≥6 px:** a custom sweep over `analyze()` found 10 real schematic pairs <6 px
(BOM rows excluded — table rhythm). `fix_labels.py` now takes a **crowd-aware worklist**:
`crowd_fails()` (euclidean box gap <6 px to any other text) joins the collision/tether
conditions in all three sites (pass worklist, per-item recheck, final gate), and crowded
labels demand ≥6 px text clearance even in the tight stage. Fixer run: la4440 3 moved
/ 0 remaining, vshunt 6 moved / 2 remaining (VR2/Ct2/title stack, hand-chained to
Ct2(52,25) · VR2(46,70) · STAGE2(760,750) = 6 px under the Rs_t2 art).

**Final state:** 0 schematic label pairs <6 px; qa_collisions 0/0/0/0 both; qa_drafting
tether 0/0 + ortho/junctions/crossings PASS; `run.sh` → ALL GATES PASS exit 0 (verify
×2, round-trip ×2, PNGs 2200 px white corners).

**Two tooling repairs:** (1) `outputs/circuit_draw/build_projects.js` was stale vs the
`tools/` canonical (pre-Q1_PWR) — run.sh's own build produced a phantom R5 symbol
overlap; vendored copy re-synced, both trees now identical. (2) `run.sh` interpreter
probe checked `import resvg` but the renderer imports `resvg_py` (PyPI resvg-py tops out
at 0.6; requirements.txt pin >=0.11 is fictional) — probe fixed to `resvg_py`.
