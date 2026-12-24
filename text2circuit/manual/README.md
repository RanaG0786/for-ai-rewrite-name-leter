# Service manual generator

`./run.sh` simulates the circuits with ngspice and writes seven manuals to `pdf/`: V-SHUNT and LA4440
(old and new), amplifier, phono stage, both supplies and speaker protection.

- `spice.py`: netlist from `../specs/*.json`, models, batch runner (`sim.mjs`).
- `doc.py`: PDF layout; schematics go through the same drawing QA as `../build.py`.
- `vshunt_manual.py`, `la4440_manual.py`: analyses and manual text.
- `../../lab/report.mjs` + `blocks_manual.py`: lab checks, curves and part faults, then the other five manuals.
- `pages.py`: renders a PDF to images so every page can be looked at.

The finding texts name specific parts and causes. If a circuit changes, read them again.
The claimed values in `spec_checks` are copied by hand from
`uploads/V-SHUNT-ULTIMATE-FINAL-DATASHEET.md`.
