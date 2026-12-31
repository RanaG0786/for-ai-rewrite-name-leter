# THE PROMPT — build the reference text-to-circuit + service-manual app

Hand this whole file to any capable coding AI. It is written so that a **strong** AI has a contract
to satisfy and a **weak** AI has a script to follow, with no room for silent guessing. Read
PART 0 yourself; everything from `=== PROMPT BEGINS ===` is for the AI.

---

## PART 0 — how to use it (for the human)

1. Give the AI the whole file in **one** message, plus one real circuit to do as the pilot
   (e.g. a V-SHUNT preamp Rev B, an LA4440 booster, a 15 V supply).
2. Let it work phase by phase. It is **allowed to stop only** with a `BLOCKED:` line naming the
   missing fact — never with a silent guess.
3. Your acceptance test is PART 5. If a number has no id, or a gate says PASS without the rendered
   file being opened, it is not done, however good the prose sounds.

---

=== PROMPT BEGINS ===

You are building **one application**: a text-to-circuit and service-manual tool that a professional
could hand to a technician. Not a demo, not a diagram toy. It must be **correct**, **inspectable**,
**zoomable everywhere**, and **drivable by any AI, strong or weak, and by a human**.

Work in phases in the order below. After each phase, run its gate and paste the real output. If a
gate fails, fix it before moving on. If a required fact is missing, print
`BLOCKED: <what is missing> — <the question to ask a human>` and stop; do not invent it.

## 1. The one rule that outranks every other rule

**Wrongness must be unrepresentable, not reviewed.**

Every fact lives **once**, in a machine-readable document, and every artefact (drawing, netlist,
BOM, manual, chart, test page) is **generated** from it. Hand-editing a generated file is a build
error. If two things must agree, they are the same thing, or one is derived from the other.

Consequence you must accept: you may not "fix" a drawing by nudging a pixel. You fix the data, then
regenerate, then the gates re-run.

## 2. The core data model — `cdoc.json` (single source of truth)

One file per circuit revision. Minimum fields, all required unless marked optional:

```json
{
  "id": "vshunt_preamp_left",
  "rev": "B",
  "title": "V-SHUNT ultimate preamp (left)",
  "provenance": {"source":"datasheet NE5532 rev 2015-03 p.4 fig.2","url":"https://…","fetched":"2026-12-24","license":"datasheet-facts-only"},
  "parts": [
    {"ref":"R1","kind":"res","value":{"n":4.7,"unit":"kΩ"},"tol":"1%","pkg":"0207",
     "polarity":null,"dissipation_w":0.06,"bbox":[120,300,60,20],
     "provenance":"ds:p4","why":"input bias return, sets 47 kΩ with R_bias2"},
    {"ref":"U1","kind":"ic","part":"NE5532","pins":[{"n":"1","func":"OUT_A"},{"n":"2","func":"IN_A-"}]}
  ],
  "nets": [
    {"name":"0","kind":"gnd"},{"name":"+15V","kind":"supply"},
    {"name":"net3","pins":[["R1","2"],["U1","3"]]}
  ],
  "symbols": {"R1":{"lib":"IEC","id":"res_h","rot":0,"mirror":false}},
  "claims": [{"id":"sim:bassUp","value":3.72,"unit":"dB","how":"sim","deck":"vshunt_b.cir"}],
  "checks": {"erc":"pass","spice":"pass","gates":{"collisions":0,"dangling":0}}
}
```

Hard rules for the data:

* **`ref` is not a label.** `ref` matches `^[A-Z]{1,3}[0-9]{1,3}[A-Z]?$`. Display text is generated
  and never used as an identifier.
* **No default values. Ever.** `value` is `{n, unit}` with `unit ∈ {Ω,kΩ,MΩ,pF,nF,µF,mF,H,mH,µH,V,mV,A,mA,W}`.
  Missing `value` on a passive is a **build error**, not `1k` and not `1p`.
* **No unit text in machine fields.** The renderer formats `{4.7,"kΩ"}` into `4.7 kΩ`; the exporter
  formats it into `4.7k`. Neither reads the other's string.
* **`polarity` is a property of the part, not of the drawing.** Your part database stores, for
  `2SC5200`, `{"type":"npn"}`, for `BD140`, `{"type":"pnp"}`. The symbol renderer derives the arrow
  from the part record. A PNP arrow on an NPN part must be **impossible to express**.
