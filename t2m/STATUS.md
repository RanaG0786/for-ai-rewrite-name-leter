# Status

## M0: done. M1: done. M2: partly done
M1 tiny tasks: values (D2, G5), checker (D1, D3, X1), SPICE and simulation (G1, G2, D4), drawing,
short manual, command line (A1), web page, requirement tracker, self-review.

## Works (proof)
- `npm test`: 60 tests. 21 hand-calculated circuits in `tests/circuits/`.
- Parts: R, C, L, sources, connectors, diode, zener, LED, NPN, PNP, N and P MOSFET.
- Drawing: textbook transistor stages, supply bars, rows that wrap to the screen width. 2000 random
  circuits pass the read-back check with no text on text or wires and no part lying on another.
- Goals: DC voltage, low/high-pass corner, both edges of a band-pass.
- Manual: short, with basic safety notes and a simulated open/short fault table.
- Plain words: the page builds a prompt for any chatbot and checks the answer (T1).
- `npm run e2e`: real browser at 1300 and 390 px.
- Live page: https://ranag0786.github.io/for-ai-rewrite-name-leter/

## Missing or weak
- No ICs, op-amps, transformers, switches, relays or fuses. No pin-table symbols (X3).
- Diode and transistor simulation uses textbook models only, and only when the file allows it.
- Fault table does not cover transistor faults; skipped above 40 parts.
- No mistake finder (M3), charts (M4) or full manual (M5).
- Layout is our own, not elkjs. Text boxes are estimated, not measured (W5). Viewer V1-V4 is partial.
- The chatbot prompt has not been tried against real chatbots.
- The simulator worker is 24 MB: slow on first use on a phone.
- Nothing is bench verified.

## Next step
Rest of M2: op-amp and IC symbols from pin tables (W1, X3, G12), measured text (W5), G8, viewer (V1-V4).

## Use
    cd t2m && npm ci && npm run dev
    node cli/t2m.ts check examples/divider.json
