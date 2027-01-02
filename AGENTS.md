# Persistent Project Instructions

**Working on the web app (`t2m/`)? Read [HANDOFF.md](HANDOFF.md) first. It replaces the notes below for the app;
the notes below are about the earlier Schemdraw work.**

**First and last step of every turn: read [TASKS.md](TASKS.md), the owner's open requests.**

This project generates electrical schematics with Schemdraw. These instructions
must be read at the start of every work session, before editing files.

## Drawing inspection (required)

Read `INSPECTION.md` before editing any drawing and follow it before reporting it done.
The current generator is `text2circuit/` (see its `README.md`).

## Start-of-session checklist

1. Inspect the actual workspace and list its files.
2. Read this file, `PROJECT_STATUS.md`, and `schemdraw_reference.md`.
3. Inspect the current Python source, SVGs, and PNGs before changing anything.
4. Treat the status file as a work log, not proof: verify the files and results
   yourself.
5. If a required source image, netlist, or project file is missing, say so. Do
   not reconstruct it from memory or silently invent details.

## Research-first rule (standing user instruction)

- Whenever hitting a problem, **research first** instead of guessing a full
  solution from scratch: search widely (user target: open/read up to 50 sites
  to find ready-made OSS tools, examples, and documented patterns), record all
  findings in the separate reference file (`/home/user/schemdraw_reference.md`),
  and read that file at the start of every prompt before acting.
- Record external datasheets/sources in `docs/SOURCE_REGISTER.md` and separate
  "shown in user's schematic/manual" from "independently confirmed by external
  source."

## Forensic schematic extraction rules

- Use strict visual grounding for as-drawn reconstructions; mark uncertain
  readings as `[UNCLEAR: best visual reading]`.
- Keep original user-provided files in `/home/user/uploads/` unchanged.
- Document discrepancies and open audit questions in `docs/ISSUE_LEDGER.md`.
- Label every conclusion as visual extraction, calculation, simulation,
  datasheet check, or measurement. Do not claim production-ready status without
  traceable bench data.

## Project goal

Build and maintain a simple, reusable, netlist-driven schematic generator.
Use it for the existing LA4440 push-pull schematic and V-SHUNT preamp
(left-channel) schematic, if those files are present.

Files of the first generator (now under `legacy/` in the repository; the current tool is `text2circuit/`):

- `schematic_generator/` (`__init__.py`, `model.py`, `symbols.py`, `validate.py`, `layout.py`, `router.py`, `render.py`, `qa.py`)
- `examples/la4440_pushpull.py`
- `examples/vshunt_preamp_left.py`
- `schematic_qa.py`
- `build_schematic.py`
- `build_vshunt.py`
- `schematic_final.svg` / `schematic_final.png`
- `vshunt_schematic.svg` / `vshunt_schematic.png`
- `schemdraw_reference.md`

These names are not proof that every output is correct. Always check the
workspace. If any preview appears black or blank, treat rendering as **failed**
until the actual output is checked and is legible.

## Electrical correctness rules

- The explicit component-and-net model is the source of truth for connectivity.
  Coordinates are for drawing only; they must never determine electrical
  connections.
- Do not change circuit topology to make the drawing look better.
- Do not substitute a familiar or datasheet circuit for what the supplied
  image or verified netlist shows.
- Use actual symbol pin anchors and explicit pin-name mappings. Do not guess
  pin positions from symbol centers.
- Represent intentionally unused pins as explicit no-connects.
- Add junction dots only where the netlist says conductors connect.
- Make every non-connecting wire crossing visually unambiguous. Avoid crossings
  where practical.
- If a component value, pin, connection, or crossing is unclear, report the
  uncertainty and ask for clarification when it affects correctness.
- Never claim electrical verification based only on visual appearance.

## Default schematic layout

Use a clean, readable layout as a starting point, not as a constraint that
overrides the circuit:

- Signal flow generally goes left to right.
- Group related components into functional stages.
- Put repeated channels in consistent rows.
- Put supply rails above the circuit and returns below it when appropriate.
- Keep feedback and control paths visible and easy to trace.
- Keep connectors near page edges and output loads near the output stage.
- Support split, negative, isolated, and multiple supplies; do not assume every
  circuit has only `+V` and `GND`.
- Use named nets instead of very long wires where they improve readability.
- Leave useful whitespace and page margins. Do not hard-code page bounds that
  clip labels or symbols.
- Allow small manual placement overrides when automatic placement is poor.

## Drawing and routing rules

- Draw resistors and other components as normal fixed-size symbols with wires
  to their terminals. Do not stretch a component across a large gap.
- Route wires orthogonally by default.
- Do not route wires through component bodies or text.
- Verify symbol orientations and pin locations from the actual Schemdraw
  anchors.
- Keep labels clear of wires, dots, symbols, and page edges.
- Do not rely on color alone to indicate connectivity. The drawing should remain
  understandable in grayscale.
- Keep the code small and understandable. Prefer a few focused modules over an
  unnecessarily large framework.

## Rendering and visual QA

A successful file write is not proof that a schematic rendered correctly.

For every requested schematic:

1. Generate both SVG and PNG.
2. Use a white page background (explicit `<rect data-qa-bg="white" ...>` in SVG
   and `background_color="white"` in PNG export) and visible dark symbols, wires,
   and text.
3. Open or otherwise inspect the actual rendered PNG. Do not claim visual
   inspection unless it was actually performed.
4. Confirm the preview is not blank, nearly all one color, clipped, or too
   small to read.
5. Check page margins, label collisions, symbol integrity, wire routing,
   junction dots, and non-connecting crossings.
6. Confirm that SVG and PNG depict the same schematic.
7. Run available checks and report which ones passed, failed, or were not run.
8. If rendering or visual inspection is unavailable, state that clearly.

## Simple UI, if an editor interface is being built

Use a clean, restrained light interface:

- Top: Open/Save, Import, Auto Layout, Validate, Export.
- Left: project, component, and net list.
- Center: white schematic canvas with pan and zoom.
- Right: selected component properties and pin/net details.
- Bottom: validation errors, warnings, and render status.

Do not build a complex interface unless requested.

## Completion and honesty

- Make the requested changes in the actual workspace; do not only describe a
  plan.
- Preserve the original verified connectivity.
- Do not claim files were created, tests passed, or previews inspected unless
  those actions actually happened.
- At completion, provide changed file paths, output paths, checks performed,
  visual QA results, and unresolved issues.
- Update `PROJECT_STATUS.md` before ending the task.
