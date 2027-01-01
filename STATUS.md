# Status

## M0 — Arena preview accepted; GitHub Pages excluded by owner

### Owner decision

Do **not** publish to GitHub Pages. Use only the **CircuitLens Website** Arena preview on port 3000. Do not start M1 unless the owner explicitly requests it.

### Works and proof

- `SPEC.md` matches the uploaded master prompt exactly.
- Push test `b1c23f7`; preserved application baseline `041c126`; M0 tooling/research `278b7ca`; fail-closed DSL fix `0ed1c1c`.
- CI run `53063269223` passed on code commit `40d2ced`; this owner-decision update does not change application code.
- A review run passed **18/18 tests**, the static/CLI build, and the elkjs/ngspice trials.
- The Arena preview passed OP/AC/TRAN browser simulation checks and three new input probes.
- Desktop 1300 px and mobile 390 px screenshots were visually inspected; page-level horizontal overflow was absent.
- The M0 trial uses the existing RC example. No M1 feature was started.

### Known limitations

- There is no committed Playwright/browser test in `.github/`, `tests/`, or `scripts/`; earlier browser checks were external `/tmp` scripts, not CI evidence.
- The UI simulation requires `npm start`; the Arena preview provides that server.
- Numeric DSL pin names such as `1=OUT` remain unsupported. Malformed DSL fails closed instead of validating a partial circuit.

### Exact next step

M0 preview verification is complete under the owner’s publication decision. Stop here unless the owner explicitly requests a specific correction or M1.
