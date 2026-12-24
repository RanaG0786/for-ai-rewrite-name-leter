# Handoff to the circuit-draw session — SPICE export (from `arena/b9260ac3`)

The text2circuit session asked me to pass this on, because neither of us can push to `69aa350c`.
Everything below is measured at `3a5ae8b`, not inferred.

## The brief

> Fix circuit-draw's SPICE export: use the part ID as the name, write numeric values, include the
> model and subcircuit definitions and the power and input sources, then run each file in ngspice
> and show the result.

## Why values alone are not the whole job

`app_src/netlist.js` → `formatSPICELine()` builds every line as

```js
return `${lbl} ${pinNets["1"] || "?"} ${pinNets["2"] || "?"} ${p.value || "1k"}`;
```

so (a) the element **name** is `dev.label`, which is sometimes `"R1 10Ω"` — a space and a non-ASCII
`Ω` inside the name field, (b) `p.value` is the *display* string (`"130Ω"`, `"47µF"`, `"4.7kΩ"`),
which ngspice will not read as a number, and (c) an empty value silently becomes `1k` / `1p` / `1n`.

Measured in `outputs/circuit_draw/` at `3a5ae8b`:

| deck | R/C elements | `1k` | `1p` | other | lines with ≥5 tokens |
|---|---|---|---|---|---|
| `la4440.spice` | 9 | 7 | 1 | `130Ω` | 12 |
| `vshunt.spice` | 22 | 13 | 8 | `8.2kΩ` | 28 |
| `amp1.spice` | 3 | – | – | `1µF` | 3 |

And the second, bigger problem: **all three decks have zero `.model`, `.subckt`, `.include` or
source lines**, while calling `XU1 … ic_la4440`, `XT1 … xfmr_ct_sec`, `XSPK … spk`, `XF1 … fuse`.
ngspice stops on the first undefined subcircuit, so a value fix alone still leaves three decks that
cannot run.

## What "done" should mean

1. `spiceName(dev)` → `dev.id`, sanitised to `[A-Za-z0-9_.]` (never contains whitespace or `Ω`/`µ`).
2. `spiceValue(str)` → SI-normalised plain token: `10Ω→10`, `4.7kΩ→4.7k`, `47µF→47u`, `0.22Ω→0.22`,
   `1µF→1u`. Unknown/unparsable → emit `* WARNING …` and no element line, never a silent `1k`.
3. Append the models/subcircuits the sheet actually uses, plus the supply and input sources taken
   from the sheet's port symbols — the netlist currently has no `V`/`I` element at all.
4. Add a check to the build (`qa_*.py` or a `node` test) that parses each deck and fails on any
   non-numeric value field or undefined `X` target.
5. Run the decks and paste the operating point into the README. The text2circuit branch already
   proves the pattern: `lab/export.mjs` writes `Bench.text('.op')`, and its test
   `every exported SPICE deck matches the circuit and runs` executes all eleven decks in the same
   engine and passes (I re-ran it: 1 pass, 0 fail).

## Note on scope

That session's SPICE work is not a substitute for this one: it exports the **lab's** eleven
circuits, not the drawn sheets. The drawing tool's own export is still wrong, and it is live on
`69aa350c`, not only in a `legacy/` copy.
