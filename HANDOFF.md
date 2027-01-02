# HANDOFF: read this first

For any AI or new chat that takes over. Written 23 December 2026 on branch
`arena/80825fcf-for-ai-rewrite-name-leter`.

**Paste this into a new chat:**

> Read HANDOFF.md in this repository. Follow its rules. Do only the next unfinished step of its plan,
> show me proof, then stop. Reply in simple English.

## 1. What this project is

A free web app: circuit description or netlist → checked circuit → clean, **editable** schematic →
mistakes, simulation, service manual. The goal is a professional schematic editor, not only an automatic
wire arranger.

- App: `t2m/` (TypeScript). Live page: https://ranag0786.github.io/for-ai-rewrite-name-leter/
- Specification: `t2m/SPEC.md` (never edit unless the owner asks). Decisions: `t2m/DECISIONS.md`.
  State of milestones: `t2m/STATUS.md` (older than this file where they differ).
- The rest of the repository (`text2circuit/`, `lab/`, `legacy/`, `TASKS.md`, `PROJECT_STATUS.md`) is
  earlier work. Do not change it unless asked.

## 2. The owner's rules

1. Never break the existing working Classic layout.
2. Never sacrifice electrical correctness for visual beauty.
3. Work one task at a time. Show proof, push, check the live page, stop.
4. Write failing tests before fixing bugs.
5. Test on mobile, not just desktop.
6. Show actual before/after drawings.
7. Push changes only after tests pass.
8. Verify the live website before claiming deployment.
9. Never pretend something was tested when it was not.
10. Keep a record of completed tasks and remaining problems (update this file).

Also said earlier, still in force:

- Keep both layouts selectable; do not remove the current one.
- Do **not** start "Step 1" (the Smart layout) until the owner says so.
- Drawings must come out well by algorithm, not by hand fixes per circuit
  ("we cant babysit ai in every circuit to fix it").
- Improve one thing only if it does not break others.
- Online research is allowed when unsure.
- The owner writes informal English and often reads on a phone: answer short and simply.

## 3. Where it stands

"Tested" means by automated tests and a phone-width browser (390 px). **No real phone has been used.
Nothing is bench tested.**

| Wanted | State |
|---|---|
| Router and junction dots | Done, tested (`dots.test.ts`, `route.test.ts`). Dots at joins, plain crossings |
| Automatic GitHub deployment | Done for this branch and `main` only (`.github/workflows/t2m.yml`): test, build, publish, then check the live page |
| Zoom, pinch, pan, Fit, full size | Done |
| Tap a part, wire or problem | Done |
| Drag, rotate, undo, redo, reset, saved places | Done. Not for several boards or sheets. Chips and connectors cannot be turned. Undo is lost on reload |
| Editing the circuit itself (add or delete parts, draw wires, change a value by tapping) | **Not built.** Only by editing the text |
| Live updates (redraw while typing) | **Not built.** The user presses "Check and draw". (A "new version" reload notice exists) |
| Download drawing, manual, SPICE | Done |
| Rating checks (resistor power, capacitor voltage, LED current) | Done. Other mistake checks not built |
| Second "Smart" layout | Not started. Prototype kept in `t2m/autolayout/`, unused |

Drawing quality, by circuit type:

- Dividers, filters, transistor stages: good. Supply-to-ground chains stand in one column.
- Regulator chips (pins SW, LX or FB): each chip has its own block, inputs left, output right
  (`src/core/chips.ts`).
- Op-amp circuits: rows (`src/core/stage.ts`); tone control still lopsided, no pin numbers, no output mark.
- Differential pairs, push-pull stages, other chips, large circuits (35 parts): **weak**.

## 4. Plan, one step at a time

Do the first unfinished step only.

1. [-] **Skipped: the owner said no** (23 Dec 2026) to a pull request into `main`. Do not open one or touch
   `main` unless the owner asks. Continue on this branch. A new chat on a different branch will **not
   deploy** until its branch name is added to `.github/workflows/t2m.yml`: tell the owner when that happens.
2. [ ] **Live redraw** while typing (wait for a pause; keep the last good drawing while the text is
   broken). Done when: a phone-width browser test edits a value and sees it without pressing the button.
3. [ ] **Change a value by tapping the part.** The circuit file stays the only source of truth.
4. [ ] **Add and delete parts, connect pins by tapping.** Split into small tasks first.
5. [ ] **Audio amplifier blocks:** differential pair, push-pull output, drawn symmetrically. Use a new
   block only where it has no more crossings and bends than before.
   Test circuit: `t2m/problem/diffpair.json`; ours is bad on it, NetlistDraw's is good
   (`t2m/screenshots/other-tools-diffpair.png`). Start from NetlistDraw's rule for mirrored pairs (MIT).
