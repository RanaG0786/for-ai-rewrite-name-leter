# Tool 1: `kosys0224-spec/circuitmark`

- **Repo:** https://github.com/kosys0224-spec/circuitmark
- **Type:** Python CLI (MIT, zero runtime deps), Mermaid-style `.ckt` text → deterministic SVG
- **Tested:** 2026-12-23 in this repo (`tools/circuitmark` clone, installed editable into `.venv`)
- **Version:** circuitmark 0.1.0

## What was run

```bash
circuitmark render tools/circuitmark/examples/*.ckt -o tool_tests/circuitmark/   # 6/6 OK
circuitmark check  tools/circuitmark/examples/*.ckt -W                            # exit 0, 0 warnings
circuitmark check  tool_tests/circuitmark/my_vshunt_test.ckt -W                   # exit 1, 2 warnings (first draft)
circuitmark render tool_tests/circuitmark/my_vshunt_test.ckt -o ...svg            # after fixes: 0 warnings
circuitmark symbols   # element inventory
```

## My own test circuit (V-SHUNT-style inverting preamp)

Written from scratch as `tool_tests/circuitmark/my_vshunt_test.ckt`.

**Round 1:** my draft had (a) floating op-amp `in+` pin and (b) a dangling `Rf` feedback end.
The checker caught **both**, with exact grid coordinates:

```
my_vshunt_test.ckt:10: warning: dangling connection at grid (4, 1)   # U1.in+ floating
my_vshunt_test.ckt:12: warning: dangling connection at grid (8, -2.5) # Rf top end not wired to sum
exit=1 with -W
```

**Round 2 (after fixing):** `ok (1 diagram, 0 warnings)`, exit 0.

## Visual inspection (PNG via resvg)

- `my_vshunt_test.png` — correct topology: Vin→Rin→summing node, Rg to GND, op-amp − input,
  + input grounded, Rf ∥ Cf feedback routed *around* the op-amp, junction dots present,
  all RefDes/values labeled. **One cosmetic defect:** the `Cf` id/value labels are placed on top
  of the `Rf` zigzag (label collision when two feedback elements are stacked).
- `inverting-amp.png`, `npn-switch.png`, `dc-motor.png`, `divider.png`, `rc-lowpass.png`,
  `led-switch.png` — all 6 shipped examples render clean: ANSI zigzag resistors, proper BJT
  (emitter arrow correct), LED arrows, fuse, motor, junction dots, no overlapping strokes.
  (Verified via pixel analysis + crops; full-size preview in this chat intermittently
  displayed stale/cached pixels — file content is correct.)

## Observed quirks / limitations

1. **CLI crash instead of friendly error:** `render <single file> -o <directory>/` raises
   `IsADirectoryError` traceback. `-o` is a *file* for single input, *directory* for multi-input
   (documented in `--help`, but failure mode is an ugly traceback).
2. **No label auto-collision avoidance** — stacked parallel feedback elements can get overlapping text.
3. **Symbol inventory (`circuitmark symbols`):** resistor, capacitor, inductor, diode, LED, zener,
   schottky, battery, DC/AC sources, current source, switch, fuse, lamp, motor, speaker, box (IC),
   NPN, PNP, op-amp, ground, terminal, dot. **No transformer, no MOSFET, no multi-pin IC pins**
   (ICs are `box`) — LA4440 push-pull with output transformer would need a `box` workaround.
4. Feedback must be explicitly routed (`at U1.out / wire up N / Rf ... left / wire to inm`);
   the tool will not auto-route and will honestly show/flag your mistakes.

## Verdict

**PASS for simple→medium schematics.** Best-in-class of the tested batch for
text-format ergonomics + a real ERC (`check -W`). Textbook-clean deterministic SVG.
Not sufficient alone for transformer/MOSFET/multi-pin-IC circuits.
