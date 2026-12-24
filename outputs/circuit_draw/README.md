# circuit-draw — service sheets for the example netlists

Three service-manual style sheets rendered by the **circuit-draw** engine:

| sheet | source | devices | nets |
|---|---|---|---|
| `vshunt` | `examples/vshunt_preamp_left.py` (Rev A netlist) | 35 | 23 |
| `la4440` | `examples/la4440_pushpull.py` (Rev A netlist) | 27 | 19 |
| `amp1` | system sheet: both circuits, Rev B blocks + input fuse | 10 | 8 |

`vshunt` and `la4440` are drawn strictly from the authoritative example
netlists: every build runs a **netlist verify** (pin partition identical to the
example netlist) and a **geometry round-trip** (clusters rebuilt purely from
wire geometry + pin coordinates must equal the netlist engine's clusters).

`amp1` is the combined sheet the round-4 review asked for: it puts the
text2circuit **V-SHUNT Rev B preamp block** and the **LA4440 Rev B booster
block** on one signal path and borrows that project's composition conventions
(one baseline of stage bands, centred stage captions, title block, revision
line), while keeping this project's QTY parts list and its separate rail-bar /
ground glyphs. Being block level it has no expected netlist to diff against, so
its evidence is different: 0 floating pins, geometry round-trip 8/8, and the
same three QA gates as the detailed sheets.

## One command (fresh clone)

```sh
bash outputs/circuit_draw/run.sh
```

`run.sh` vendors its own engine (`app_src/` — no `tools/` checkout needed),
builds all three sheets, runs the three QA gates, and renders the PNGs. Exit 0 means
every gate passed. Python deps: `pip install -r outputs/circuit_draw/requirements.txt`
(uses `python3` if it has `resvg-py`, else the repo `.venv`).

Dev tree (embedded clone at `tools/circuit-draw/`, not committed):

```sh
cd tools/circuit-draw && node projects/build_projects.js && cd ../..
python3 outputs/circuit_draw/qa_collisions.py outputs/circuit_draw/la4440.svg outputs/circuit_draw/vshunt.svg outputs/circuit_draw/amp1.svg
python3 outputs/circuit_draw/qa_drafting.py  outputs/circuit_draw/la4440.svg outputs/circuit_draw/vshunt.svg outputs/circuit_draw/amp1.svg
python3 outputs/circuit_draw/render_png.py   outputs/circuit_draw/la4440.svg -o outputs/circuit_draw/la4440.png
```

## What the sheets contain

* **Standardized symbols** (no annotation hacks): 3-pin potentiometer with
  wiper (pin 2, matching the example wiring convention), speaker cone,
  LA4440 IC box with named pins (VCC/GND/OUT2/OUT1), iron-core center-tapped
  transformers (`xfmr_ct_pri` / `xfmr_ct_sec` with dot + tap lead).
* **Service frame**: double border around the sheet plus an auto-generated
  **PARTS LIST** strip — multi-column (up to 3, ~10 rows each), grouped by
  device + value with refdes lists, so the right half of the frame is used.
* **Labels**: placed by source `labelOff`, then post-processed by
  `fix_labels.py` (labels-after-routing, ARCHITECTURE §5). Hard tether
  (reviewer rule): the **measured label box must sit within 60 px of the
  device's pin-field bbox** — hugging the part, not an anchor-distance
  budget; free text drifts at most 60 px from its source anchor. The fixer
  prefers landings with +6 px air and falls back to the clearance minimum.
  If a label cannot fit, parts are spaced out — labels are never thrown
  across the sheet.

## QA gates (all must pass)

```sh
python3 outputs/circuit_draw/qa_collisions.py --report outputs/circuit_draw/qa_report.md \
    outputs/circuit_draw/la4440.svg outputs/circuit_draw/vshunt.svg outputs/circuit_draw/amp1.svg   # exit 0 = zero hits
python3 outputs/circuit_draw/qa_labels.py \
    outputs/circuit_draw/la4440.svg outputs/circuit_draw/vshunt.svg outputs/circuit_draw/amp1.svg   # exit 0 = PASS
python3 outputs/circuit_draw/qa_drafting.py \
    outputs/circuit_draw/la4440.svg outputs/circuit_draw/vshunt.svg outputs/circuit_draw/amp1.svg   # exit 0 = PASS
```

| gate | what it checks | la4440 | vshunt | amp1 |
|---|---|---|---|---|
| collisions (a) | text–text overlap | 0 | 0 | 0 |
| collisions (b) | text–wire touch | 0 | 0 | 0 |
| collisions (c) | text–symbol overlap | 0 | 0 | 0 |
| collisions (d) | margin (8 px inside viewBox) | 0 | 0 | 0 |
| label placement (A) | no two texts inside one symbol instance overlap | 0 | 0 | 0 |
| label placement (B) | labels >90 % x-aligned keep ≥6 px air | 0 | 0 | 0 |
| label placement (C) | no label within 12 px of the sheet title | 0 | 0 | 0 |
| drafting ortho | every wire segment H/V | PASS | PASS | PASS |
| drafting junctions | dots exactly match the app's degree≥3 rule (T / 4-way / pin-on-wire) | 1/1 | 18/18 | 0/0 |
| drafting crossings | every proper X classified (dot = connected, no dot = isolated by convention) | 1 | 3 | 0 |
| drafting tether | label-box → pin-field gap ≤ 60 px | PASS | PASS | PASS |
| netlist verify | pin partition == example netlist | PASS | PASS | n/a (block level) |
| geometry round-trip | geometry clusters == netlist clusters | 19/19 | 23/23 | 8/8 |

Honest history: before this revision the collision baseline was **31 (la4440)
+ 49 (vshunt) = 80 violations** from workaround symbols and drifted labels
(see git history of `qa_report.md`). The current tables above are re-run on
the committed SVGs — never hand-edited.

## Files

* `run.sh`, `requirements.txt` — fresh-clone reproduce path
* `app_src/` — vendored engine (`server/runtime.js`, `circuit-core.js`,
  `components.js`, `netlist.js`, `templates.js`) used when `tools/` is absent
* `build_projects.js` — sheet builder (netlist verify, geometry round-trip,
  service sheet + PARTS LIST)
* `qa_collisions.py`, `qa_drafting.py` — the two QA gates
* `fix_labels.py`, `label_overrides.json`, `label_specs.json` — labels-after-routing
* `render_png.py` — standalone PNG rendering (resvg, DejaVu Serif substitution)
* `component_lib.json` — exported symbol library (61 components)
* `*.json / *.svg / *.spice / *.png` — build products for the three sheets
* `qa_report.md` — last QA run output (regenerated by `--report`)

## Notes

* SPICE instance names follow the app's formatter exactly (labels may contain
  spaces, e.g. `XU1a NE5532 … opamp`); `.subckt` bodies are not emitted by the
  app either. The pot line is now a proper 3-node call
  (`XVR1 … net6 net3 net7 pot`, end–wiper–end order per the example).
* The embedded dev checkout (`tools/circuit-draw/`) is gitignored; only this
  directory's files are needed to rebuild the sheets.
