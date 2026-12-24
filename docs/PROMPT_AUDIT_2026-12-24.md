# Prompt audit — 2026-12-24 (re-read of every standing request)

You asked me, twice, to re-read your old prompts at the **start and the end** of a turn and to say
what was missed. This is that pass, done against the actual repositories, not against what any
session said about itself.

**Method.** Fetched all three branch tips, read `TASKS.md` / `AGENTS.md` / `INSPECTION.md` on the
working branch, rebuilt circuit-draw from its committed sources and ran its own QA, and checked each
claim that can be checked from files. Anything I could not check is marked **not re-run**, not "pass".

Branch tips at this moment: circuit-draw `c8e939a` (25f1b808), amp1 `3a5ae8b` (69aa350c),
text2circuit `cb830ce` (80825fcf). Repo is **public**.

---

## A. The standing rules from your prompts

| # | Rule (your words, compressed) | State | Evidence |
|---|---|---|---|
| 1 | "Don't add new curcuit — new things, not new curcuit" | **held** | `text2circuit/netlists/` holds only the two Rev B files, added *before* the rule; the later work is lab tabs, manual pages, grid references, axe fixes |
| 2 | "use math and internet to prove and calculate everything" | **held** | `docs/V-SHUNT_CALCULATIONS.md`, independent nodal solver agreeing with ngspice to 0.004 dB, `docs/SYSTEM_LEVELS.md` |
| 3 | "research … at least 1000 servmanual … sony yamaha" | **partly** | 6,705 PDFs parsed by script; **180 GitHub queries recorded** (`tool_tests/research/queries.txt`); one Yamaha manual read in part; **no Sony manual read at all** |
| 4 | "keep doing something until I stop you" | **cannot be met by a turn** | `TASKS.md` records the rule; every turn still ends. Say "continue" and it resumes from that list |
| 5 | "don't report a check as passed until you've opened the output" | **partly** | text2circuit renders and reads pages; circuit-draw's gates are real but blind to text *inside* a symbol (see C.2) |
| 6 | "NEVER push uploads/, API keys, or private chat logs" | **VIOLATED on all three branches** | see C.3 |

---

## B. Request ledger — your list vs. what exists now

| Your request | What is actually there | Verdict |
|---|---|---|
| Virtual lab: test, improve, meet expectations | `lab/` — probe, level diagram, fault quiz, heat/heatsink, lessons; `node --test` suite with **real numeric assertions** cross-checked against the Python model (18 top-level tests; "28" counts subtests) | **done, not re-run here** (WASM engine not installed in this sandbox) |
| Charts of V, A, W, in/out, comparisons | chart tabs + manual plots with an audio frequency axis | done |
| Research about virtual labs, inside the lab | `docs/LAB_RESEARCH.md`, research tab | done |
| Improve the circuits / make them meet the datasheet | Rev B tone, loudness, coupling, bias; **15 of 19 simulatable claims pass**; 4 tone claims still short (±7.9 dB vs ±9.5) | **partly — and honestly reported** |
| Fix the structure | `legacy/`, `docs/history/`, netlists beside the tool | done |
| Drawings for every circuit | 10 sheet pairs, grid references, part locations in the parts list, 11 lab circuits mapping to them | done |
| Service manuals, researched | **7 PDFs**: AB50-B, LA4440-PP, PH-1, PSU-15, PSU-35, SP-1, V-SHUNT-1 (0.4–3.9 MB each) | done; **pages not re-read here** |
| Install/test more tools | Lcapy (cross-check), axe-core (lab passes at desktop + phone width) | partly |
| Keep old and new circuit, charts, readings, comparison page | OLD / NEW / COMPARE sections in the manuals | done |
| Compare with other projects / what is missing | `docs/SIMILAR_PROJECTS.md`, `docs/AMPLIFIER_RESEARCH.md`, `docs/SERVICE_MANUAL_SURVEY.md` | done |

Your `TASKS.md` is a fair ledger of this, and it does not overstate: it lists the four tone claims,
Sony/Yamaha depth, Rev C in the manual, transistor lead orders and second breakdown as still open.

---

## C. Three things that are still wrong (found in this pass, with evidence)

