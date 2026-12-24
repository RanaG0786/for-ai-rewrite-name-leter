# Text to Circuit

An AI (or a person) writes a short JSON file. The tool validates it, routes the wires,
places the labels, draws a service-manual sheet with a parts list, and checks the result.

```sh
./text2circuit/run.sh          # fresh clone: install, self-test QA, build all specs
./text2circuit/run.sh serve    # same, then live editor on port 8700
```

Needs Python 3 with `venv`. Output goes to `text2circuit/sheets/*.svg` and `*.png`.

Before and after any drawing change, read `INSPECTION.md` and follow it. The optional spec key
`leads` (`{"Q1.E": 10}`) lengthens the wire to a ground or supply symbol, in grid cells.

## Drawings of the lab circuits

The lab's circuits are the source of truth. `layouts/<name>.json` gives only positions and labels:

```sh
(cd lab && node export.mjs)                     # 1. export the simulated parts
text2circuit/.venv/bin/python text2circuit/from_lab.py   # 2. write specs/ from layouts/
./text2circuit/run.sh                           # 3. draw and check
text2circuit/.venv/bin/python text2circuit/autotune.py ab50 5   # optional: tidy positions for 5 minutes
```

The build fails if a spec is stale (`lab-parity`) and a lab test fails if the export is stale.
A layout with `"large": true` allows plain wire crossings and unlevel grounds.

## Prompt to give an AI

> Write a text2circuit JSON spec for: *<describe the circuit>*. Follow
> `text2circuit/README.md`. Run `python build.py <file>`, fix every error it reports,
> then open the PNG and look at it before saying it is done.

## Spec

```json
{
 "title": "SHEET TITLE",
 "sheet": [70, 50],
 "parts": [{"ref": "R1", "type": "resistor", "value": "4.7kΩ", "at": [20, 28]}],
 "flags": {"GND": "ground", "+5V": "power"},
 "nets": {"IN": ["J1.1", "R1.1"]}
}
```

This fragment shows the shape only; `specs/led_indicator.json` is a complete, building
example. Optional keys: `stages`, `notes`, `net_labels`, and `source` (a Python netlist
in this repo that the nets must match exactly).

- Units are grid cells (10 px). `at` is the part centre. `rot` is 0/90/180/270
  (clockwise on screen). `flip` mirrors top/bottom.
- Every pin must be on exactly one net. Nets listed in `flags` get a local ground or
  power symbol at each pin instead of a long wire.
- Signal flows left to right, power up, ground down. Leave 8 or more cells between parts.

| type | pins |
|---|---|
| `resistor`, `capacitor`, `capacitor_polar` (1 is +), `switch` | `1`, `2` |
| `potentiometer` | `1`, `2` (wiper), `3` |
| `diode`, `led` | `A`, `K` |
| `npn`, `pnp` | `B`, `C`, `E` |
| `inductor`, `fuse` | `1`, `2` |
| `zener` | `A`, `K` |
| `opamp` | `in+`, `in-`, `out` (`in-` is on top unless `flip`) |
| `transformer` | `p1`, `p2`, `s1`, `s2`, plus `CT` with `"params": {"ct": "pri"}` or `"sec"` |
| `speaker` | `in1`, `in2` |
| `ic` | from `"params": {"w": 12, "h": 20, "pins": {"VCC": ["top", 0]}}` |
| `port` | `1` |

## Drafting rules (how to make it look like a service manual)

The build FAILS on rules 1-4 and 7. The rest need your eyes.

1. **No dogleg (jog):** line pins up so a wire runs straight, not stepping sideways.
2. **No wire crossing** if moving a part or trunk can avoid it.
3. **No crowded junction dots** (closer than 7 cells). One four-way junction with a single
   dot is better than two dots squeezed side by side.
4. **One node, one upright line:** do not draw the same signal as two vertical wires side
   by side (checked). Parallel branches go on evenly spaced rows with parts in columns.
5. **Align** parts that belong together: a divider in one column, a pot wiper directly
   over the node it feeds, the signal chain on one row.
6. **Mirror** symmetric circuits (tone stack, push-pull) about one axis.
7. Put ground symbols at the same height, or clearly apart (checked).
8. Do not let one stage's row run straight on into the next stage's part: it reads as one
   series chain. Start the next stage from the signal output. (Eye check only.)

A crossing can be electrically necessary in other circuits; these checks are strict on
purpose. Many guides also advise against four-way junctions; the current sheets allow one
where splitting it made the drawing harder to read.

## Choosing where a trunk wire runs

The router connects pins by itself. To fix a trunk's position, add `wires`: for a net, a
list of paths through pins (`"R1.1"`) and grid points (`[46, 38]`), routed in order.
Pins left out are connected automatically.

```json
"wires": {"BIAS": [["T1.CT", [48, 38], "R4.1"]]}
```

## What QA checks

It reads only the finished SVG: text against text, wires, symbols and sheet edge;
drawing geometry against the sheet edge; wires through symbols; diagonal wires; and
whether the nets traced from the drawn lines equal the spec's nets. `test_qa.py`
injects faults to show these checks can fail. `tidy.py` applies drafting rules 1–4 and 7.

**A PASS is not proof the sheet looks right.** Open every tile in `sheets/review/` (2x zoom),
then the whole sheet. When a person finds a new kind of fault, add a check for it.

## Limits

- You still choose part positions, and sometimes trunk paths. Labels are automatic; placement is not.
- No MOSFET, relay-contact or connector-block symbols yet (regulators are drawn as `ic` boxes).
- Symbols are original drawings in common IEEE style, not certified to IEEE 315 or IEC 60617.
- It draws the netlist. It does not simulate or judge whether the circuit will work.
- Crowded layouts can fail to route; the error names the net.

Each sheet has grid references (letters across, numbers down) and the parts list gives the square of every
part, as on a service manual circuit diagram.

`netlists/spice/*.cir` are plain SPICE decks of the lab circuits with real values, written by
`cd lab && node export.mjs`. Each runs a DC operating point; a lab test checks they match and run.
