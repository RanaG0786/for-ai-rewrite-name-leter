# Project Status

## Current task (2026-12-23, later session)
User rejected the rev_3 output as "copy old trash remake" — correctly: rev_3 was a
byte-identical re-render of rev_2 via the old `build_vshunt.py`. Two new deliverables
were requested and completed ("1st both options"):

### 1. Fresh redraw by me — `outputs/rev_4/`
- `build_my_layout.py`: own schemdraw code, own layout (main signal row on top;
  bass/treble tone tiers + loudness RC BELOW with shared net trunks; feedbacks above).
  Grounded in `sources/examples/vshunt_preamp_left.py` (netlist validated: 31
  components, 23 nets), no topology invented.
- **Built-in geometry verification**: every drawn wire segment clustered against every
  planned terminal (coincident + T-junction point-on-segment); the cluster partition
  must equal the netlist partition. Result: **23 nets ↔ 23 clusters bijective,
  0 shorts, 0 splits** (66 terminals, 36 wire segments). This caught 2 real bugs
  during development (Cb bypass wire; schemdraw drawing-angle state leak after
  downward `.to()` silently rotating later op-amp anchors — fixed with a
  theta-reset wrapper around `d.add`).
- Checks: content audit PASS (all refdes + values), white bg, `check_png` ok=True
  corners white ink 0.042, visual inspection performed (preview channel recovered
  intermittently — stale-image episodes documented in session log).
- Files: `my_layout.{svg,png}`, `layout_final_view.jpg`.

### 2. Tool test #9 — full netlist through netlistsvg
- `tool_tests/REPORT_09_netlistsvg_vshunt.md` (written), generator
  `gen_vshunt_full.py`: 31-component netlist → Yosys JSON (30 cells + 2 ports).
- **Verifier 3/3 PASS** (149 wires, 47 junctions, 54 pins mapped); content audit
  PASS; `check_png` ok corners white ink 0.037; visual inspection performed.
- Findings: no ERC in-tool; skin has no pot/switch symbols (generic boxes);
  `generic`/`opamp` labels ignore `attributes.ref` (documented post-process);
  ELK direction baked into skin (copy with RIGHT → 847×1019 vs 1600×4315).
- Verdict: PASS with caveats.

## Workspace notes
- Live preview :8642 serves `vshunt.html` (landing for BOTH renders) + 555 page.
- `tools/circuit-draw` is an embedded git clone: `git add` refuses paths inside it;
  landing files are tracked via `hash-object` + `update-index --add --cacheinfo`.
- Chat image preview is intermittent (sometimes serves stale session images);
  `present_file` + :8642 preview are the reliable channels.
- schemdraw 0.23 drawing-angle leak: any downward `.to()` leaves `d.theta=270`,
  rotating subsequent `.at()`-only elements (op-amps, labels) — reset `d.theta=0`
  before such adds.

## Carried open items
- All **8 items** in `sources/docs/ISSUE_LEDGER.md` remain OPEN/DOCUMENTED —
  nothing silently resolved (incl. #6 no ±15V power sheet; the netlistsvg op-amp
  VCC/VEE pins are deliberately left dangling to reflect this).
- rev_3 (`outputs/rev_3/`) honestly relabeled: re-verification of rev_2, not a redesign.

## Next action
Await user decision: resolve ISSUE_LEDGER electrical items, right-channel sheet /
power sheet, or continue tool tests (SKiDL, tscircuit, atopile offered earlier).
