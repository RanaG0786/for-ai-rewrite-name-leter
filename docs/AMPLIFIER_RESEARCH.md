# Complete audio amplifier: charts, tools and checks

Date: 23 December 2026.

## How this was searched
- 180 GitHub repository searches (`tool_tests/research/queries.txt`, results in `github_results.json`, repeat with `gh_search.py`). 35 returned nothing, and many others returned unrelated projects. 526 different repositories appeared.
- 24 web searches, which covered datasheets, application notes, standards, forums and Reddit.
- I read titles, descriptions and search excerpts. I did not install or run the projects below, and did not read their code.

## What a complete amplifier still needs

| Block | State here | Chart or table it should have |
|---|---|---|
| Input selector | not designed | crosstalk against frequency |
| Preamp, tone, volume, loudness (V-SHUNT) | simulated | response, control curves, volume law, square waves, phase, impedance, tolerance (in the manual) |
| Power stage (LA4440 booster) | DC bias only; T1 and T2 ratios unknown | THD+N against power and frequency, response into load, clipping point, damping factor |
| Power supply | not designed | ripple against load current, voltage against load, inrush |
| Speaker protection and turn-on delay | not designed | DC trip level and time |
| Heatsink | not calculated | dissipation against output power, temperature against time |
| Wiring and grounding | not designed | wiring diagram, ground map |
| Chassis and safety | not designed | earth bonding and fuse table |

