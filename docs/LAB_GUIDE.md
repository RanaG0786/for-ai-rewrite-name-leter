# Virtual lab guide

Run `cd lab && npm ci && node server.mjs`, then open http://localhost:8800.
The simulator is ngspice compiled to WebAssembly (`eecircuit-engine`); it runs in your browser.

## The bench

Pick a circuit on the left. The knobs and switches below it are the circuit's own controls, plus test
level, test frequency and temperature. **Parts and faults** lets you change any value or make one part
open or shorted. **Show netlist** prints exactly what is simulated.

## Tests (tabs)

| Tab | What you get |
|---|---|
| Frequency response | gain, phase, group delay |
| Probe (meter and scope) | pick any node: DC, rms, peak, level, scope, response and spectrum there |
| Signal levels and test points | level stage by stage, and a table of every node |
| Heat and heatsink | junction, case and heatsink temperature against power; heatsink size needed |
| Fault quiz | one hidden open or short; measure, compare with a healthy unit, name it |
| Spec sheet | the figures service manuals list: rated and maximum power into 4/6/8 Ω, damping factor, noise, THD against frequency, intermodulation, slew rate, capacitive load, shorted output |
| Stability (loop gain) | Bode plot of the feedback loop, phase and gain margin with three loads |
| Control curves | each tone, volume and loudness setting on one chart |
| RIAA accuracy | phono stage against the ideal curve |
| Waveforms | input, output, transfer curve, load and supply current, power, square waves |
| Spectrum and THD | harmonics, THD against frequency |
| Level sweep | output, gain and THD against input level |
| Power, current, efficiency | V, A, W, heat and efficiency against output power |
| Noise | density, running total, A-weighted signal-to-noise |
| Impedance | input and output |
| Safe operating area | current against voltage for the output transistors |
| DC | voltage, current and power of every part |
| Temperature | idle current and offset, 0–85 °C |
| Tolerance | 60 builds with random part errors |
| Sweep one part | how one value changes the response |
| Ripple, inrush, load / Relay timing | supplies and protection |
| Targets | pass or fail against stated goals |
| Improve | searches standard E24 values to meet the goals you tick |

Every chart zooms (drag; double-click to reset) and exports CSV or SVG. **Pin curves** keeps the
current curves while you change something. **Compare revisions** runs one test on all revisions.

**Lessons** (top bar) are short guided experiments; each step sets the bench up.

## Using Improve safely

The search only meets the goals you tick. Afterwards open Targets and Spec sheet to see what else
changed. Pairs that must match (`circuit.ties`) move together.

## Adding a circuit

Add an object to `lab/public/circuits/` with `parts`, `input`, `output`, and lists of `analyses`,
`targets` and `tune`, then register it in `circuits/index.js`. `node --test` runs every listed
analysis and fails on empty or non-numeric curves. Names ending `_a`, `_b`, `_c` are compared as
revisions.

## What the lab cannot tell you

Hum, earth loops, layout, crosstalk, real part distortion, heatsink warm-up and hot spots, transformer limits,
mains safety and sound. Transistor models are generic and the op-amp model adds no distortion.
