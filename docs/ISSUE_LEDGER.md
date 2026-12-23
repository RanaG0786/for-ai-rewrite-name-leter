# V-SHUNT Issue Ledger

Audit based strictly on workspace files (`/home/user/uploads/V-SHUNT-ULTIMATE-FINAL-DATASHEET.md` v2.0, `/home/user/uploads/V-SHUNT-ULTIMATE-DATASHEET-SERVICE-MANUAL.md` v1.0, and `/home/user/build_vshunt.py`). **No PDF is present in the workspace.**

| # | Issue | Evidence / Calculation | Source / Section | Status | Proposed Resolution |
|---:|---|---|---|---|---|
| 1 | Loudness RC values mismatch | Drawing & v2.0 Part 4.1 use `R_LB=68kΩ`, `C_LB=220nF`, `R_LT=120kΩ`, `C_LT=150pF`. | v2.0 Part 2.5 & 4.1 Stage 4 | OPEN | Keep as drawn until user approves a specific loudness style. |
| 2 | Loudness topology discrepancy | Drawing switches parallel RC branches across `VR3:Pin3` → `SW1` → `VR3:Pin2` (wiper). Do not substitute a different GND-branch topology silently. | v2.0 Part 4.1 Stage 4 | OPEN | Confirm intended `SW1` connection before modifying schematic topology. |
| 3 | Style 2 bass corner calculation | **Calculation:** `1 / (2π × 15kΩ × 47nF) = 225.75 Hz`, not `282 Hz`. | Calculation vs manual text | OPEN | Verify whether `15kΩ` or `282 Hz` is the typo before claiming match. |
| 4 | `C_out` technology ambiguity | Schematic text specifies `4.7µF Film`, while some BOM notes mention polyester/bipolar electrolytic. Voltage rating not shown on drawing. | v2.0 Part 4.1 Stage 3 | OPEN | Specify exact capacitor type and voltage rating in BOM before build. |
| 5 | Left-only sheet vs stereo product | Rendered `vshunt_schematic.svg` is explicitly **LEFT CHANNEL** (`U1a`, `U1b`, `U2a`). Right channel (`U3a`, `U3b`, `U2b`) is not drawn. | v2.0 Part 3.2 & 3.3 | DOCUMENTED | Do not label the left-only sheet "complete stereo"; add Sheet 2 for right channel. |
| 6 | NE5532 physical pinout & rails | Schematic uses logical op-amp symbols (`in+`, `in-`, `out`); `±15V` rails, decoupling caps, and DIP-8 pin numbers are not drawn on the signal sheet. | v2.0 Part 3.4 | OPEN | Add power/decoupling sheet or explicit off-sheet net labels (`+15V`, `-15V`, `GND`). |
| 7 | Headroom / gain combination | **Calculation:** `Rf/Rg = 16k/8.2k = 1.951× (+5.81 dB)`. Worst-case combined with `+10 dB` tone boost = **`+15.81 dB`**. A `2V RMS` input would demand **`12.34V RMS (17.45Vpk)`**, exceeding `±15V` rails and the stated `8.5V RMS` output limit. | Calculation vs v2.0 Part 2.1–2.4 | OPEN | Clarify that `2V RMS` is max input at flat tone / reduced volume, not at full boost + max gain. |
| 8 | "Production ready" / "verified" claims | Manual contains self-declared "Mathematically Verified Production Release" labels; no traceable bench measurement data exists in workspace. | v2.0 header & Part 17 | DOCUMENTED | Treat all specs as unmeasured design targets until bench data is provided. |