## Charts to publish, and how to get them
Texas Instruments application note [SLYT135](https://www.ti.com/lit/an/slyt135/slyt135.pdf) lists the usual set: THD+N against output power and against frequency, gain and phase, crosstalk and noise. It uses an 80 kHz measuring bandwidth for class AB. State load, level and bandwidth on every graph. [SoundStage](https://www.soundstagenetwork.com/measurements/test_amplifiers.htm) also plots damping factor against frequency.

| Chart | Can simulation give it? | On a built unit |
|---|---|---|
| Response, phase, impedance, tone and volume curves | yes, done for the preamp | sweep with [REW](https://www.roomeqwizard.com/) and a sound card, loopback calibrated |
| Square waves | yes, done; no slew limit in the model | oscilloscope |
| THD+N against power and frequency | not credibly with these models | sound card or audio analyser, dummy load, attenuator |
| Noise | resistor and op-amp estimate only (`calc.py`) | analyser with A weighting |
| Crosstalk, ripple rejection | needs a PCB and supply model | analyser |
| LA4440 alone: THD, power, dissipation | no IC model here | the [datasheet](https://www.mouser.com/datasheet/2/308/LA4440_D-1545313.pdf) has these graphs; they apply to its test circuit, not to this booster |

A forum caution for sound-card testing: a bridged (two-wire) output has no grounded side, so clipping one lead to the sound-card ground can short the amplifier. Measure differentially or confirm that the output is ground-referred ([Parts Express thread](https://techtalk.parts-express.com/forum/tech-talk-forum/1381828-basic-diy-amplifier-measurements)). Use a divider so that the input cannot be overdriven.

## Design numbers to use
- Class B on split ±Vcc into a resistive load: worst dissipation per output device is Vcc²/(π²·RL). Speakers are not resistive, so add margin ([ESP heatsink article](https://sound-au.com/articles/heatsink-amp.htm)).
- Reservoir capacitor, full-wave: C ≈ I / (2·f·Vripple).
- Bias of an emitter follower output stage: the Oliver condition is about 13 to 26 mV across each emitter resistor ([hifisonix](https://hifisonix.com/articles/cross-over-distortion/)). With 0.22 Ω that is about 60 to 120 mA. Rev B is set to 20 mA (4.4 mV) to limit idle heat, so expect more crossover distortion than with a higher current. The rule is for direct-coupled stages and has not been tested on this transformer stage. Raise the current only after measuring the heatsink temperature.
- Toshiba gives 2SC5200 safe-area curves at a 25 °C case; they must be derated when hot. Fakes are common.
- Soft start: [neurochrome guide](https://neurochrome.com/pages/the-ultimate-guide-to-soft-start-design). DC protection and turn-on delay: the uPC1237 is the usual small IC.
- Reddit builders report fake parts, hum from wiring near the transformer, and ground loops ([1](https://www.reddit.com/r/diyaudio/comments/1rcmrl3), [2](https://www.reddit.com/r/diyaudio/comments/1l0x2g0)).

## Earlier statements checked

| Statement | Result |
|---|---|
| NE5532 swings about 13 to 14 V on ±15 V | Corrected: 26 V peak to peak typical at 600 Ω, so about ±13 V ([TI data](https://static.chipdip.ru/lib/550/DOC001550711.pdf)). The model used here allows about ±13.7 V. |
| Rev B overload case (2 V RMS, 50 Hz, bass and volume maximum) | 13.7 V peak in simulation. A real NE5532 would clip. |
| LA4440: 6 W per channel and 19 W bridge at 13.2 V, 4 Ω, THD 10 %; gain 51.5 dB; THD 0.1 % at 1 W | Confirmed from the datasheet excerpt. |
| NE5532 noise 5 nV/√Hz, slew rate 9 V/µs | Confirmed (typical values). |
| Volume table in the manual | It left out 50 % and 100 %, two of the datasheet's claim points. Fixed and charted. |

## Projects worth using
Check the licence before copying anything. "None stated" means no permission to reuse.

### Measuring and charting
| Project | Stars | Licence | Last push | Use here |
|---|---|---|---|---|
| [kfrlib/dspplot](https://github.com/kfrlib/dspplot) | 18 | MIT | 2022-03-05 | Impulse, frequency and phase plots |
| [ericsmacedo/harm-analysis](https://github.com/ericsmacedo/harm-analysis) | 2 | MIT | 2026-11-27 | THD, SNR, SINAD and THD+N from recorded samples |
| [F33RNI/SonicEval](https://github.com/F33RNI/SonicEval) | 18 | AGPL-3.0 | 2023-04-07 | Audio measurement program; design reference only (AGPL) |
| [ismal/HandyAudioAnalyzer](https://github.com/ismal/HandyAudioAnalyzer) | 1 | MIT | 2026-12-23 | Oscilloscope, Bode plot and THD from a sound card |
| [yu2924/BodeAnalyzer](https://github.com/yu2924/BodeAnalyzer) | 4 | CC0-1.0 | 2024-11-16 | Frequency response analyser for audio |
| [avtools-io/itu-r-468-weighting](https://github.com/avtools-io/itu-r-468-weighting) | 7 | MIT | 2026-12-22 | ITU-R 468 noise weighting |
| [GarageDeveloper/qa40x-rs](https://github.com/GarageDeveloper/qa40x-rs) | 2 | Apache-2.0 | 2026-12-07 | Control program for the QA402/QA403 analyser |
| [elechou/PlotRedox](https://github.com/elechou/PlotRedox) | 2 | MIT | 2026-05-18 | Read numbers off a datasheet graph, e.g. the LA4440 curves |
| [lentee3104/PlotSnap](https://github.com/lentee3104/PlotSnap) | 1 | MIT | 2026-12-23 | Same job, with log axes |

### Simulation and formulas
| Project | Stars | Licence | Last push | Use here |
|---|---|---|---|---|
| [nunobrum/spicelib](https://github.com/nunobrum/spicelib) | 151 | GPL-3.0 | 2026-12-22 | Run and read SPICE, parameter sweeps |
| [PySpice-org/PySpice](https://github.com/PySpice-org/PySpice) | 901 | GPL-3.0 | 2026-09-03 | Drive ngspice from Python |
| [qnzy/ngplot](https://github.com/qnzy/ngplot) | 1 | none stated | 2026-02-14 | Plot ngspice raw files |
| [mph-/lcapy](https://github.com/mph-/lcapy) | 306 | LGPL-2.1 | 2026-12-23 | Symbolic transfer functions, to check tone and loudness formulas |
| [cdelker/schemdraw](https://github.com/cdelker/schemdraw) | 298 | MIT | 2026-11-29 | Simple drawings for block and formula pages |

### Manual content other than schematics
| Project | Stars | Licence | Last push | Use here |
|---|---|---|---|---|
| [wireviz/WireViz](https://github.com/wireviz/WireViz) | 5381 | GPL-3.0 | 2026-10-25 | Wiring and harness diagrams from text: jacks, pots, switches, supply |
| [openscopeproject/InteractiveHtmlBom](https://github.com/openscopeproject/InteractiveHtmlBom) | 4726 | MIT | 2026-12-20 | Clickable part-placement page; needs a PCB layout first |
| [alphaseneca/kiforge](https://github.com/alphaseneca/kiforge) | 9 | MIT | 2026-10-22 | Documents from a KiCad project; needs KiCad files |
| [PetteriAimonen/latex-datasheet-template](https://github.com/PetteriAimonen/latex-datasheet-template) | 90 | LPPL-1.3c | 2020-12-16 | Datasheet layout reference |

### Amplifier builds to study
| Project | Stars | Licence | Last push | Use here |
|---|---|---|---|---|
| [muvox-io/muVox](https://github.com/muvox-io/muVox) | 86 | other, check | 2023-03-02 | Open-hardware audio amplifier |
| [ohdsp/AmpOne](https://github.com/ohdsp/AmpOne) | 27 | none stated | 2017-02-19 | Class D board with DSP (old) |
| [FutureSharks/preamp-two](https://github.com/FutureSharks/preamp-two) | 48 | GPL-3.0 | 2022-11-20 | Digitally controlled hi-fi preamplifier |
| [Erriez/DualTDA7293PowerAmplifier](https://github.com/Erriez/DualTDA7293PowerAmplifier) | 7 | MIT | 2026-01-04 | Dual 30 W chip amplifier with build files |
| [nradulovic/hw_minima](https://github.com/nradulovic/hw_minima) | 9 | none stated | 2023-09-26 | LM1875 power amplifier, KiCad |
| [hapasternack/hpa1](https://github.com/hapasternack/hpa1) | 1 | none stated | 2026-03-09 | Headphone amplifier on Self's 'blameless' layout |
| [HEnquist/camilladsp](https://github.com/HEnquist/camilladsp) | 1153 | GPL-3.0 | 2026-12-22 | Digital filters and loudness if a DSP front end is ever wanted |

I found no useful repository for Vbe-multiplier bias, star grounding, safe-operating-area plots or ripple calculators. Forum articles and application notes were better for those.

## Suggested order
1. Fix the T1 and T2 data (turns ratios, resistance, power rating). Without them the booster's output power cannot be stated.
2. Design the power supply and protection, then add their charts.
3. Build one channel and measure it on a dummy load; replace simulated charts with measured ones.
