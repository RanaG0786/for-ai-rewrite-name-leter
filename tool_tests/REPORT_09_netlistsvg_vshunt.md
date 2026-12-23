# Tool 9: `nturley/netlistsvg` — full V-SHUNT preamp (31 components)

- **Repo:** https://github.com/nturley/netlistsvg
- **Type:** Node.js CLI (MIT), Yosys JSON netlist → SVG (ELK auto-layout), analog skin
- **Tested:** 2026-12-23 — same install as REPORT_03 (`netlistsvg` v1.0.2, global npm)
- **Scope of this test:** the *complete* V-SHUNT left-channel netlist (31 components,
  23 nets) from `sources/examples/vshunt_preamp_left.py` — the previous V-SHUNT
  JSON in this folder was a simplified 10-cell subset.

## Command

```bash
python tool_tests/netlistsvg/gen_vshunt_full.py
# = netlistsvg vshunt_full.json -o vshunt_full.svg --skin analog_right.svg
#   + label post-process + tool_tests/verify_netlistsvg.py vshunt_full.svg vshunt_full.json
```

## Input

`vshunt_full.json` — generated directly from the authoritative netlist
(no hand transcription): 30 cells + 2 ports, 23 nets.

| netlist kind | skin type | symbol |
|---|---|---|
| 14 resistors | `r_v` | zigzag resistor |
| 8 capacitors | `c_v` | capacitor |
| 3 op-amps (U1a/U1b/U2a) | `op` | op-amp triangle |
| 3 potentiometers (VR1–VR3) | `generic` | **box** (skin has no pot symbol) |
| switch SW1 | `generic` | **box** (skin has no switch symbol) |
| GND net | `gnd` | ground symbol (rendering marker on the real GND net) |
| L_IN / L_OUT | module ports | input/output glyphs |

Op-amp VCC/VEE pins are left **unconnected on purpose**: the netlist has no
power sheet (ISSUE_LEDGER #6) — nothing was invented to feed them.

## Findings (honest)

1. **No ERC.** netlistsvg draws what it is given; electrical checking comes
   from our own `verify_netlistsvg.py`, not the tool.
2. **Generic-box labels:** the skin binds `generic`/`opamp` text to the cell
   *key* only, so boxes came out labelled "generic" and op-amps lost their
   value. `attributes.ref`/`attributes.value` are honoured by `r_v`/`c_v` but
   ignored for `generic`/`opamp`. Worked around with a documented
   post-process step in `gen_vshunt_full.py` (per-cell-id text replacement).
3. **Layout direction is baked into the skin** (`elk.direction="DOWN"`),
   rendering this netlist as a 1600×4315 column. Fix: a *copy* of the skin
   with `direction="RIGHT"` (`analog_right.svg`, stock skin untouched) →
   847×1019.
4. **Auto-layout quality:** correct but utilitarian — long orthogonal routes,
   no stage grouping. For a hand-arranged schematic, see
   `outputs/rev_4/my_layout.*` (schemdraw, this session's fresh redraw).

## Verification (actual output)

- `verify_netlistsvg.py`: **3/3 PASS**
  - check1: no cluster mixes wire net classes
  - check2: no cluster mixes netlist nets
  - check3: every netlist net = one cluster
  - stats: 149 wire segments, 47 junctions, 30 cells, 54 pins mapped
- Content audit: **PASS** — all 31 refdes (ports as L_IN/L_OUT) + all values
  (47kΩ…4.7µF, NE5532, B50K) present as `<text>` nodes.
- PNG QA (`schematic_generator.qa.check_png`): **ok=True**, corners white,
  ink_ratio 0.037 (1500×1805, non-blank).
- **Visual inspection performed** (`vshunt_full_view.jpg`): all stages,
  boxes, ports and junction dots render; L_OUT glyph sits at the image edge
  (slight crowding, not clipped).

## Verdict

**PASS** — exact-topology rendering of the full V-SHUNT netlist with
independent geometric proof (3/3). Caveats: no ERC in-tool, generic boxes
for pots/switch, auto-layout aesthetics.

## Files

- `vshunt_full.json` / `vshunt_full.svg` / `vshunt_full.png` / `vshunt_full_view.jpg`
- `gen_vshunt_full.py` (generator + label fix + verification runner)
- `analog_right.svg` (skin copy, ELK direction RIGHT)
