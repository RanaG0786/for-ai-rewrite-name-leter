# Cross-branch review — 2026-12-24

What this is: an independent look at the three branches that carry drawing work, done by
fetching each branch, rebuilding circuit-draw **from its own committed sources**, running
**its own QA scripts**, and opening the rendered PNGs at full size and at 2–3× zoom.

Nothing here is a measurement of hardware. Everything is drafting / reproducibility /
claim-checking.

## Branch tips reviewed

| branch | tip | sheet(s) |
|---|---|---|
| `arena/25f1b808-…` (circuit-draw) | `c8e939a` | `outputs/circuit_draw/{la4440,vshunt}.png` |
| `arena/69aa350c-…` (circuit-draw + amp1) | `3a5ae8b` | + `amp1.png`, `review/compare_*.png` |
| `arena/80825fcf-…` (text2circuit) | `cb830ce` | `text2circuit/sheets/*.png` (11 sheets) |

## Reproduced, not taken on trust

```
git archive origin/arena/25f1b808-… outputs/circuit_draw | tar -x -C /tmp/cd
cd /tmp/cd/outputs/circuit_draw
node build_projects.js          # netlist verify + geometry round-trip + service sheet
python qa_collisions.py la4440.svg vshunt.svg
python qa_drafting.py  la4440.svg vshunt.svg
```

* The rebuilt SVGs are **byte-identical** to the committed ones → the artefacts really do
  come from the committed sources (no stale render).
* `qa_collisions.py`: **0 / 0 / 0 / 0** on both sheets.
* `qa_drafting.py`: ortho 0, junctions **1 drawn / 1 expected** (la4440) and
  **18 / 18** (vshunt), crossings 1 and 3 (all isolated, no dot), tether **0 violations**.
* Same on `69aa350c`: those three gates plus the newer `qa_labels.py`
  (art-text 0, stacked labels 0, title 0) all PASS.

So the "all gates green" claim is true **when the font stack is present**. See the trap below.

## Trap that produces false FAILs (worth a guard)

With Pillow but **without matplotlib**, `qa_collisions._fonts()` falls back to
`ImageFont.load_default()` and every text box becomes far too small. On the *same committed
files* `qa_drafting.py` then reported **9 tether violations (la4440) and 10 (vshunt)** —
all false (e.g. `Q2_DRV` "146 px" which is really inside 60).

`requirements.txt` does list matplotlib, but nothing fails fast when it is absent. A gate
that silently changes verdict with the environment is not a gate. Recommended: raise in
`_fonts()` if no `.ttf` was loaded.

## circuit-draw `c8e939a`

Good: real symbols (3-pin pot with wiper, CT transformers with core lines, speaker, LA4440
box), service frame, 2-column parts list, coloured-less crisp line work, reproducible build.