6. [ ] **Drawing leftovers:** RV1 crowded dots, NE555 CTRL crossing, tone control, output marks.
7. [ ] **Step 1, Smart layout** (only when the owner says). Add beside Classic with a switch; Classic stays
   default and unchanged. Worker, progress, Cancel. Prototype results on 23 Dec 2026: mostly worse than
   Classic and 14–159 s, so read section 6 first.
8. [ ] Rest of `t2m/SPEC.md`: more parts (transformer, relay, JFET), more mistake checks, charts, manual.

Ideas from other projects: `t2m/RESEARCH.md` and `docs/BLUEPRINT_other_AI.md` (advice only; it asks for
much that exists, and parts of it such as "via minimization" do not apply to schematics).

**Done out of order (owner asked, 24 Dec 2026): drawing engine menu.** Ours (default), NetlistDraw and
netlistsvg, in `t2m/src/app/engines.ts` and `OtherDrawing.tsx`; tests `tests/engines.test.ts`,
`e2e/engines.spec.ts`. **tscircuit** was added too (24 Dec): own folder `t2m/vendor/tscircuit` with its own lock file, built by
`t2m/scripts/vendor.js` before dev, test and build; PCB/3D code is left out; ~2.8 MB compressed, loaded only
when picked. It draws net labels instead of long wires. The other engines are experiments: only a check that every part name appears, no
read-back of wiring, no tap or move, and downloads stay Ours. The differential pair in Ours is not improved yet.

## 5. Known problems

- Turning or moving some parts is refused ("move the parts further apart"): e.g. Q1 on the amplifier,
  D1 on the buck test circuit, a small move of RV1 on the CA-869K.
- The boost test circuit takes about 3 s to draw.
- Op-amp model is ideal; chips are not simulated.
- **CA-869K circuit (`t2m/problem/ca869k.json`): do not build it or connect it to an LCD.** Hand
  calculation, assuming the XL6009 feedback voltage is 1.25 V: RV1 at one end can drive VGH far too high
  (needs a series resistor), and the VGL feedback works the wrong way round (needs a different circuit).
- An earlier note says an OpenRouter API key was once pasted into a chat. Revoke it if not done.

## 6. History: what the owner asked and what was done

From this repository (git log, `TASKS.md`, `docs/history/`) and the chat that wrote this file. Chats with
Claude or other assistants are **not** available here and are not included. Quotes are the owner's words.

| Owner asked | Done |
|---|---|
| (Earlier) schematics, service manuals, a virtual lab, research | `text2circuit/`, `lab/`, `docs/`; see `TASKS.md` and `docs/history/` |
| A prompt for a text-to-circuit app | `docs/FINAL_PROMPT.md`, saved as `t2m/SPEC.md` |
| Build it milestone by milestone | M0, M1: checker, simulator, drawing, manual, web page |
| Make weak parts better | Diodes, transistors, layout, fault table, more test circuits, NE555, op-amp, potentiometer, switch |
| Drawings look "in pieces" | Real supply and ground lines; every connection wired; sheet with title block |
| Work like a real editor | Router and dot fixes, drag, rotate, undo, saved places, pinch, tap, auto deploy, live-page check |
| Rating checks (M3 part 1), drag bug | Done |
| A multi-step prompt with `autolayout.zip`; "STEP 0" | LED and pot check; prototype added unused |
| CA-869K circuit and a connector error | Clearer error; circuit added; dangers reported |
| "improve yours drawing then ill tell u to do step1" | Chip symbols no longer overlap; divider and emitter parts in columns; straighter signal line. Cost: slower (amplifier 0.2 s → 0.8 s), Q1 turn refused |
| "see yours mistakes in image ... improve it only if it dont braks others" (screenshots, XL6009 references) | One line width; stray supply stub removed. A pin-side change made CA-869K worse, so it was undone |
| "do next thing", "what should do ... reseach online gethub repos" | Read other projects, ran the prototype, advised chip layout before Step 1 |
| "dig them ... eat them and become diamond" | `chips.ts`: CA-869K crossings 1 → 0, bends 27 → 24; boost and buck test circuits; only CA-869K changed |
| "???" | Explained in simpler words how to see the change |
| "Update your master agent or prompt ... so ve can do setp by step ... cloude and new chat has reched there limits" | This file |

Honest notes on the rules: tests were not always written before fixes, and one commit was once made
before the full test run (it had a crash, fixed before pushing). Follow rules 4 and 7 from now on.

## 7. How to work

```
cd t2m && npm ci
npm test            # all unit tests
npm run trace       # requirement checks
npm run build
npm run e2e         # browser tests, 1300 px and 390 px
npm run dev         # local page
node cli/t2m.ts draw problem/ca869k.json -o out.svg
gh run list --limit 1   # then: gh run watch <id> --exit-status
```

The "live" job in GitHub Actions opens the published page and checks it is the pushed commit. If the
sandbox cannot open the page itself, that job is the only proof of deployment: say so.
