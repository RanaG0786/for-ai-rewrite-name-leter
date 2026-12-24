# ARCHITECTURE — Text→Service-Manual Circuit Pipeline

**Status:** design approved by reviewer round (commit `c047e4a` feedback) · **Date:** 2026-12-23
**Goal:** one-shot AI text → service-manual-quality schematic (SVG + PNG + BOM + SPICE),
with strict separation of concerns and a QA gate that can actually fail.

Research backing every choice: `RESEARCH_LOG.md` round 3 (symbol packs, layout engines,
label-after-routing rule, collision-QA blueprints).

---

## 0. Design rules (non-negotiable)

1. **Netlist is the source of truth.** Layout never changes connectivity; every render is
   followed by a round-trip parity check (idea from *weave*): re-extract connectivity from the
   rendered document and diff against stage 1, net by net.
2. **Labels are placed AFTER routing**, with access to routed segments and real text metrics
   (rule from *omni-schematics #151*). Document-level bbox gates are not enough.
3. **Zero silent overlaps.** If a label cannot be placed clear, the pipeline reports it by name
   (label + what it hit) and fails QA — never ship a "PASS" over a known collision
   (*mimir #92*, *GRM #185* format: per-category counts, before→after).
4. **Standard symbol faces only.** No two-half pot hacks, no blank IC boxes with floating
   wires (reviewer §1.3). Every symbol comes from the registry with fixed pin anchors and a
   built-in label keep-out zone.
5. **Only approved paths are pushed:** `RESEARCH_LOG.md`, `ARCHITECTURE.md`, `outputs/`,
   `tool_tests/`. Never `uploads/`, keys, or chat logs.

---

## 1. Pipeline overview

```
Plain English / SPICE / netlist
        │
        ▼
┌───────────────────────────────────────────────────────────────┐
│ 1. SCHEMA — JSON document, single source of truth             │
│    components · nets · stages · sheet                         │
└───────────────┬───────────────────────────────────────────────┘
                ▼
┌───────────────────────────────────────────────────────────────┐
│ 2. VALIDATOR + ERC (deterministic, no rendering)              │
│    unique RefDes · pin count per type · no floating pins ·     │
│    no shorted rails · net↔pin incidence · stage membership    │
└───────────────┬───────────────────────────────────────────────┘
                ▼
┌───────────────────────────────────────────────────────────────┐
│ 3. SYMBOL REGISTRY                                            │
│    standardized faces (IEC 60617 / IEEE 315), pin anchors,    │
│    keep-out zones, per-type default sizes                     │
└───────────────┬───────────────────────────────────────────────┘
                ▼
┌───────────────────────────────────────────────────────────────┐
│ 4. LAYOUT + ROUTER                                            │
│    stage columns L→R · rail top (+V) / bottom (GND) ·          │
│    orthogonal segments · net-label stubs for long nets ·       │
│    junction dots only at 3+/4-way joins · generous spacing     │
└───────────────┬───────────────────────────────────────────────┘
                ▼
┌───────────────────────────────────────────────────────────────┐
│ 5. LABEL PLACEMENT (post-routing, see §5)                     │
└───────────────┬───────────────────────────────────────────────┘
                ▼
┌───────────────────────────────────────────────────────────────┐
│ 6. RENDER + QA GATE + INSPECTION                              │
│    white-bg SVG → high-res PNG · 3 collision classes +        │
│    margins · round-trip netlist parity · visual check of PNG  │
│    → PASS only if all gates green                             │
└───────────────┬───────────────────────────────────────────────┘
                ▼
┌───────────────────────────────────────────────────────────────┐
│ 7. WEB UI — live preview · JSON editor · BOM · export         │
└───────────────────────────────────────────────────────────────┘
```

Stages 2–6 are pure functions of the stage-1 JSON: same input ⇒ byte-identical output
(deterministic build, diffable artifacts).

---

## 2. Module map

| # | Module (planned path) | Responsibility | Depends on |
|---|---|---|---|
| 1 | `pipeline/schema.py` (+ `schema.schema.json`) | JSON Schema for the document; typed load/dump; versioned | — |
| 2 | `pipeline/validate.py` | Structural validation + ERC rules (table §4) → `ValidationReport` | 1 |
| 3 | `pipeline/symbols/` | Symbol registry: one module per family, faces imported from CC0/IEC/IEEE packs, anchors + keep-outs declared next to art | 1 |
| 4 | `pipeline/layout.py` | Stage columns, rail planning, component placement, orthogonal routing, junction dots, net-label stubs | 1,3 |
| 5 | `pipeline/labels.py` | Post-routing label placement: candidate offsets per label, first clear wins; else fewest-hits + named violation | 1,4, rendered metrics |
| 6 | `pipeline/render.py` | SVG assembly (white bg, crisp strokes) + resvg PNG (existing proven path) | 1,3,4,5 |
| 7 | `pipeline/qa/` | `qa_collisions.py` (3 classes + margins), `qa_parity.py` (round-trip), `qa_report.md` emitter | rendered SVG/PNG |
| 8 | `pipeline/bom.py` | RefDes/value/package/part table from stage-1 JSON | 1 |
| 9 | `pipeline/spice.py` | SPICE export (existing formatters, moved behind the schema) | 1 |
| 10 | `web/` (evolve `tools/circuit-draw`) | JSON editor + live preview + BOM + export buttons; calls pipeline server-side | all |

Migration: today's working pieces (58-symbol registry in `tools/circuit-draw/components.js`,
SPICE/Spectre formatters, resvg render path, `build_projects.js` stage layout) are **adapters**
into stages 3/4/6 — they stay, they get wrapped, not rewritten.

---

## 3. Stage-1 document schema (single source of truth)

```jsonc
{
  "version": 1,
  "sheet": { "title": "LA4440 Audio Amp", "size": [1600, 1100], "margin": 40,
             "grid": 20, "flow": "ltr" },
  "components": [
    { "id": "R4", "type": "res", "value": "130", "package": "axial",
      "stage": 1, "at": [340, 220], "rot": 90,
      "pins": { "1": "net_out1", "2": "vcc" } }
  ],
  "nets": [
    { "name": "vcc", "class": "power", "pins": ["R4.2", "C2.1"] },
    { "name": "0",   "class": "ground", "pins": ["R1.2"] },
    { "name": "fb1", "class": "signal", "pins": ["U1.2", "R2.1"] }
  ],
  "stages": [
    { "id": 1, "title": "INPUT / DC BLOCK", "box": [160, 160, 420, 560] },
    { "id": 2, "title": "GAIN",           "box": [460, 160, 760, 560] }
  ],
  "labels": [ { "text": "130Ω", "anchor": "R4", "offset": [14, -4],
                "kind": "value", "pinned": false } ]
}
```

Rules: `components[].id` unique (RefDes); every `pins` entry must name a real `nets[]` member
and vice versa (incidence is symmetric — validator enforces both directions); `nets[].class`
drives rail routing (`power` → top rail, `ground` → bottom rail, `signal` → stub labels when
span > threshold); `labels[].pinned: true` = manual escape hatch (reviewer/omni-schematics
"pin-or-report" rule).

---

## 4. Validator + ERC (stage 2) — checks before any pixel exists

| ID | Rule | Severity |
|---|---|---|
| E01 | RefDes unique, matches `^[A-Z]+[0-9]+[A-Z]?$` | error |
| E02 | `type` exists in symbol registry; pin names match registry anchors exactly | error |
| E03 | No floating pin: every pin appears in exactly one net | error |
| E04 | No shorted rails: `power` net ≠ `ground` net; a net may not mix `power` and `ground` classes | error |
| E05 | Netlist parity: incidence extracted from `components[].pins` == incidence listed in `nets[]` (round-trip half A) | error |
| E06 | Every component assigned to an existing stage; stage boxes non-overlapping | error |
| E07 | Duplicate value-less RefDes (e.g. two `R1`) | error |
| W01 | Net with 1 pin (antenna) | warn |
| W02 | Stage with 0 components | warn |

---

## 5. Label placement contract (stage 5) — the fix for reviewer §1.1

Input: **routed** geometry (wire segments, symbol bboxes, keep-out zones) + **real text
metrics** (font size, anchor, actual glyph width — measured with the same font the renderer
uses, not char-count guesses).

For each label, in document order:
1. Generate candidate boxes: base offset + ring of alternatives
   (N/S/E/W diagonals at 0.5/1/1.5 × line-height, plus side-of-symbol faces).
2. A candidate **clears** iff: box ∩ every wire **segment** (segment-vs-rect, not bbox-vs-bbox)
   = ∅, box ∩ every foreign symbol bbox+keep-out = ∅, box ∩ every earlier-placed label = ∅,
   box ⊂ sheet minus margin, and **clearance ≥ 1 px** to all of the above (near-contact counts,
   per tscircuit trace-solver).
3. A clearing candidate must also pass the **tether** (round 5): the label box stays
   within **60 px** (euclidean box-to-bbox gap) of its device's pin-field bbox, and free
   text within 60 px of its source anchor — clearing but drifting is still a violation.
4. **Crowding (round 6):** label-to-label pairs keep **≥6 px** of air (euclidean box
   gap). QA gates still enforce the 1 px collision floor; the fixer's worklist also
   triggers below 6 px (`crowd_fails()`), so a pair cannot ship merely "not touching".
5. First clearing candidate wins (deterministic order); the circuit-draw fixer prefers
   landings with +6 px air before falling back to the clearance minimum.
6. If none clears → place at fewest-violations candidate and emit a **named violation**
   (`label "BIAS" hits wire W12`), which fails QA. `pinned: true` labels are exempt from
   moving but still counted.

This runs **after** routing — never before (omni-schematics #151 lesson).

---

## 6. QA gate (stage 6) — three collision classes, then eyes

`pipeline/qa/qa_collisions.py` parses the final rendered SVG (not the document):

| Class | Test |
|---|---|
| (a) text ↔ text | rect overlap of measured glyph boxes, clearance ≥ 1 px |
| (b) text ↔ wire | each text box vs each wire **segment** (polylines flattened) |
| (c) text ↔ symbol | text box vs symbol-group bbox expanded by its keep-out |
| (d) margins | every text and symbol inside `sheet.size − margin` |

Output format (GRM/mimir style), one line per violation, then totals per class:

```
FAIL qa_collisions: (a)0 (b)2 (c)1 (d)0
  [b] "C2 47µF" touches segment (720,318)-(720,392)
  [c] "R4 130Ω" overlaps symbol R4 bbox [334,206..346,274]
```

Gates to PASS (all must hold):
1. `qa_collisions` totals = 0,
2. `qa_parity` net-by-net == stage-1 (round-trip half B),
3. netlist vs stage-1 incidence unchanged (existing 23↔23 / 19↔19 checks),
4. **PNG opened and visually inspected** — programmatic gates never replace eyes
   (honesty rule; stale image channels must not be trusted as inspection).

---

## 7. Web UI (stage 7)

Evolve the existing `tools/circuit-draw` preview (already live on :8642):

- **Editor pane:** JSON text editor with schema validation on blur (stage 2 errors inline).
- **Preview pane:** debounced server render → SVG, with QA overlay: violations flash red.
- **BOM tab:** table from stage-1 (RefDes, value, package, qty, stage).
- **Export buttons:** SVG · PNG (resvg) · SPICE · service-manual PDF (SVG pages + title block).
- Server: thin FastAPI/Flask wrapper around `pipeline/` (same code path as CLI — the UI never
  has its own render logic).

---

## 8. Milestones

- **M1 (this push):** research logged (`RESEARCH_LOG.md`), this document, and **zero-collision
  re-renders of `la4440` + `vshunt`** with the new QA gate — `outputs/` artifacts + QA report.
- **M2:** stage-1 schema + validator (E01–E07) standalone on the two existing projects;
  round-trip parity gate wired into the build.
- **M3:** symbol-registry import pass (CC0/IEC/IEEE packs) — replace hack faces (two-half pot,
  blank IC) with standardized faces + keep-outs; re-render both projects.
- **M4:** post-routing label placer (§5) replaces hand offsets; QA held at 0 automatically.
- **M5:** UI: editor + preview + BOM + exports.

Each milestone pushes only: `RESEARCH_LOG.md`, `ARCHITECTURE.md`, `outputs/`, `tool_tests/`
(+ pipeline code when it lands, under the same review discipline).
