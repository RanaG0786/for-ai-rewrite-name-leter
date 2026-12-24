# Do the blocks work together? Levels from source to speaker

Simulated gains at 1 kHz, volume at maximum, tone centred: phono stage PH-1 +35.7 dB, preamp V-SHUNT Rev C
+5.8 dB, amplifier AB50-B +26.8 dB. Load 8 Ω. Source levels are typical figures, not measurements.

| Source | At amplifier input | Power at full volume |
|---|---|---|
| Moving-magnet cartridge, 5 mV | 0.595 V | 21 W (3 dB short of 45 W) |
| The same, PH-1 `Rg` 130 Ω | 0.910 V | 50 W |
| CD or DAC, 2 V | 3.9 V | amplifier clips well before full volume |

## Optional change for record players

PH-1: `Rg` 200 Ω → 130 Ω. Gain becomes 39.4 dB. Noise is unchanged; 20 Hz falls 0.16 dB, which `Cg`
220 µF → 330 µF recovers. RIAA error stays within 0.35 dB, SNR 84.6 dB (lab targets pass). Input overload
margin falls by the same 3.7 dB. Drawings and lab circuit are unchanged; try it under Lessons.

## Not solved

A 2 V source reaches amplifier clipping at about one seventh of the preamp's full output, so the usable
part of the volume control is small. A lower preamp gain would cost the phono path the margin above.
Cartridges under 5 mV would still be quiet.
