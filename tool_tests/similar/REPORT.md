# Five schematic tools on our three circuits (2026-12-23)

Same netlists for every tool, generated from `text2circuit/specs` by `gen.py`. No hand placement
given to any tool. Rerun: `tool_tests/similar/run.sh`, then `compare.py` with `text2circuit/.venv`.
Pictures: `compare_la4440.png`, `compare_vshunt.png`, `compare_led_indicator.png`.
Judgements are by eye at overview size. Only Weave's connectivity was verified (its own checker);
the other four drawings were not checked wire by wire.

| Tool | Small (LED) | LA4440 (18 parts) | V-SHUNT (34 parts) |
|---|---|---|---|
| SKiDL 3.1.0 | Good, one needless loop | Best of the five: real transformers, speaker; halves not mirrored, labels collide at BIAS | Scattered; mostly name tags instead of wires |
| netlistsvg | Readable | Signal flow partly visible; transformers and speaker are boxes | Long wires, stages mixed, reads top to bottom |
| NetlistDraw | LED arrows missing, input not marked | Tangle of long wires; boxes for unknown parts | Very wide, not usable |
| tscircuit | Disconnected-looking name tags | Fragments joined by name | Fragments joined by name |
| Weave | Boxes (its debug renderer, not LTspice) | Boxes; flow visible | Boxes; wires overlap |

For all of them on the larger circuits: none reaches a service-manual layout from a netlist alone.

## Fairness limits

- netlistsvg's analog skin has no potentiometer, switch, speaker or centre-tap transformer.
- My NetlistDraw/Weave input is SPICE, where transformer, pot, switch and IC are anonymous blocks,
  and the input/output connectors are left out.
- Weave was drawn with its `render_diff.js`; opening its `.asc` in LTspice would show real symbols.
- SKiDL used KiCad symbols from a GitHub copy of the KiCad library (`bdebyl/kicad-symbols`).
- Default settings; only netlistsvg's direction was changed (left to right).

## Not run

- lcapy: installs, but drawing stops with `pdflatex is not installed`.
- circuit-synth: installs; writes KiCad files, and there is no KiCad here to draw them.
- atopile: installs; no schematic output found in its documentation.
- SchGen, CircuitLM: need a hosted or downloaded AI model; no key or model access here.
- AMSchem: paper only; no code found in a GitHub search.

## What to copy (ideas; no code copied yet)

1. **Real symbol libraries** (SKiDL): read KiCad symbols instead of drawing each by hand.
   Check the library licence first.
2. **Automatic first placement** (netlistsvg, Weave): a layered left-to-right engine, `elkjs`.
3. **Special placement rules** for feedback, shunt and divider parts (Weave).
4. **Retry ladder** (Weave): if a layout fails the checks, try a simpler one.
5. **Name tags for far connections** (SKiDL, tscircuit): use rarely, never inside one stage.
6. **Layout templates** (tscircuit's `schematic-corpus` and `matchpack` packages): store our approved
   blocks (tone control, push-pull half, op-amp stage) and place matching parts the same way.
