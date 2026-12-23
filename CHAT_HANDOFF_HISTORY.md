# Workspace & Chat Handoff History
**Date:** 2026-12-22 (local timezone: Asia/Karachi)
**Purpose:** Complete handoff summary so a new chat can immediately continue this project with zero lost context.

---

## 1. Standing User Rules & Constraints
1. **Research-first rule:** Whenever hitting a problem, research first before building from scratch (target: open/read up to 50 sites to find ready-made OSS tools/docs/examples), record findings in `/home/user/schemdraw_reference.md`, and read it at the start of every prompt.
2. **Persistent memory:** Read `AGENTS.md`, `PROJECT_STATUS.md`, and `schemdraw_reference.md` at the start of every session; update `PROJECT_STATUS.md` at the end of every task.
3. **Source integrity:** Keep original user-provided files in `/home/user/uploads/` unchanged. Put generated outputs in clearly named revisioned directories (e.g. `/home/user/outputs/rev_2/`). Never fabricate missing sources or research.
4. **Forensic schematic rules:** Zero truncation (no "etc."); strict visual grounding (`[UNCLEAR: ...]`); 3×3 grid inventory, crossing/junction audit, complete BOM, pin-to-pin netlist, signal/power flow, bias/headroom math, PASS/FAIL CAD QA. Separate visual extraction, datasheet check, calculation, simulation, and measurement.
5. **Honesty:** Do not claim "done," "verified," "visually inspected," or "production ready" without actual tool evidence. Do not silently resolve source conflicts (record in `docs/ISSUE_LEDGER.md` and ask for a decision).

---

## 2. Project Summary & Completed Work

### A. Original Sources (`/home/user/uploads/`, untouched)
- `00-AGENT-STACK.md`
- `V-SHUNT-ULTIMATE-DATASHEET-SERVICE-MANUAL.md`
- `V-SHUNT-ULTIMATE-FINAL-DATASHEET.md`
- `image-1.png`
- `image-2.png`
- Note: No PDF is present in `/home/user/uploads/`. No fresh external datasheets were browsed.
- Security note: An OpenRouter API key was previously pasted in chat (NOT stored in workspace files); user was advised to rotate it.

### B. Documentation & Persistent Memory
- `/home/user/AGENTS.md` — persistent project instructions.
- `/home/user/PROJECT_STATUS.md` — verified project status log (updated through `rev_2`).
- `/home/user/schemdraw_reference.md` — persistent research/reference file (including Section 9: AI circuit-generation research).
- `/home/user/docs/SOURCE_REGISTER.md` — catalogs the 5 unchanged files in `/home/user/uploads/`.
- `/home/user/docs/ISSUE_LEDGER.md` — 8 V-SHUNT audit items (loudness values/topology, `225.75 Hz` vs `282 Hz`, `C_out` film vs polyester/bipolar, left-only vs stereo, NE5532 DIP-8/±15V/decoupling omissions, `+15.81 dB` / `12.34V RMS` headroom check, unmeasured "production ready" claims).

### C. Schematic Generator & Outputs
- `/home/user/schematic_generator/` — data-driven package (`__init__.py`, `model.py`, `symbols.py`, `validate.py`, `layout.py`, `router.py`, `render.py`, `qa.py`).
- `/home/user/schematic_qa.py` — reusable schemdraw helper (`add_horizontal_resistor`, `assert_aligned`, `assert_bjt_upright`, `inject_white_bg_svg`, `render_png`).
- `/home/user/examples/la4440_pushpull.py` & `/home/user/examples/vshunt_preamp_left.py`.
- `/home/user/build_schematic.py` & `/home/user/build_vshunt.py`.
- `/home/user/outputs/rev_2026-12-22/` — previous revisioned outputs (untouched).
- `/home/user/outputs/rev_2/` — latest revisioned outputs (QA PASS, white corners, visually inspected):
  - `la4440_pushpull.svg` / `.png` (`1500x520`, `ink_ratio=0.04`) — flush `+12V` rail, explicit `GND` label on `T2` CT, `R1`/`R2`/`R5`/`R6` fontsize=9. **Known minor issue:** `C_dec 1000µF` at `x=1.6` is cropped slightly off the left margin of the rendered PNG.
  - `vshunt_left.svg` / `.png` (`1600x760`, `ink_ratio=0.0276`) — unique RefDes (`R_bias1`–`R_bias3`, `Rs1`–`Rs4`, `Ct1`–`Ct2`).
