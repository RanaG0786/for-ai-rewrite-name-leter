# Help wanted: automatic placement of parts on a schematic

**Goal:** give a program only a list of parts and connections, and get a drawing that looks like a
service manual. Nobody writes positions, not a person and not an AI.

- Project: https://github.com/RanaG0786/for-ai-rewrite-name-leter (branch `arena/80825fcf-for-ai-rewrite-name-leter`, folder `t2m/`)
- Live app: https://ranag0786.github.io/for-ai-rewrite-name-leter/
- Language: TypeScript. Placement: `src/core/stage.ts`, `src/core/flow.ts` (elkjs is the fallback). Wire router: `src/core/route.ts`.

## The problem

Small circuits draw well. Larger ones do not: the wires are correct, but the parts are in poor places.

The same 30-odd part preamp (`problem/vshunt-circuit.json`):

### Automatic (this app today)
![automatic](problem/automatic.png)

### Positions written into the file (`text2circuit/`, the older tool in this repository)
![hand positions](problem/hand-positions.png)

`text2circuit` does **not** place parts by itself. Each part's position is written in the input
(`"at": [x, y]`). The tool draws the wires and labels and checks the result.

## What the automatic drawing gets wrong
1. It does not see the stages (input buffer, tone, loudness, output gain) or keep each together.
2. The signal does not run along one straight line from left to right.
3. Matching branches (bass and treble) are not drawn as a mirrored pair.
4. Wires loop around parts, and much of the sheet is empty.
5. Supplies and signal source sit far off in a corner.

## Also open
- Circuits over 30 parts, or with connectors or several boards or sheets, do not get the fully wired style.
- There are three separate placers (own stage placer, op-amp rows, elkjs).

## Tried
- A general graph layout library (elkjs): owner rejected the drawings.
- Own column and row placement with our own router: good on small circuits only.
- Five other tools on three circuits (2026-12-23, judged by eye, `tool_tests/similar/REPORT.md`):
  none reached a service-manual layout on the larger ones.

## Not tried yet
- An AI writes a plan **without coordinates** (stages, main signal chain, feedback, side branches) and
  code turns the plan into positions. See `docs/SIMILAR_PROJECTS.md`.
- Recognising known blocks (buffer, tone control, gain stage) and using a drawing pattern for each.

## Question for a helper
How would you compute part positions from the netlist alone so that the first picture looks like the second?
