# Revision B: corrected circuits (2026-12-23)

**Status: calculated and simulated only. Nothing has been built or measured.** `uploads/` and the original netlists
in `examples/` are unchanged. The new netlists are `examples/*_rev_b.py`.

## V-SHUNT preamp (per channel)

| Part | Rev A | Rev B |
|---|---|---|
| R1, R2 | 4.7 kΩ | 18 kΩ |
| Ct1, Ct2 | 4.7 nF | 5.6 nF |
| Cb | 82 nF | 100 nF |
| C_couple | 2.2 µF | 10 µF |
| R_bias3 | 5.6 kΩ | 16 kΩ |
| R_LB (C_LB stays 220 nF) | 68 kΩ | 2.2 kΩ |
| R_psu, each rail (not in netlist) | 100 Ω | 10 Ω |

Loudness wiring: VR3 wiper → C_couple.1 and SW1. The other side of SW1 goes to R_LB (then C_LB to ground) and to
R_LT (then C_LT to U1b output).

Results: bass ±7.9 dB at 50 Hz, treble ±6.4 dB at 10 kHz (±3.4 dB at 3 kHz), response −0.14 dB at 20 Hz. Loudness
lifts 100 Hz by 6 to 7 dB relative to 1 kHz, and lowers the overall level by 7 to 10 dB.

Still short of the datasheet:
- Tone range is below ±9.5 / ±9 dB.
- Loudness gives less bass than the ISO 226 estimate (about 12 dB), little treble, and stays active at unity volume.
- A-weighted signal-to-noise at unity is 103.7 dB on paper (Rev A: 106.2), below the >110 dB claim.
- Full bass boost and full volume clip with a 2 V RMS, 50 Hz input. Stay below about 1.7 V RMS.

## LA4440 booster

R4 (130 Ω) is removed. A BD139 (Q3_BIAS) on the output heatsink sets the bias, with R9 4.7 kΩ (collector to base),
R10 8.2 kΩ and RV1 5 kΩ (base to ground, wiper tied to the upper end).

| Idle current per side | 0 °C | 25 °C | 70 °C | 85 °C |
|---|---|---|---|---|
| Rev A | 45 mA | 85 mA | 187 mA | 228 mA |
| Rev B, RV1 set for about 20 mA | 26 mA | 21 mA | 15 mA | 14 mA |

RV1 range at 25 °C: 6 to 38 mA. Set it to maximum resistance before first power. An open wiper gives low current.

Risks that remain: an open R9 or Q3_BIAS still gives about 6 A per side (fit a fuse; rating not calculated). The
LA4440, the transformers, audio power and distortion are not simulated.

## Check it

    ./text2circuit/run.sh && ./text2circuit/manual/run.sh
    text2circuit/.venv/bin/python tool_tests/datasheet_check/revb.py

The nodal solver and ngspice agree within 0.004 dB over 12 preamp settings. `docs/V-SHUNT_CALCULATIONS.md`
describes Rev A.

## Manuals

Both PDFs in `text2circuit/manual/pdf/` have three parts: **OLD** (Rev A), **NEW** (Rev B), each with its own
schematics, charts and simulated readings, and **COMPARE** at the end. Against the datasheet, the old preamp meets
12 claims and the new one 10: the new loudness switch lowers the level and stays active at unity volume.
