# Test schematic: NE555 astable multivibrator (LED blinker)

**Tool used:** `ghostfix-pm/circuitgen` (Tool 2 — offline JSON netlist → routed SVG)
**Date:** 2026-12-23

## Circuit

Classic 555 astable: Vcc 9V → R1 10k (VCC→DISCH) → R2 47k (DISCH→THRES/TRIG),
C1 1µF timing cap (THRES/TRIG→GND), C2 10nF control cap (CTRL→GND), RESET tied to VCC,
OUT → R3 330Ω → red LED → GND.

| Check | Result |
|---|---|
| `validate()` structural | **PASS** — 0 errors |
| `check_electrical_rules()` ERC | **PASS** — 0 issues (power pins wired, no floating outputs) |
| Geometric verifier (`verify_svg_nets.py`) | **PASS 3/3** — 8/8 components, 22/22 pins mapped; no cluster mixes nets; every net = exactly 1 connected copper region (7 nets → 7 clusters) |
| SVG content audit | All labels present: `Vcc 9V, R1 10k, R2 47k, R3 330, C1 1u, C2 10n, D1 red, U1 NE555` + all 8 pin names (`VCC(8) TRIG(2) RESET(4) OUT(3) CTRL(5) DISCH(7) THRES(6) GND(1)`); 8 junction dots; 14 hop-arcs at non-connecting crossings |

## Design math (sanity)

- `f = 1.44/((R1+2·R2)·C1) = 1.44/((10k+94k)·1µ) ≈ **13.85 Hz**` → LED blinks ~14×/s
- duty `= (R1+R2)/(R1+2·R2) ≈ **54.8 %**` (tH ≈ 39.5 ms, tL ≈ 32.6 ms)

## Files

- `test_555_astable.json` — input netlist (re-runnable)
- `test_555_astable.svg` — vector schematic (circuitgen output)
- `test_555_astable_view.jpg` / `astable_check1.jpg` — raster preview
- Verification: `cd .. && .venv/bin/python verify_svg_nets.py circuitgen/test_555_astable.svg circuitgen/test_555_astable.json`

## Note

The chat's image preview was serving stale frames during this session, so visual QA was done
by content audit (labels/symbols/pins) + the geometric verifier rather than by eye;
the JPG/SVG files themselves are byte-verified correct (38 160 dark pixels, 1320×706).
