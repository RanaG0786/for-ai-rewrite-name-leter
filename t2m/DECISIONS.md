# Decisions

- The app lives in `t2m/`; the older app in this repository is reference only.
- All work stays on the one session branch (`arena/80825fcf-for-ai-rewrite-name-leter`), with no
  separate branch or pull request per milestone.
- Versions are pinned exactly.
- elkjs: licence EPL-2.0. Its output carries an internal `$H` counter that changes between runs;
  remove it before saving or comparing (needed for D4).
- ngspice `getError()` also returns harmless lines starting "Note:". M1 must not treat those as
  failures. A run that cannot finish throws instead.
- Drawing (first M2 piece): signal line left to right, ground symbols, our own layout, not elkjs yet.
- M1 part types: resistor, capacitor, inductor, voltage and current source, connector. Others are rejected.
- Before simulating, refuse loops of sources and coils, and nets with no DC path to ground: ngspice
  can print a meaningless number for these.
- The command line runs on Node's built-in TypeScript support, so imports end in `.ts`.
- Vitest 5 writes its JSON report to a file; `npm run trace` reads that file.
- The finished SVG is read back (src/core/roundtrip.ts); a drawing that differs from the circuit is not exported.

## Layout and models (drawing rewrite 2)
- Own layout kept instead of elkjs: textbook placement (collector resistor above, emitter parts below,
  supply bars) is easier to state as rules than to get from a general graph layout. Equal net names mean
  joined, and the read-back check confirms it.
- Wired drawings are never wrapped into rows, on any screen (owner approved, 23 Dec 2026). Signals stay left to right; a narrow screen shows the whole sheet small and the reader zooms. The screen and the downloaded files use the same drawing. This replaces the earlier rule that the screen drawing was laid out for the screen width.
- Semiconductors are simulated only with `"model": "generic"` written in the file, and are labelled.

- Chips are type `ic` with a `pin_table` (number to name) in the circuit file. Box side comes from the pin
  name (supply top, ground bottom, OUT right, rest left); it only places pins, never changes connections.

- Placement stays automatic (owner, 23 Dec 2026). Known shapes get their own rule: bridges and series strings from a supply are drawn as upright columns (`src/core/columns.ts`). Other circuits use the general placer.
- Op-amp circuits are drawn in rows, following the owner's tone-control reference (`src/core/stage.ts`, own router `route.ts`), because elkjs scattered the parts; elkjs is the fallback for those and for pot circuits. The op-amp model is ideal (very high gain, limited by its supplies, no bandwidth limit).
- Owner saw the drawings as "in pieces". Non-op-amp circuits keep the hand-written placement but are wired by `route.ts` with real supply and ground lines (`wired()` in `flow.ts`), checked by reading the drawing back. Op-amp circuits keep supply and ground symbols, as in the owner's reference.
- A drawing that does not read back as the circuit raises `DrawingError` (also in `drawAny` for the elkjs fallback). The screen lists every reason; nothing is exported. Tested by damaging elkjs's output (`tests/blocked.test.ts`).
- Moved parts are kept in a layout file (`{"positions":[{"ref","x","y"}]}`, part centre in drawing pixels, rounded to 5; an optional "turn" of 90, 180 or 270), never in the circuit file. Unmoved parts keep their automatic place and turn; all wires are redone by `route.ts` and read back with `checkDrawing`. One board and one sheet only; chips and connectors cannot be turned.
- A dot is required where three or more things meet: ways a wire leaves, a part's own lead, a ground symbol. `checkDrawing` fails on a missing dot and on a dot where wires only cross. The drawing code places dots with its own function.
- Pin leads that would touch another net's are shortened to 5 px; if they still touch, wiring fails. A crossing within 15 px of a pin costs 300 in the router (avoided, not forbidden). elkjs's own wires are not covered by that cost.
- Every push to the branch runs test, build, deploy, then a check of the published page. The build writes the commit and date into the page and into `version.json`; the page compares them and offers a reload, never reloading by itself. Typed text is kept in browser storage.
- Taps are worked out from the finished SVG (`netShapes`, sharing the reader `checkDrawing` uses) and the parts' boxes. A problem with no drawing to show (an error stops drawing) selects its place in the circuit text instead. The highlight is a layer over the drawing; the drawing file itself is not changed.
- So a wired drawing takes its places from a layout without row breaks, whatever width is asked for. Rows remain only in the fallback that is not fully wired and joins pieces by net names.
- Dragging a part (finger or mouse) redraws on release, through the same reroute-and-check path as the layout file; nothing is simulated again. A spot that cannot be drawn is refused with the reason. Several boards or sheets and connectors cannot be moved yet.
- Moves and turns are saved in the browser under the circuit's title (two circuits with one title share them; renaming loses them). Only parts the user touched are saved, each with its type; the rest are placed automatically, so an edit can put one on a saved part, which is then reported and the automatic drawing shown. Places of parts that are removed wait for their return; "Reset" forgets all of that title. Undo history is not kept through a reload.
- A net's name is not printed over other words; where there is no clear stretch of wire it is left out.