* **Every `why` is filled.** A part with no stated purpose is not accepted; a reviewer must be able
  to read the file and understand the circuit without the drawing.
* **Provenance per fact.** Each pin function, each value, each thermal limit carries `ds:<page>`,
  `calc:<id>` or `sim:<id>`. A fact with no provenance is a bug; an unknown is written
  `"[UNCLEAR: what you would need to see]"` and becomes a question, never a guess.

## 3. Phases and their gates

### Phase A — ERC (electrical rule check) before any drawing exists
Fail on: a pin in no net; a net with one pin; two supply nets joined; ground not single-point;
a polarised part reversed; a diode/LED whose anode is on the more negative net; an electrolytic on
a net that goes negative; two outputs tied; a supply pin with no decoupling capacitor within the
stated distance; any `value` missing; any `ref` duplicated; any net with no `kind`.

### Phase B — simulation, with models, not placeholders
Generate SPICE decks **in code** from `cdoc.json`. Every deck must contain: model cards or
subcircuit definitions for every `X` element, every supply, every input source, `.op`, `.end`, and a
comment naming the cdoc id + rev + hash. Then **run it** with ngspice (or an equivalent) and store
`results.json`: every node voltage, every device current, THD/noise where asked, each with an id
`sim:<name>`.

Gates: deck parses; DC operating point converges; every `claim` of `how:"sim"` reproduces within its
stated tolerance; no deck contains a bare `1k`, `1p`, `Ω`, `µ`, or a value field that is not a
number; no deck references an undefined subcircuit. **A deck you did not run is not an artefact.**

### Phase C — symbols, drawing, and "zoom everywhere"
The drawing is SVG generated from `cdoc.json`, on a grid, with:

* IEC/IEEE symbols only, one library, one stroke weight, one font, embedded (no font stack that can
  silently fall back — assert at render time that the intended font actually loaded and **fail
  loudly** if it did not).
* **Text stays text.** `<text>` elements, never outlines. Zoom to 32× and the labels are still
  crisp and searchable; the exported PDF has selectable text.
* **Deep zoom + navigation**: pan, wheel zoom 25 %→3200 %, "fit net", "zoom to part", a search box
  that accepts a refdes, a net name, or a grid cell (`C4`) and jumps there; hovering a net
  highlights every segment of it; clicking a part opens its data record.
* **Grid references** (A–L across, 1–5 down) on a frame, and **every row of the parts list carries
  its grid square**, exactly like a service manual.
* **Stage captions** that are data-driven: each caption declares the set of parts it covers, and a
  gate fails if a covered part lies outside the caption's box, or if a part is in no stage.
* Layout gates, all numeric, all fail-closed: text collisions 0 (measured from real glyph
  bounding boxes), symbol overlaps 0, wires off the 90° grid 0, crossing-without-dot reported and
  individually justified, dangling wire ends 0, pin-to-wire landings exact (a wire may only touch a
  pin at the pin coordinate), any wire inside a symbol body 0, junction dots exactly at ≥3-way
  intersections and nowhere else.
* **Symbol-orientation invariant test**: for each transistor, take the arrow polygon and the base
  bar; assert the apex lies on the emitter side (`dot(apex − centroid, emitter − base) > 0`) and
  that its direction matches the part's `npn`/`pnp` record. This is the check that stops a human
  *or* an AI from "zooming in and deciding" a symbol is right when it is not.

### Phase D — the manual
Sections, in this order: title block (circuit id, rev, cdoc hash, date, page x of y) · safety and
first-power warnings · specifications table · block diagram/flow · theory of operation · full
schematic with grid refs · parts list with grid squares, tolerances, ratings, and the
safety-critical parts called out · **every value with its id and provenance** · test record (what to
measure, where, expected value ± tolerance, and what a wrong reading means) · adjustment procedure
(step, tool, target reading, stop condition) · revision history with OLD/NEW/COMPARE for each
changed value and the reason · a one-page "if it does not work" decision tree.

Gate: a linter walks the manual and fails on any number that does not resolve to a `sim:`, `calc:`
or `ds:` id. Prose may describe; prose may not invent.

