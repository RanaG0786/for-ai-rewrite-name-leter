# Tool 6 (bonus find): `flxkrlv/NetlistDraw`

- **Repo:** https://github.com/flxkrlv/NetlistDraw (MIT)
- **Type:** Node.js workspace — SPICE / CDL / Spectre netlist → **semantic analog layout** (with ELK fallback) → SVG/PNG/Analog-Canvas; headless CLI
- **Tested:** 2026-12-23 — `npx @netlistdraw/cli`, repo clone + full test suite

## What was run

```bash
npx -y @netlistdraw/cli examples/diff-pair.sp      --engine auto --out diff-pair.svg      # OK: 8 devices, 8 nets, 3 ports
npx -y @netlistdraw/cli examples/opamp-2stage.sp   --engine auto --out opamp-2stage.svg   # OK
npx -y @netlistdraw/cli examples/bandgap.sp        --engine auto --out bandgap.svg        # OK
npx -y @netlistdraw/cli examples/ldo.sp            --engine auto --out ldo.svg            # OK
npx -y @netlistdraw/cli examples/common-source.sp  --engine auto --out common-source.svg  # OK
npx -y @netlistdraw/cli my_vshunt.sp               --engine auto --out my_vshunt.svg      # OK: my own SPICE test

cd tools/NetlistDraw && npm ci && npm test   # 7 files, 167/167 tests PASSED (9.9 s)
```

The suite includes exactly the property that matters: **"connects every visible pin, including
child cells"** (hierarchical), semantic-layout tests, SPICE parser tests, and AMSchem
benchmark examples.

## Visual inspection

- **`diff-pair_view.jpg`** — textbook differential pair: M1/M2 side by side, R1/R2 loads on the
  vdd rail, M3 tail source with `nbias` port, VDD/VCM/VIN sources, gnd=`0`, **device parameters
  printed** (`W=4.00 um L=0.50 um`), ports as pentagons. **Best-looking auto-layout of any tool tested.**
- **`my_vshunt_view.jpg`** — my own V-SHUNT SPICE stage: correct values auto-formatted
  (`16.0kΩ`, `47nF`, `DC 0 AC 1`), feedback Rf∥Cf back to the sum node, subcircuit `X1`
  drawn as a dotted block with pin names (`sum`, `out`).

## Observed quirks / limitations

1. **ELK occasionally fails and degrades** (seen in test stderr):
   `ELK failed (strategy=BRANDES_KOEPF, ...) degrading: Invalid hitboxes for scanline
   constraint calculation` — the tool recovers with a fallback strategy, but layout quality
   varies run to run on some circuits.
2. Semantic engine needs recognizable analog structures; otherwise falls back to generic ELK.
3. Subcircuits render as dotted boxes (honest, but not expanded unless you flatten).
4. Input is SPICE/CDL/Spectre text — **no plain-English path**.

## Verdict

**PASS — top pick for SPICE→schematic.** 167/167 own tests + strong visuals + CLI is trivial.
This tool was NOT in the original research list; found during verification of the list
(spex on SPICE netlists). Recommend it as the primary free SPICE-to-diagram tool.
