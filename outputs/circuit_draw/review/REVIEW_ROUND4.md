# Round-4 review — my sheets vs text2circuit's sheets

Compared at full page resolution, side by side:

| | my sheet (branch `arena/69aa350c-…` @ `40baa03`) | text2circuit (`arena/80825fcf-…` @ `0001617`) |
|---|---|---|
| la4440 | `outputs/circuit_draw/la4440.png` — **4.5 / 10** | `text2circuit/sheets/la4440.png` — **9.0 / 10** |
| vshunt | `outputs/circuit_draw/vshunt.png` — **6.0 / 10** | `text2circuit/sheets/vshunt.png` (Rev B) — **8.5 / 10** |

Evidence pairs: `compare_la4440.png`, `compare_vshunt.png` (same folder; theirs on top, mine below).

**My earlier 9.5 / 6.5 / 7 numbers were too generous.** Seen as whole pages instead of crops, my
la4440 is not a near-miss — it is mis-composed; and their la4440 has two genuine symbol errors I
missed when I only looked at thumbnails.

---

## text2circuit la4440 — 9.0

Composition is the model to copy: four stage brackets, devices at readable scale, BOM in four
columns, revision note, title in a bottom title block.

Docked for:

1. **Inverted emitter arrows on two of five transistors.** `Q1_DRV` (BD139) and `Q1_PWR`
   (2SC5200) are drawn with the arrowhead pointing *into* the base — the PNP glyph — while
   `Q2_PWR` and `Q3_BIAS` are drawn correctly as NPN. All four are NPN parts, and the error is
   consistent with a mirrored placement that also mirrored the arrow. This is the kind of thing
   that misleads a builder, so it costs more than a cosmetic point.
2. **`+12V` is drawn with the ground glyph.** At `Q1_PWR`, `Q2_DRV`, `Q2_PWR` the rail is a plain
   single bar — identical to the `GND` bar use at `U1`/`C2`. Only the text string separates rail
   from ground.
3. **Brackets do not contain their circuits.** The "PHASE SPLIT / BIAS" bracket stops at x≈610 but
   the R9/R10/RV1/Q3 bias network lives at x≈660–860; the "DRIVERS" bracket ends before `Q2_DRV`.
4. BOM order is neither refdes nor type (`U1, T1, R3, C2, R1 | R2, Q1_DRV, Q2_DRV, R5, R6 | …`).
5. `T2` → `SPK`: the secondary lead runs into the speaker cone outline; the two symbols touch.
6. Verify, don't assume: `Q3_BIAS` as drawn is a shunt clamp (collector → bias rail, emitter → GND,
   base from the R9/R10/RV1 divider), not the classic Vbe-multiplier topology. If the manual still
   calls it a Vbe multiplier, one of the two is wrong.

## text2circuit vshunt — 8.5

Even, legible, four labelled stages, honest footer ("supply pins and decoupling are not drawn").

Docked for:

1. **Unit casing in the parts list is inconsistent**: `1uf`, `100nf`, `10uf`, `150nf`, `82nF`
   next to `5.6nF`, `470pF`, `18kΩ` — three spellings of micro and two of nano on one sheet.
2. **Op-amp input order flips inside one package**: `U1a` is `+` top / `−` bottom, `U2a` is
   `−` top / `+` bottom. Correct electrically, but the reader has to re-learn the symbol
   mid-sheet.
3. BOM columns are jumbled (`C_LB, R_LB2, R_LB, R_LT, C_LT, …`) and there is no QTY column.
4. `Rg`'s label sits against the inner frame edge.

## my la4440 — 4.5

This one needs a re-composition, not label nudges:

1. **Half the sheet is empty and the drawing is at ~60 % scale.** All content ends near x≈1050 of
   2200; devices are ~40 px, so everything downstream collides.
2. **Collisions**: `R3`/`R1` bodies touch; `Q1_DRV BD139` sits on the +12V rail; `+12V` text
   appears twice inside the Q1_DRV area; `C2 47µF` overlaps its own cap and the BIAS wire;
   `R6 100Ω` overlaps a rail bar; `Q2_DRV`/`Q2_PWR` labels collide with wires; `R2`/`R4` labels
   stack.
3. **`R4` has no value on the body** although the BOM gives 1 kΩ.
4. **Transformer pin text inside the art**: `R_k`, `L_p`, `L_s` are drawn over the windings on
   both T1 and T2 — unreadable at any zoom, and they are pin names, which belong outside.
5. `SPK SPEAKER` label runs into the cone outline; `U1`'s `VCC` overlaps the block border and the
   two `GND` texts overlap.
6. Title floats in the drawing area; one italic caption line sits in dead space; no stage brackets.

Kept: QTY-based two-column BOM with a DEVICE column, distinct rail bar vs 3-bar ground glyph
(better than theirs), single-line refdes+value.

## my vshunt — 6.0

Closer to theirs, and it wins on device scale, inline refdes+value, node labels (`NODE A`,
`NODE B`), gain annotations and the QTY/DEVICE BOM columns.

Docked for:

1. **`SW1` + `Rf` are a knot.** Rf's body is drawn directly under the switch lever; `SW1 (LOUD)`
   label sits ~140 px away with `R_LT`'s label in between, so what Rf parallels is ambiguous.
2. **Op-amp input order flips**: `U1a`/`U1b` are `+` top, `U2a` is `−` top — same defect as theirs.
3. Stage captions sit on three different baselines (`STAGE 1/2` y≈433, `STAGE 4` y≈420,
   `STAGE 3` y≈447) with no brackets.
4. `VR2 B50K (TREBLE)` text is printed across the pot's own leads.
5. `R_bias3 5.6kΩ` stands ~200 px from its body — passes the adjacency gate, still reads as detached.
6. Italic serif type: pretty in a textbook, weaker than upright sans at these sizes and
   inconsistent with the upright refdes convention.
7. BOM `DEVICE` has `Open` for SW1; no note that supplies/decoupling are omitted; no revision note.

---

## Fix order

| # | Work | Files | Why first |
|---|---|---|---|
| P0 | la4440 re-composition: sheet ~1500×900 logical, 1.6× device scale, title into a title block, transformer pin names moved out, four stage brackets | `app_src/sheets.js`, `label_overrides.json` | nothing else is worth polishing on a half-empty page |
| P0 | one op-amp orientation rule in the builder (`+` top or `−` top, never both), applied to `SVG_OPAMP` placements on both sheets | `app_src/components.js`, `app_src/sheets.js` | affects both projects' convention |
| P1 | vshunt: give SW1/Rf their own row; move `VR2` label off the pot leads; unify the three stage-caption baselines | `label_overrides.json` | removes the remaining ambiguity |
| P1 | la4440: R4 value on the body, delete duplicated `+12V` text, `SPK`/`U1` text pull-back | `label_overrides.json` | small, cheap |
| P2 | typeface decision: upright sans for everything, or italic only for values | `app_src/sheets.js` | cosmetic, but changes every sheet |

Cross-project notes worth sending to the text2circuit branch: fix the two inverted PNP arrows,
give `+12V` its own glyph, and normalise `uf`/`nf` casing in the BOM generator.

---

## Follow-up: the combined sheet exists now

`outputs/circuit_draw/amp1.png` is the first sheet built from the merged
conventions above — one signal path carrying both projects' circuits, stage
bands on a single baseline, a title block, and this project's QTY parts list with
separate rail/ground glyphs. It also cleared one finding from this review on
both projects' shared symbol art: the speaker cone's base used to be drawn
*inside* the voice-coil circle, so every speaker on every sheet carried a chord
across its coil.