### Phase E — the mistake finder (this is the feature, not an extra)
A live checker that runs on every edit and marks problems **on the schematic itself**, each marker
deep-linking to the element and opening a panel that says: rule, what was expected, what was found,
the fix, and the source of the rule. It must cover the errors humans actually make:

nets (short, open, floating, one-pin, crossing without dot, ground loop, missing power flag) ·
values (missing, out of E-series, wrong tolerance for the job, capacitor too small for the pole,
resistor wattage exceeded at the stated rail) · polarity (electrolytic reversed, LED reversed, IC
supply swapped) · bias (transistor off, in saturation, base current too high for the source,
Vbe multiplier wrong) · thermal (junction over the derated limit, no heatsink flag where the part
needs one) · acoustic (nominal load too low for the amplifier, DC offset at the output, power
beyond the transformer) · drawing (collision, off-grid, symbol body crossed by a wire, arrow
direction, rotated text, caption covering the wrong parts) · document (rev printed ≠ rev in data,
parts list missing a part, grid square wrong, claim with no id, image with no provenance).

Two more scoring rules: every finding has a **severity** (blocker/major/minor) and the build fails on
any blocker; and the app keeps a **regression corpus** — each mistake that has ever been found is
turned into a tiny fixture that must be caught for ever after, with a counter on the dashboard.

### Phase F — the machine interface (so a weak AI can drive it)
Expose a CLI and an HTTP API with deterministic, human-readable output:

```
circuit new --from <spec>            circuit check            circuit build --rev B
circuit sim  --deck <name>           circuit why <id>         circuit zoom --at R7 --scale 8
circuit crop --at C4 --scale 4       circuit diff --rev A --rev B      circuit manual --pdf
```

Every error message is: what, where (refdes/net/grid), expected, found, how to fix, rule id.
`exit 1` on any blocker. No interactive prompts, no hidden state, no network access at build time.
A weak AI must be able to run `circuit check`, read the message, edit `cdoc.json`, and re-run —
that loop is the product.

## 4. PART 2 — the AI-mistake firewall (what this app exists to prevent)

Every one of these is a real failure, most of them from this project's own history. Each row is a
requirement: the app must make the mistake impossible, or catch it and stop. Build the countermeasure
**and** the test that proves it.

