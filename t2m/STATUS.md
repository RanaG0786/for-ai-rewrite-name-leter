# Status

## M0: done. M1: done
M1 tiny tasks: values (D2, G5), checker (D1, D3, X1), SPICE and simulation (G1, G2, D4), drawing,
short manual, command line (A1), web page, requirement tracker, self-review.

## Works (proof)
- `npm run trace`: D1–D4, A1, X1, G1, G2, G5 all pass; 24 tests in total.
- `npm run e2e`: both examples in a real browser at 1300 and 390 px.
- Live page: https://ranag0786.github.io/for-ai-rewrite-name-leter/

## Missing or weak
- No typing in plain words (M6). Circuits are JSON files.
- Only R, C, L, sources and connectors. No diodes, transistors or ICs yet (symbols are M2).
- No mistake finder (M3). No charts (M4). The manual is short, not the full one (M5).
- Drawing redone as a normal schematic with a read-back check (M2 started). Still to do for M2: other
  symbols, elkjs or a better layout for large circuits, measured text boxes (W5), viewer (V1–V4).
- The simulator worker is 24 MB: slow on first use on a phone. Fix by M7.
- Nothing is bench verified.

## Next step
M2: all symbols, elkjs layout, round-trip check, viewer (W1–W7, V1–V4, X3, G8, G12). It is large:
split it into tiny tasks here first.

## Use
    cd t2m && npm ci && npm run dev
    node cli/t2m.ts check examples/divider.json
