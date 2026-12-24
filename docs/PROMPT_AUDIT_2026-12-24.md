# Prompt audit — 2026-12-24 (re-read of every standing request)

You asked me, twice, to re-read your old prompts at the **start and the end** of a turn and to say
what was missed. This is that pass, done against the actual repositories, not against what any
session said about itself.

**Method.** Fetched all three branch tips, read `TASKS.md` / `AGENTS.md` / `INSPECTION.md` on the
working branch, rebuilt circuit-draw from its committed sources and ran its own QA, and checked each
claim that can be checked from files. Anything I could not check is marked **not re-run**, not "pass".

Branch tips at this moment: circuit-draw `c8e939a` (25f1b808), amp1 `3a5ae8b` (69aa350c),
text2circuit `91f7489` (80825fcf). Repo is **public**.

**Correction, same day.** The text2circuit session checked this audit and was **right on two of the
three drawing claims I made**. Re-measured from the SVG geometry: the LA4440 sheet's transistors are
correct NPN (arrowhead apex points away from the base bar, and all five parts use the identical
glyph); `+12V` is a single bar while `GND` is the three-bar earth; the `T2` leads stop on the speaker
pins and do not enter the cone. Section C.2 below is therefore **withdrawn**, and the score for that
sheet is revised 8.0 → 9.0 in `docs/BRANCH_REVIEW_2026-12-24.md`. C.1 and C.3 stand (C.1 now needs
the qualification recorded under it: runnable decks for the eleven lab circuits were shipped and I
re-ran their test — it passes).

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

## C. Three findings (one withdrawn after the owning session checked it)

### C.1 circuit-draw's own SPICE export is still broken (the lab side is now fixed)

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

So those decks cannot be parsed, and even if they could, every resistor would be 1 kΩ and every
capacitor 1 pF. **Nothing in that pipeline checks them**: `grep -i spice build_projects.js qa_*.py
run.sh` finds only the three `writeFileSync` calls.

And the value bug is not the only reason they cannot run: **none of the three decks contains a
`.model`, `.subckt`, `.include` or a single source** (`grep -c` = 0 for all three), while the decks
call `XU1 … ic_la4440`, `XT1 … xfmr_ct_sec`, `XSPK … spk` and friends. So ngspice would stop on an
undefined subcircuit even with the values corrected. Any fix has to bring model cards and the supply
with it — which is exactly what the lab's `Bench.text('.op')` already does.

**Update (commit `91f7489`, text2circuit branch).** That session then shipped
`text2circuit/netlists/spice/*.cir` — eleven decks with real values, written by
`lab/export.mjs` from the lab's own circuits — plus a lab test that re-generates each deck and runs
it. I re-ran that test here myself (installed `eecircuit-engine`, ran
`node --test --test-name-pattern="exported SPICE deck"`): **1 pass, 0 fail**. The decks are valid,
runnable SPICE. Two honest qualifications: they cover the eleven *lab* circuits, not the drawn
circuit-draw schematics, and the test compares each deck with the netlist it was generated from, in
the same simulator — it proves the deck parses and solves, not that it matches a bench measurement.
`circuit-draw`'s own exporter (still live on `69aa350c`, not only the `legacy/` copy) is unchanged.

### C.2 ~~The LA4440 sheet draws two NPNs as PNP~~ — withdrawn

The other session zoomed in, said NPN, and it is right. From the SVG: `Q1_DRV`'s arrowhead is
`polygon 737,144 725,142 732,132` and `Q3_BIAS`'s is the same triangle translated by +(100,600);
the apex sits on the emitter lead pointing away from the base bar. NPN, all five transistors.
`+12V` is one bar (104→136 @ y=390), `GND` is the three-bar earth (32/20/8 px), and the `T2` leads
end on the speaker pins at (1550,520)/(1550,560). I read a raster crop instead of the coordinates
and got it wrong; the sheet is fine.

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
tether 0) once matplotlib's fonts are present; **the eleven exported SPICE decks regenerate and run
(`node --test --test-name-pattern="exported SPICE deck"` → 1 pass, 0 fail)**; the LA4440 sheet's
symbol geometry read from the SVG (arrows, rail/gnd glyphs, speaker pin landings); no secrets.

**Not re-run (so not claimed):** the rest of the lab's simulation suite, the PDF page contents beyond
existence/size, the accessibility run, and the manual chapters' numbers.

---

## E. Next four, in order of what would embarrass you if a builder found it

1. Fix circuit-draw's own exporter (instance name = `d.id`, value parsed to a plain number with a
   unit prefix), then run its decks and paste the operating point into the README — the lab side
   already proves this is doable.
2. Decide on `uploads/` + `CHAT_HANDOFF_HISTORY.md` in a public repo — remove, or accept in writing.
3. Put the four stage captions on one baseline (`amp1`) — the remaining circuit-draw layout nit.
4. Either draw Rev B detail on the circuit-draw side or caption `amp1` "system sheet — Rev A detail".