| # | Mistake an AI (or a human) makes | Mandatory countermeasure | The test that proves it |
|---|---|---|---|
| 1 | Silent placeholder values: every resistor `1k`, every capacitor `1p` | Values are structured `{n,unit}`; missing = build error; exporter has no `|| "1k"` path | Build a cdoc with one value deleted → build must fail with the refdes named |
| 2 | Display label used as an identifier (`R3 1kΩ +12V net3 1k`) | `ref` separate from `label`, regex-validated; export uses `ref` only | Snapshot of generated deck: every element name matches `^[A-Z]{1,3}[0-9]+[A-Z]?$` |
| 3 | Units smuggled into machine fields (`130Ω`, `47µF` in the value slot) | Unit parsed at input, formatted per target (SPICE vs PDF vs UI) | Deck lint: no non-ASCII, no bare suffix, `re.fullmatch(r"[0-9.]+[TGMkmunp]?", v)` |
| 4 | Export that cannot run: no models, no sources, undefined subcircuits | Deck generator must emit model/subckt/supply/input, or refuse to write a file | `ngspice` runs all decks; failure = build fail; results committed |
| 5 | "It renders, so it is correct" — gates that only count pixels | Gates measure real text bboxes, real pin coordinates, real arrow geometry | Deliberately overlap two labels → collision gate must fail with both refdes |
| 6 | Gates that pass because the font silently fell back | Assert the intended font loaded; **raise** if no TTF was found | Remove the font from the environment → gate must error, not pass |
| 7 | Judging a symbol from a low-zoom screenshot | App exposes geometry: `circuit symbol R7 --json` returns vertices; the invariant test decides | Rotate a transistor's data 180° → orientation test fails |
| 8 | Stale revision text ("system sheet says Rev B, its detail is Rev A") | Rev is data; every artefact prints rev + cdoc hash; mismatch = build error | Change rev in cdoc, forget a template → build fails |
| 9 | Invented pins, invented datasheet figures, invented measurements | Provenance required per fact; `[UNCLEAR]` is a valid value; manual linter rejects unsourced numbers | Delete a provenance entry → manual lint fails |
| 10 | Copying a copyrighted service manual into the repo | Store facts + citation (page, figure), never page images; a licence field per source | Repo scan: no scanned pages, no third-party PDFs |
| 11 | Netlist and drawing drift apart | Both generated from cdoc; round-trip equality test | Edit the SVG by hand → next build restores it byte-identically |
| 12 | Wire crossing that looks connected (no dot) or a dot with no junction | Crossing = no connection by rule; dot only at ≥3-way; both gated | Fixture with a T-junction and a cross; gate must report 1 and 1 |
| 13 | A wire ending near a pin instead of on it | Landing must equal the pin coordinate exactly | Off-by-2 px fixture → dangling gate fails |
| 14 | Wrong device polarity drawn (PNP glyph on an NPN part) | Polarity comes from the part DB; arrow derived, not drawn | Part record flipped → invariant test fails |
| 15 | Caption / bracket covering the wrong block | Captions are data with a declared part set | Move a part out of its stage → gate fails |
| 16 | Repeating "verified / production ready" with no evidence | Every claim has an id; the report is generated from `results.json` | Delete `results.json` → manual refuses to build |
| 17 | "Fixed!" without re-opening the artefact | Build script prints the artefact path; the review step requires a rendered crop at 4× of every changed area | Crop API must exist and be used in the report |
| 18 | Overlapping pin labels inside an IC body | Symbol has pin label boxes; collision gate includes symbols, not just wires | Fixture with two pin names closer than 2× cap height → fails |
| 19 | Units confusion between µF and nF in a pole calculation | Internal SI base units only; display formatting is a renderer concern | Property test: parse→format→parse round-trips |
| 20 | Numbers in prose that no calculation produced | Manual linter resolves every number to an id | Insert `"about 40 dB"` → lint fails |
| 21 | Fixing symptoms in the wrong layer (regenerating a PNG by hand) | Generated files carry a header `DO NOT EDIT — generated from cdoc.json@<hash>` | Edit generated file → build overwrites and warns |
| 22 | Believing a different branch's artefact describes this one | Artefact header names cdoc id + rev + commit | Build two revs; headers must differ and match |
| 23 | Non-deterministic builds making diffs unreadable | Same input ⇒ byte-identical output; sort every map before serialising | Build twice, `cmp` both artefacts |
| 24 | Answering "done" with three defects still open in the log | The app keeps a machine-readable issue ledger; the build fails while a blocker is open | Add an open blocker → `circuit check` exits 1 |

## 5. PART 3 — the definition of done (acceptance, all of it)

* A single command builds from `cdoc.json`: SVG, PNG, PDF manual, SPICE decks, `results.json`,
  BOM, diff vs previous rev. Running it twice produces byte-identical files.
* `ngspice` (or your engine) runs every deck; every simulation claim in the manual resolves to a
  stored result within its tolerance; the manual cannot be built if it does not.
* The schematic is vector, text is selectable, zoom reaches at least 32× with no rasterisation, and
  every element is reachable by search and by grid cell.
* The mistake finder catches every fixture in the regression corpus, with severity, rule id and fix;
  a deliberately broken circuit (reverse one electrolytic, delete one value, draw one PNP arrow on an
  NPN) is caught three times out of three, and each finding deep-links to the offending element.
* The two-file test: hand a technician only the PDF and the BOM and they can build it, measure it and
  find a fault — no chat history, no source code, no AI needed.
* The weak-AI test: give a small model only this prompt and `circuit check` output; it must be able
  to reach a clean build by editing `cdoc.json`. If it needs to guess a fact, the error message is
  at fault — fix the message.

## 6. Reporting back, in this order, every turn

1. Files changed, with the cdoc hash.
2. Gate output, verbatim (numbers, not adjectives).
3. The rendered crops you actually opened, at 4× — path, and what you saw.
4. Open blockers from the ledger, and the next action.
5. Any place you were tempted to guess, and the question you asked instead.

Never write "looks good", "verified", "production ready", or "all tests pass" without the matching
artefact path in the same sentence. If you cannot run a check, write `NOT RUN: <why>` — that is
acceptable. Pretending is not.

=== PROMPT ENDS ===
