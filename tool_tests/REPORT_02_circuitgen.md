# Tool 2: `ghostfix-pm/circuitgen`

- **Repo:** https://github.com/ghostfix-pm/circuitgen
- **Type:** Python library/CLI (offline JSON netlist → routed SVG + validate/ERC; optional LLM "plain English → netlist")
- **Tested:** 2026-12-23, installed editable into `.venv` from `tools/circuitgen` clone

## What was run

```python
from circuitgen import from_netlist, validate, list_symbols
from circuitgen.erc import check_electrical_rules

validate(wheatstone_json)                      # valid=True
check_electrical_rules(erc_issues_json)        # 1 error + 7 warnings (see below)
from_netlist(my_vshunt_opamp, output=...svg)   # routed SVG
from_netlist(bridge_rectifier / controller / wheatstone, ...)
```

## Symbol inventory (built-in, `list_symbols()`)

`ac_source, arduino_uno, battery, capacitor, current_source, dc_source, diode, fuse,
inductor, lamp, led, ne555, nmos, npn, opamp, pmos, pnp, resistor, switch`

→ has **MOSFETs, NE555, Arduino** (more than circuitmark), **no transformer, no ground symbol**
(grounding is done by naming a net "GND"; `ground-mark` CSS exists so some auto-drawing happens).

## ERC — genuinely functional

On their own `examples/erc_issues.json`:

```
ERROR  : Parallel sources V1 (9V) and V2 (5V) specify different DC voltages.
WARNING: Both terminals of R1 connect to the same net; the component is bypassed.
WARNING: Net UNUSED has only one attached pin.
WARNING: More than one potentially driven output is connected to POWER.
WARNING: U1.V+/V- and U2.V+/V- do not have a connection to another component.
```

On my op-amp netlist it correctly flagged my deliberately-unconnected `AGND` stub and the
unwired `U1.V+/V-` supply pins. **This is real electrical checking, not string matching.**

## Geometric verification (my own independent checker: `tool_tests/verify_svg_nets.py`)

Because eyeballing routed SVGs is unreliable, I wrote a verifier that parses the SVG wires
(`data-net` labels), junction dots, and component pin transforms (incl. `scale(-1 1)` mirrors
and absolute `rotate(angle cx cy)` wrappers), builds geometric connectivity
(endpoint/T-junction/crossing-with-dot rules), and cross-checks against the input netlist:

| Circuit | components | pins | no wire-label shorts | no cluster mixes netlist nets | each net = 1 cluster |
|---|---|---|---|---|---|
| `my_vshunt_opamp` (mine, op-amp + Rf∥Cf feedback) | 7/7 | 17 | PASS | PASS | PASS |
| `wheatstone` (their example) | 6/6 | 12 | PASS | PASS | PASS |
| `bridge_rectifier` (their example) | 6/6 | 12 | PASS | PASS | PASS |

**Result: 9/9 checks pass — the routed SVGs are electrically consistent with the netlists.**
(Zero accidental shorts; every net exactly one connected copper region.)

## Visual inspection (JPEG via resvg; PNG→preview had a display bug in this chat)

- `wheatstone_view.jpg` — textbook diamond bridge, rotated arms, labels above/below each
  resistor, junction dots at all 4 nodes, battery on the left. No label collisions. **Excellent.**
- `my_vshunt_opamp` — denser layout with hop-over arcs where wires cross without connecting;
  initially looked suspicious to the eye, but the geometric verifier proved all connections
  correct. Labels (`Rg 8.2k`, `Rin 10k`, `Rf 16k`, `Cf 47n`, `Rl 100k`, `U1 NE5532`,
  `IN-/IN+/OUT`) are all placed legibly.

## Not tested (honest limits)

- **Plain-English → netlist AI path:** requires `GEMINI_API_KEY` / `OPENAI_API_KEY` /
  `OPENROUTER_API_KEY` / etc. — **no API keys exist in this sandbox** (and per project
  security rules we do not paste keys in chat). Offline JSON path fully tested instead.
- Interactive TUI (`circuitgen` command) — tested via library API, not the TUI.

## Verdict

**PASS — strongest correctness story so far.** Deterministic offline netlist→SVG with a real
ERC and electrically verified routing. My independent checker found zero wiring errors in
3/3 circuits. Missing: transformer symbol, ground symbol, no plain-English without a key.
