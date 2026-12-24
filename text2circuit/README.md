# Text to Circuit

An AI (or a person) writes a short JSON file. The tool validates it, routes the wires,
places the labels, draws a service-manual sheet with a parts list, and checks the result.

```sh
./text2circuit/run.sh          # fresh clone: install, self-test QA, build all specs
./text2circuit/run.sh serve    # same, then live editor on port 8700
```

Needs Python 3 with `venv`. Output goes to `text2circuit/sheets/*.svg` and `*.png`.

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
| `npn` | `B`, `C`, `E` |
| `opamp` | `in+`, `in-`, `out` (`in-` is on top unless `flip`) |
| `transformer` | `p1`, `p2`, `s1`, `s2`, plus `CT` with `"params": {"ct": "pri"}` or `"sec"` |
| `speaker` | `in1`, `in2` |
| `ic` | from `"params": {"w": 12, "h": 20, "pins": {"VCC": ["top", 0]}}` |
| `port` | `1` |

## What QA checks

It reads only the finished SVG: text against text, wires, symbols and sheet edge;
drawing geometry against the sheet edge; wires through symbols; diagonal wires; and
whether the nets traced from the drawn lines equal the spec's nets. `test_qa.py`
injects faults to show these checks can fail.

**A PASS is not proof the sheet looks right.** Look at the PNG.

## Limits

- You still choose part positions. Wires and labels are automatic; placement is not.
- No PNP, MOSFET, regulator or connector-block symbols yet.
- Symbols are original drawings in common IEEE style, not certified to IEEE 315 or IEC 60617.
- It draws the netlist. It does not simulate or judge whether the circuit will work.
- Crowded layouts can fail to route; the error names the net.