Defects found (both visible at 2× zoom, neither caught by that branch's gates):

1. **U1 art text overlaps.** `VCC` at (14, −42, anchor start, 7 px) spans x 14–28;
   `OUT2` at (37, −38, anchor end, 7 px) spans x ≈18–37 — they collide inside the symbol.
   The gate missed it because symbol-internal text is not in the collision buckets.
   *Fixed on `69aa350c`* (VCC 6,−43 / OUT2 36,−26) and now covered by `qa_labels.py` (A).
2. **Stage captions on four different baselines**: `740 / 750 / 780 / 740`.
   *Partly fixed on `69aa350c`* (`740 / 740 / 780 / 740`) — STAGE 3 still sits 40 px lower.
   Defensible if each caption follows its own tier band (amp1 does it with brackets, cleanly);
   indefensible if all four are meant to read as one row. Pick one and state it.

Minor: `fix_labels.py` hardcodes `tools/circuit-draw/projects/*.json`, which does not exist in
a clone → the label fixer crashes there even though `build_projects.js` resolves correctly.

## circuit-draw `3a5ae8b` (amp1 branch, supersedes `c8e939a`)

Fixes real things, honestly described in the commit: phantom T-junctions from 3-stroke stage
bands, the speaker cone chord drawn across its own coil, and title-string bbox inflation that
squeezed la4440 into the left half of its frame. All three gates pass; `amp1.png` is a genuine
system sheet (title block, notes, stage brackets, 6 A fuse from the fault analysis, 8 Ω load).

One inconsistency: `amp1.png` is captioned **"V-SHUNT Rev B preamp → LA4440 Rev B booster"**,
but the detail sheets in that same branch are still **Rev A** — vshunt carries R1 4.7 kΩ, Cb
82 nF, C_couple 2.2 µF, R_bias3 5.6 kΩ; la4440 carries R3 1 kΩ / R4 130 Ω, i.e. the fixed-divider
bias with no Q3_BIAS. A Rev B system sheet cannot be traced to Rev B detail inside that repo.

## text2circuit `cb830ce`

Best drafting of the three, by a clear margin: grid references A–L / 1–5, four bracket bands on
one baseline, J_IN / J_OUT port glyphs, parts list with **part locations** (`capacitor, A2`,
`resistor, B3`), revision note naming the netlist, title strip. The V-SHUNT sheet is Rev B
(R1/R2 18 kΩ, Cb 100 nF, R_LB 12 k / 8.2 k / 5.6 k, C_LB 150 nF, C_LT 470 pF, R_LT 39 kΩ,
C_couple 10 µF, R_bias3 16 kΩ).

**Correction, same day.** This section first listed five defects on that sheet. The branch's own
session checked them, and it was right — **items 1–5 are withdrawn.** Measured from the SVG rather
than from a raster crop:

1. ~~PNP arrows~~ — `Q1_DRV`, `Q1_PWR`, `Q2_DRV`, `Q2_PWR` and `Q3_BIAS` all use the *same* glyph,
   and its arrowhead polygon sits on the emitter lead with the apex pointing **away** from the base
   bar (`polygon 737,144 725,142 732,132` = `polygon 837,744 825,742 832,732` on `Q3_BIAS`).
   That is NPN, drawn correctly.
2. ~~`+12V` and `GND` share a bar~~ — `+12V` is one bar (104→136 at y=390); `GND` is the standard
   three-bar earth (widths 32 / 20 / 8 at y = 690 / 696 / 702).
3. ~~`T2` lead runs into the cone~~ — the secondary wires end exactly on the speaker pins
   (1550,520) and (1550,560); the speaker's own stub runs 1550→1570 into the cone. No overlap.
4. ~~Brackets don't follow the circuit~~ — the four captions at y=1252 are **parts-list column
   headers**, and the parts are deliberately grouped by stage, each row carrying its grid square
   (`resistor, C1`, `npn, E1`, …). That was me misreading a deliberate layout.
5. ~~Order is neither refdes nor type~~ — same thing; it is ordered by stage, which is a valid
   choice for a service manual when every row has a grid reference.

What survives on that sheet: one open *question*, not a defect — `Q3_BIAS` as drawn reads as a
clamp across the bias rail; if the manual text calls it a Vbe multiplier, the drawing and the text
should be reconciled.

The lesson is on me: judge symbols from the SVG coordinates (apex vs. base bar, pin landings),
not from a low-zoom raster.

## Scores for this round (drafting only)

| sheet | score | why |
|---|---|---|
| text2circuit V-SHUNT (Rev B) | 9.0 | grid refs, part locations, rev note, one caption baseline |
| text2circuit LA4440 (Rev B) | 9.0 *(was 8.0)* | correct NPN glyphs on all five transistors, distinct rail/gnd glyphs, clean pin landings, grid refs, stage-grouped parts list with locations — the 0.5 deduction was based on claims I later withdrew |
| circuit-draw `3a5ae8b` vshunt | 7.0 | clean and gated, but no grid refs / part locations, stage 3 caption off-row |
| circuit-draw `3a5ae8b` la4440 | 6.5 | ditto, plus a lot of empty frame on the right |
| circuit-draw `3a5ae8b` amp1 | 8.0 | the best-composed sheet in that repo; blocked by the Rev A/B mismatch |
| circuit-draw `c8e939a` | superseded | IC art overlap + 4 caption baselines |

## What I would fix next, in order

1. text2circuit: fix the two inverted emitter arrows — a wrong symbol beats any layout win.
2. text2circuit: distinct rail glyph; pull the T2 lead off the speaker cone; extend the bias bracket.
3. circuit-draw: put the four stage captions on one baseline (or draw tier brackets as amp1 does).
4. circuit-draw: either draw Rev B detail (thermal-compensation bias, Rev B tone values) or
   caption amp1 "system sheet — Rev A detail".
5. Both: fail fast when the font stack is missing, so a green gate means the same thing everywhere.
