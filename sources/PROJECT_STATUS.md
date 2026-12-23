# Project Status

## Current task (2026-12-23)
Rebuilt the **V-SHUNT Ultimate Preamp (LEFT CHANNEL) schematic — rev_3** after restoring the
previous workspace from the user's attached ZIP (`it actuly is zip.zip.txt`). Grounded in
`uploads/V-SHUNT-ULTIMATE-FINAL-DATASHEET.md` Part 4 (text-based complete schematic), which
was re-read and cross-checked against `examples/vshunt_preamp_left.py` (netlist) — values and
topology match (C_in 1µF, R_bias1 47k, unity buffer U1a, Baxandall U1b Option B, VR1/VR2/VR3
B50K, Rs 6.8k, Cb 82nF, Ct 4.7nF, loudness C_LB 220nF/R_LB 68k, C_LT 150pF/R_LT 120k, SW1,
Rg 8.2k / Rf 16k = +5.8 dB, R_out 100Ω, C_out 4.7µF).

## Workspace
Restored to original layout: `/home/user/{AGENTS.md, PROJECT_STATUS.md, schemdraw_reference.md,
build_vshunt.py, build_schematic.py, schematic_qa.py, examples/, schematic_generator/, uploads/ (untouched), docs/}`.
This git repo holds copies + outputs as the GitHub backup.

## Outputs (rev_3)
- `/home/user/vshunt_schematic.svg` (28 431 B — byte-size identical to previous verified build: deterministic)
- `/home/user/vshunt_schematic.png` (1600x543, white corners, ink_ratio 0.0374 by their checker)
- Repo copies: `outputs/rev_3/vshunt_left.svg` / `.png` (pushed)
- Live preview page: `tools/circuit-draw/vshunt.html` served on port 8642

## Checks actually run
- `validate_circuit` via netlist model: PASS (script raises on error; ran clean)
- White background injection: PASS (`data-qa-bg="white"` rect present)
- Label content audit: PASS — all 53 required labels/values present in SVG
- `schematic_generator.qa.check_png`: **`ok=True`, `corners_white=True`, `ink_ratio=0.0374`**
- Custom pixel audit: all 4 corners luminance 255 (white), 29 916 dark px, non-blank
- **Visual inspection via read_file: PERFORMED 2026-12-23** — all 4 stages render correctly
  (buffer → Baxandall → shunt volume/loudness → +5.8 dB gain), hop-arcs at non-connecting
  crossings, junction dots correct, labels legible, nothing clipped. (Chat image preview was
  broken earlier in the session; it recovered for this render.)

## Environment notes learned this session
- `cairosvg` unusable (no libcairo) → PNG via `resvg_py`; schemdraw SVG root uses `pt`
  width/height which resvg rejects → strip `pt` before rasterizing.
- resvg text traps: default serif "Liberation Serif" absent → pass explicit families;
  CSS `font-size: Npt` silently drops ALL text → convert to px.

## Known issues / open items
- All **8 items** in `docs/ISSUE_LEDGER.md` remain OPEN/DOCUMENTED (loudness RC values &
  topology, 225.75 Hz vs 282 Hz bass corner, C_out film vs polyester/bipolar, left-only sheet,
  no ±15V power/decoupling sheet, headroom at +15.81 dB combined boost, unmeasured
  "production ready" claims). **Nothing silently resolved.**
- No PDF source present (unchanged).

## Next action
Await user decision on: (a) resolve ISSUE_LEDGER electrical items, (b) add Sheet 2 (right
channel) / power-decoupling sheet, (c) continue testing remaining tools (SKiDL, tscircuit,
atopile).
