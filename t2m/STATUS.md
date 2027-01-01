# Status

## M0: done. M1: done. M2: partly done
M1 tiny tasks: values (D2, G5), checker (D1, D3, X1), SPICE and simulation (G1, G2, D4), drawing,
short manual, command line (A1), web page, requirement tracker, self-review.

## Works (proof)
- `npm test`: 67 tests. 21 hand-calculated circuits in `tests/circuits/`.
- Parts: R, C, L, sources, connectors, diode, zener, LED, NPN, PNP, N and P MOSFET.
- Drawing: textbook transistor stages, supply bars, rows that wrap to the screen width. 2000 random
  circuits pass the read-back check with no text on text or wires and no part lying on another.
- Chips (M2 step 1): drawn from their own pin table with real pin numbers; `examples/ne555.json`
  (gates G8 and G12 pass). A chip circuit is NOT RUN in the simulator.
- M2 step 2: parts on a chip's side pins are wired to it (chains of up to 3 to ground or supply, or one
  part between two pins on the same side). Everything else is joined by net names.
- Reviewed by screenshot (`screenshots/step2-review.png`): fixed a floating net name in the bridge
  circuits, the looping resistor on the NE555, and the amplifier output dropping to a second row.
- The drawing is no longer cut to the screen width. The viewer starts at a readable size, with drag,
  pinch, "Whole circuit" and full screen (`src/app/Viewer.tsx`). Pinch is not tested on a real phone.
- 2000 random chip circuits pass the same read-back and overlap checks as the others.
- Goals: DC voltage, low/high-pass corner, both edges of a band-pass.
- Manual: short, with basic safety notes and a simulated open/short fault table.
- Plain words: the page builds a prompt for any chatbot and checks the answer (T1).
- `npm run e2e`: real browser at 1300 and 390 px.
- Live page: https://ranag0786.github.io/for-ai-rewrite-name-leter/

- New parts: op-amp, potentiometer, switch, fuse, drawn and simulated. Symbol shapes adapted from
  chris-pikul/electronic-symbols (MIT, see THIRD_PARTY.md). Examples `opamp-gain`, `tone-control`
  (`screenshots/opamp-rows.png`).
- Op-amp circuits are drawn in rows (`src/core/stage.ts` places, `src/core/route.ts` wires): input
  straight into the op-amp, feedback beside it, every other path in its own row. Where rows would collide,
  and for pot circuits without an op-amp, elkjs places the parts instead.

- Circuits without an op-amp are now wired completely: battery on the left, one supply line on top, one
  ground line below, no joining by net name (`screenshots/all-wired.png`). Multi-sheet, multi-board,
  connector and over-30-part circuits keep the older drawing with supply and ground symbols.

- Every drawing is finished as a sheet (`src/core/sheet.ts`): border with grid zones, title block, sans
  lettering, bold part names, thin wires, zigzag resistors.

## Missing or weak
- No transformers, relays, JFETs or bridge symbols. Chips other than op-amps have no simulation model.
- The op-amp model is ideal. Large or unusual op-amp circuits may fall back to the less tidy elkjs drawing.
- Diode and transistor simulation uses textbook models only, and only when the file allows it.
- Fault table does not cover transistor faults; skipped above 40 parts.
- Mistake finder (M3): only the rating checks (resistor power, capacitor voltage, LED current limit, with
  potentiometers at their ends), on
  steady DC. No connection, polarity or design checks yet. Transistors, diodes, coils, fuses, sources and
  potentiometers are not rating-checked. No charts (M4) or full manual (M5).
- Three placers: our own, op-amp rows, and elkjs as the fallback. Text boxes are estimated, not measured (W5). Viewer V1-V4 is partial.
- The chatbot prompt has not been tried against real chatbots.
- The simulator worker is 24 MB: slow on first use on a phone.
- Nothing is bench verified.

## Next step
Rest of M2, in order: other W1 symbols (transformer, relay, JFET, bridge, ...) with W2 tests; W5 measured text;
W7 500 random circuits with all parts; viewer (V1-V4). Graphs belong to M4.

## Use
    cd t2m && npm ci && npm run dev
    node cli/t2m.ts check examples/divider.json
