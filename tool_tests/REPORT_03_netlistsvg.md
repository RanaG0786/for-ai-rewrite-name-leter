# Tool 3: `nturley/netlistsvg`

- **Repo:** https://github.com/nturley/netlistsvg
- **Type:** Node.js CLI (MIT), **Yosys JSON netlist → SVG** using ELK auto-layout; digital `default.svg` + analog `analog.svg` skins
- **Tested:** 2026-12-23 — installed from npm (`npm install -g netlistsvg`, v1.0.2)

## What was run

```bash
netlistsvg input.json [-o out.svg] [--skin skin_file]
# their examples: resistor_divider, common_emitter_full, and, mcu, vcc_and_gnd (analog skin)
#                 mux4 (digital default skin)
# my own: tool_tests/netlistsvg/my_vshunt.json  (V-SHUNT-style op-amp preamp, analog skin)
```

## Skin inventory (`lib/analog.svg`, via `s:type` / `s:alias`)

`resistor_h/v, capacitor_h/v, inductor_h/v, diode (+LED/schottky, h/v), opamp, transistor_npn,
transistor_pnp, **transformer_1p_1s**, voltage_source, current_source, vcc, vee, gnd, xtal,
inputExt, outputExt, generic`
→ **Has a transformer AND op-amp** (neither circuitmark nor circuitgen has a transformer;
circuitgen lacks ground/transformer).

## Geometric verification (adapted `tool_tests/verify_netlistsvg.py`)

Same 3 checks as Tool 2 (wire-class clusters, pin-level clusters, one-cluster-per-net),
parsing netlistsvg's `<line class="net_N">` segments + `s:pid` pins:

| Circuit | wires | junctions | pins mapped | check1 wire shorts | check2 pin shorts | check3 net=1 cluster |
|---|---|---|---|---|---|---|
| `my_vshunt` (mine, op-amp + Rf∥Cf) | 50 | 14 | **20/20** | PASS | PASS | PASS |
| `resistor_divider` (theirs) | 6 | 2 | 6/6 | PASS | PASS | PASS |
| `common_emitter_full` (theirs) | 28 | 9 | 20/20 | PASS | PASS | PASS |

**9/9 checks pass — netlistsvg's ELK routing is electrically consistent with its input netlists.**

## Visual inspection

- `my_vshunt` / zoom crops (`zoom_source.jpg`, `zoom_opamp2.jpg`): op-amp with +/−/OUT,
  VCC/VEE triangles, gnd symbol, vout pentagon, junction dots, **Courier bold refdes labels**
  (`vin, rin, rg, u1, rf, cf, rl`). Feedback routed as a rectangular wrap around the op-amp —
  boxier than circuitgen's router but correct.
- Layout style: one `<line>` per ELK orthogonal segment, crossings allowed (no hop-arcs —
  unlike circuitgen); junction dots only where nets actually join.

## Observed quirks / limitations

1. **Silent generic fallback:** rendering analog JSON **without `--skin analog.svg`** produces
   dumb boxes labeled with the raw cell type (`r_v`) — no error, no warning. Easy to miss.
2. **No ERC / validation at all** — it draws whatever you give it (by design; it's a renderer).
3. **Dev-install broken on modern npm:** `npm install` in the repo fails with a peer-dependency
   conflict (ts-jest/@types/jest) — worked around via the published npm package (prod deps only).
4. **No values on parts** from plain Yosys JSON (empty `value` text); refdes = cell name.
5. Font in output CSS is `"Courier New", monospace` — fine in browsers, but headless rasterizers
   need a mono font installed (found & worked around in this sandbox).
6. Two cells may share an `id` attribute when a port glyph mirrors a cell name
   (e.g. `id="cell_vin"` on both source and inputExt) — invalid HTML id uniqueness, harmless for SVG.

## Verdict

**PASS as a renderer** — 3/3 circuits geometrically verified, ELK layout is clean and correct.
Best suited for **digital/Yosys flows**; analog works with the skin but has no ERC, so pair it
with a checker (or use circuitgen, which has ERC built in). No plain-English input.
