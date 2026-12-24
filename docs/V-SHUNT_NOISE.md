# V-SHUNT: what it takes to reach signal-to-noise above 110 dB

Calculation only (A-weighted, 20 Hz–20 kHz, 1 V out, volume at 87 %). Nothing built. Hum, wiring and supply
noise come on top. Reproduce: `text2circuit/.venv/bin/python tool_tests/datasheet_check/noise_budget.py`.

| Change (Rev B; Rev C is within 0.1 dB of these) | S/N | Side effects |
|---|---|---|
| As drawn | 103.7 dB | |
| Link out `R_bias3` (16 kΩ on U2a's + input) | 107.0 dB | Gain and frequency response unchanged. DC offset at U2a rises by a few mV, blocked by C_out. |
| Also halve the output side: B25K volume pot; Rg, Rf and loudness resistors halved, their capacitors and C_couple doubled | 108.1 dB | Response identical (checked, loudness off and on). |
| Link, and every signal resistor ×0.4 (B20K pots), capacitors ×2.5 | 110.3 dB | Response **not checked**; R_bias1 should stay 47 kΩ to keep the input impedance. |
| Link, Rg 4.3 kΩ, Rf 8.2 kΩ, pot unchanged | 110.2 dB | **Rejected:** breaks the volume law (−2.9 dB instead of 0 dB at 87 %). |

**Recommendation:** link out `R_bias3` (one wire, +3.3 dB). Reaching 110 dB means new pot values and
capacitors throughout, with too little margin to survive a real build. Claiming about 107 dB is more honest.

Nothing above has been applied to the drawings, the lab circuits or the manuals yet.
