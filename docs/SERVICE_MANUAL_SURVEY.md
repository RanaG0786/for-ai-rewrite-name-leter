# Service manual and datasheet survey

Date: 24 December 2026. The goal was to look at many manuals and datasheets and find what this
amplifier project is missing.

## What was actually opened

| How | Count | What it means |
|---|---|---|
| PDFs opened and searched by script | 6,705 unique files, 280,453 pages in total | Text of up to 60 pages of each file was searched with patterns |
| of which had readable text | 5,881 | The rest are scans or drawings |
| of which are audio-relevant semiconductors | 1,148 | power transistors, small transistors, op-amps, audio ICs |
| Guitar and bass amplifier schematics (in the 6,705) | 647 | Drawings; not read one by one |
| Service manuals read by eye | a handful, listed below | |

A script searching a file is not the same as an engineer reading it. Nobody read 6,705 documents.
The counts below come from pattern matching, so treat them as approximate: a part can be sorted into
the wrong group, and a missing phrase does not prove that the data is missing.

Files came from ten public GitHub collections (`tool_tests/survey/index.csv` lists every file with
its source). The PDFs themselves are **not** copied into this repository: most are copyrighted.
The script is `tool_tests/survey/survey.py`.

## Service manuals read

| Manual | What was read | Main things learned |
|---|---|---|
| [Yamaha AX-496 / AX-396](https://www.deepsonic.ch/deep/docs_manuals/yamaha_ax-496_ax-396_service_manual.pdf) | specifications, adjustments, block diagram, microcontroller pins | Idle current is checked as 0.1–10 mV across the emitter resistors. A microcontroller watches DC, overload and supply faults and drives the speaker relay and a mute. |
| [Sony TA-FE370 / FE570](https://audiocircuit.dk/downloads/sony/Sony-TAFE370-int-sm.pdf) | specifications, contents, parts list | Specifies damping factor 80 and S/N 105 dB (line), 80 dB (phono). Separate fused boards, motor volume, source-direct switch. |
| Yamaha THR5 / THR10 | parsed in full | A built-in self-test procedure with pass limits. |
| Generalmusic LEM Energy 2 | test and adjustment procedure | Bring the supply up on a variac; check clipping is symmetric; short the output briefly and check the limiter; adjust bias warm; check the fan and thermal trip. |
| Yamaha A-S501 | search excerpts only; the file could not be downloaded | Flashing-LED fault codes for supply, over-current, DC and temperature protection. |

## What shipping amplifiers have that this project did not

| Item | Seen in | State now |
|---|---|---|
| Output inductor with resistor, so cables and speakers cannot upset the amplifier | common power-amplifier practice | **Added** in the 50 W Rev B. Overshoot at the amplifier output with 2.2 µF fell from about 90 % to about 10 % (re-checked 23 Dec 2026). The speaker terminals still ring with such a pure capacitor, about 105 %, because the inductor resonates with it; a larger inductor makes that worse. |
| Current limiting | LEM, Yamaha protection | **Added** in Rev B. Shorted-output peak fell from 49 A to 10 A (simulated). |
| Speaker relay: turn-on delay and DC fault | Yamaha, LEM | Exists as a simulated block. No schematic drawing or board. |
| Over-temperature cut-out and fan control | LEM, Yamaha | **Missing.** |
| Supply-voltage fault detection and fault indicator | Yamaha | **Missing.** |
| Mute during switching | Yamaha | **Missing.** |
| Mains fuse, soft start, standby supply, voltage selector | Yamaha, Sony, LEM | **Missing.** Mains wiring needs a qualified person. |
| Input selector, balance, source direct, record out, headphone output | Yamaha, Sony | **Missing.** |
| Phono input (RIAA) | Yamaha, Sony | Exists as a simulated block, within 0.33 dB of the curve. |
| Published specifications: damping factor, residual noise, power bandwidth, power at 10 % THD, intermodulation | Yamaha, Sony | **Added** as the lab's "Spec sheet" tab. |
| Idle-current test points and limits | Yamaha | **Missing** from the drawings. The lab gives the simulated value. |
| Block diagram, level diagram, fault-finding chart, wiring diagram | Yamaha, Sony | **Missing** for the whole system. |
| Mains leakage and insulation test after repair | Yamaha | **Missing.** Cannot be simulated. |
| Channel separation | Yamaha, Sony | Cannot be judged without a board layout. |

## How the project's simulated figures compare

These compare a **simulation with no layout, hum or real parts** against **measured, guaranteed**
figures, so ours should be expected to look better than a built unit.

| Figure | Yamaha AX-396 (published) | Sony TA-FE370 (published) | This project (simulated) |
|---|---|---|---|
| Rated power, 8 Ω | 60 W + 60 W at 0.019 % | 70 W + 70 W at 4 Ω | about 62 W one channel at 0.1 % |
| Damping factor, 8 Ω | 240 | 80 | about 780 (no wiring or relay) |
| Residual noise, A-weighted | 35 µV | — | 20 µV (power stage only) |
| Line S/N | 110 dB | 105 dB | 121 dB (power stage only) |
| Phono S/N | 88 dB | 80 dB | 84 dB (phono stage only) |
| Tone control range | ±10 dB | — | about ±9 dB (Rev C) |

## What the datasheets show

Share of readable files in each group whose text mentions the item:

| Item | Power transistors (647) | Op-amps (242) | Audio power ICs (32) |
|---|---|---|---|
| Absolute maximum ratings | 78 % | 93 % | 78 % |
| Derating or thermal resistance | 83 % | 68 % | 88 % |
| Safe operating area | 46 % | 2 % | 19 % |
| Distortion figures | 1 % | 51 % | 72 % |
| Stability, Zobel or compensation | 10 % | 71 % | 38 % |
| Muting or turn-on thump | 1 % | 0 % | 44 % |
| Short-circuit or thermal protection | 12 % | 14 % | 53 % |

Lessons used or still to use:

* Check every output transistor against its safe operating area **hot**, not only at 25 °C. The lab
  currently draws only the flat 25 °C limit.
* Amplifier ICs specify muting and protection behaviour. The LA4440 booster work has no mute.
* Fewer than half of the power-transistor files mention safe operating area, so choose output
  transistors from data sheets that publish the curve.

## A Yamaha service manual, read page by page in part (THR10/THR5, 64 pages)

From `tardate/Datasheets` on GitHub (contents and pages 9, 27–34 and 64 looked at, not every page). It has
specifications, panel layouts, a wiring diagram, a block diagram with stage gains, disassembly steps,
pattern drawings, firmware update, a numbered production test with input voltages, parts lists, and circuit
sheets with a grid (A–L, 1–9) and cross-references between sheets; safety parts carry a warning mark.

Taken from it: a **safety-critical parts** page and a **final test record** in our amplifier, phono, supply
and protection manuals. Also taken: grid references on every circuit sheet, with the square of each part in the parts list. Not taken yet: cross-references between sheets, wiring
diagram between boards. Disassembly and board patterns cannot be done: there is no enclosure or board.
