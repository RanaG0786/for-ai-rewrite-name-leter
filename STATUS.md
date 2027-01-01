# Status

## M0 — Arena preview accepted; GitHub Pages excluded by owner

### Owner decision

Do **not** publish to GitHub Pages. Use only the **CircuitLens Website** Arena preview on port 3000. M0 was completed under this decision; the owner subsequently authorized M1.

### Works and proof

- `SPEC.md` matches the uploaded master prompt exactly.
- Push test `b1c23f7`; preserved application baseline `041c126`; M0 tooling/research `278b7ca`; fail-closed DSL fix `0ed1c1c`.
- CI run `53063269223` passed on code commit `40d2ced`; this owner-decision update does not change application code.
- A review run passed **18/18 tests**, the static/CLI build, and the elkjs/ngspice trials.
- The Arena preview passed OP/AC/TRAN browser simulation checks and three new input probes.
- Desktop 1300 px and mobile 390 px screenshots were visually inspected; page-level horizontal overflow was absent.
- The M0 trial uses the existing RC example. At the end of M0, no M1 feature had been started.

### Known limitations

- There is no committed Playwright/browser test in `.github/`, `tests/`, or `scripts/`; earlier browser checks were external `/tmp` scripts, not CI evidence.
- The UI simulation requires `npm start`; the Arena preview provides that server.
- Numeric DSL pin names such as `1=OUT` remain unsupported. Malformed DSL fails closed instead of validating a partial circuit.

### Exact next step

M0 preview verification was complete under the owner’s publication decision. The owner then explicitly requested M1; its status is below.

## M1 — thin path completed

### Implemented

- Added the `t2m validate | check | draw | sim | manual | inspect` adapter with JSON output and non-zero error exits; retained the original CLI commands.
- Added explicit top-level `no_connect` endpoint handling, strict due-ID tests, deterministic simulation headers, and `npm run trace` coverage enforcement for D1–D4/A1 and G1/G2/G5.
- Added bracketed M1 tests for schema errors, quantities, net/value errors, reproducibility, CLI behavior, and the owner’s fixed calculations.

### Verification

- M0 was re-checked before M1: 18/18 tests passed at `b48c808`; CI run `53064302428` was green.
- Commit `3d14a4e`; CI run `53065125730` passed npm ci, tests, trace, build, and trials.
- Fresh clone `/tmp/circuitlens-m1-fresh-OjcBTl/repo` passed npm ci, **27/27 tests**, trace, `STATIC_SITE_OK`, and elkjs/ngspice trials; its Git status was clean.
- Arena preview passed real OP/AC/TRAN UI simulations. The 1300 px and 390 px screenshots were visually inspected; neither had page-level horizontal overflow. Browser scripts remain external `/tmp` checks, not committed CI tests.
- Three new live probes passed: a 5 V/2 kΩ/3 kΩ divider gave 3 V and 1 mA; a 2 kΩ/47 nF RC simulated; malformed input returned located errors and fixes. A live `no_connect` check also passed with labeled-pin layout.

### Known limitations and next step

- M1 only; M2–M7 remain not started. Numeric DSL pin names such as `1=OUT` remain unsupported, and malformed DSL still fails closed.
- Stop at M1 unless the owner requests a correction or the next milestone.