- Environment note: `/home/user/.config/matplotlib` is a pre-existing file; always run `export MPLCONFIGDIR=/tmp/matplotlib` before importing `schemdraw` or `matplotlib`.

### D. Key Forensic Calculations
- **V-SHUNT-1:** Style 2 bass corner `1/(2π × 15kΩ × 47nF) = 225.75 Hz` (not `282 Hz`). `Rf/Rg = 16k/8.2k = +5.81 dB`. `+10 dB` tone + `+5.81 dB` = `+15.81 dB` → `2V RMS` input requires `12.34V RMS (17.45Vpk)`.
- **LA4440 push-pull:** `BIAS = 1.381V`, `R3 ≈ 0.113W`, `R4 ≈ 15mW`, `C2 47µF` bypass corner `≈ 29 Hz`; 2 non-connecting crossings at `(869.46, -262.92)` and `(1157.46, -237.84)`.

### E. Free Text-to-Schematic Tool Research & Testing
- **Plain-English web apps:** `CircuitMaker.ai`, `ChatDiagram`, `ChatFlowchart`, `TikzMaker`.
- **Open-source GitHub tools:** `kosys0224-spec/circuitmark`, `ghostfix-pm/circuitgen`, `doee-hc/schematic`, `MatthewFreestone/netlist_viewer`, `nturley/netlistsvg`, `Lway-ai/circuit-draw`, `tscircuit`, `SKiDL`, `atopile`.
- **Simulators & digital:** `Falstad CircuitJS`, `MarlonSigales/simulador-baseado-no-falstad-e-SPICE`, `WaveDrom`/`wavedrompy`, `logiclayout`.
- **Forum consensus (`EEVblog`, `EE StackExchange`, `Reddit`):** No perfect free equivalent to *SpiceVision PRO* for SPICE-netlist-to-analog-schematic auto-layout; best practical workflow is text/netlist + ERC for correctness + KiCad/CircuiTikZ/schemdraw for clean layout.
- **GitHub connector status:** Arena returned `unsupported` for the `github` connector, so files cannot be pushed directly via connector; everything is backed up in this ZIP.

#### Tool 1 Tested: `kosys0224-spec/circuitmark`
- Cloned to `/home/user/tools/circuitmark` and installed (`circuitmark 0.1.0`).
- Rendered `examples/inverting-amp.ckt` → `/home/user/outputs/tool_tests/circuitmark_inverting_amp.svg` (2.8 KB) & `.png` (16 KB).
- Visually inspected: clean, crisp SVG, proper junction dots, ANSI zigzag resistors, clear op-amp symbol, zero overlaps.
- Limitation: no built-in transformer symbol (`LA4440` push-pull would need `box`/custom workaround).

---

## 3. Immediate Next Steps for the New Chat
1. Read `AGENTS.md`, `PROJECT_STATUS.md`, `schemdraw_reference.md`, and this file (`CHAT_HANDOFF_HISTORY.md`).
2. Continue testing researched free text-to-schematic tools one by one:
   - Next up: **Tool 2: `ghostfix-pm/circuitgen`** (Python, offline JSON netlist → SVG + ERC).
3. Optional: fix `C_dec 1000µF` position in `/home/user/examples/la4440_pushpull.py` (move it inside the visible frame between `LA4440` and `T1`) and regenerate `rev_3`.
4. Optional: resolve open electrical items in `/home/user/docs/ISSUE_LEDGER.md`.