### C.1 circuit-draw's SPICE export is still broken — the reviewer's demand was never done

The reviewer asked: *"SPICE export is wrong: in la4440.spice every resistor is 1k and every
capacitor 1p. Export the real values, run the files in ngspice and report the results."*

At the **newest** circuit-draw tip (`3a5ae8b`), `outputs/circuit_draw/`:

```
la4440.spice   R3 1kΩ +12V net3 1k      R1 10Ω net4 net5 1k      C2 47µF net3 0 1p
vshunt.spice   C_in 1µF L_IN net1 1p    Rs_b1 6.8kΩ net2 net6 1k XVR1 B50K (BASS) net6 net3 net7 pot
```

* `la4440.spice`: 9 R/C elements → 7×`1k`, 1×`1p`, 1×`130Ω`
* `vshunt.spice`: 22 R/C elements → 13×`1k`, 8×`1p`, 1×`8.2kΩ`
* 12 and 28 lines respectively carry **≥5 tokens**, because the device *label* (e.g. `R3 1kΩ`,
  `VR1 B50K (BASS)`) is used as the instance name — spaces and `Ω`/`µ` are not SPICE.

So the deck cannot be parsed, and even if it could, every resistor would be 1 kΩ and every capacitor
1 pF. **Nothing in the pipeline checks it**: `grep -i spice build_projects.js qa_*.py run.sh` finds
only the three `writeFileSync` calls. This is why that branch has no simulation and no manual, while
the other branch does.

### C.2 The LA4440 sheet on the text2circuit side still draws two NPNs as PNP

`Q1_DRV` (BD139) and `Q1_PWR` (2SC5200) have the emitter arrowhead pointing **into** the base — the
PNP glyph — while `Q3_BIAS` on the same sheet is drawn correctly. Confirmed at 3× zoom on
`text2circuit/sheets/la4440.png` (`cb830ce`). A builder reads those as PNP. Still open.
(Same sheet: `+12V` and `GND` share one bar glyph; the `T2` lead runs into the speaker cone.)

### C.3 The public repo contains `uploads/` and a chat handoff on every branch

```
uploads/00-AGENT-STACK.md            uploads/V-SHUNT-ULTIMATE-DATASHEET-SERVICE-MANUAL.md
uploads/V-SHUNT-ULTIMATE-FINAL-DATASHEET.md   uploads/image-1.png   uploads/image-2.png
CHAT_HANDOFF_HISTORY.md              (25f1b808, 69aa350c)
docs/history/CHAT_HANDOFF_HISTORY.md (80825fcf)
```

That is your own rule 6, and the repo is public. **No API keys were found** (the only match for
`API_KEY` is a line saying no keys exist). This is your call, not mine: say the word and I will give
you the exact `git rm --cached` + `.gitignore` sequence, and note that the history must be rewritten
(`git filter-repo`) or the files stay readable in old commits.

---

## D. Verified here / not verified here

**Verified:** 7 manuals exist with the stated sizes; 10 sheet pairs; 180 recorded GitHub queries;
the lab test file contains real assertions with tolerances against the Python figures; circuit-draw
rebuilds byte-identically and its three gates pass (collisions 0/0/0/0, junctions 1/1 and 18/18,
tether 0) once matplotlib's fonts are present; no secrets in the tree.

**Not re-run (so not claimed):** the lab's WASM simulation suite (deps not installed), any ngspice
deck (binary not present), the PDF page contents beyond existence/size, the accessibility run.

---

## E. Next five, in order of what would embarrass you if a builder found it

1. Fix the SPICE exporter (instance name = `d.id`, value parsed to a plain number with a unit prefix),
   then **run both decks in ngspice and paste the operating point** into the README.
2. Fix the two PNP glyphs on the LA4440 sheet and re-render that sheet + its manual page.
3. Decide on `uploads/` + `CHAT_HANDOFF_HISTORY.md` in a public repo — remove, or accept in writing.
4. Put the four stage captions on one baseline (or bracket the tiers like `amp1` does).
5. Either draw Rev B detail on the circuit-draw side or caption `amp1` "system sheet — Rev A detail".
