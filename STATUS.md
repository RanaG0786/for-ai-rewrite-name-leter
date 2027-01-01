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

- M1 remains complete; M2 is being implemented one requirement at a time, with W1, W2, W3, and the approved W4 geometry round trip below. W5–W7 remain not started. Numeric DSL pin names such as `1=OUT` remain unsupported, and malformed DSL still fails closed.
- Stop at M1 unless the owner requests a correction or the next milestone.

## W1 — symbol library and current-source artwork update (local)

### Implemented

- Added the missing W1 symbol definitions and artwork: bridge rectifier, JFET, current source, microphone, generic IC box, multi-unit IC unit, and multi-pin connector.
- Refined the bridge into four diode symbols, replaced the JFET emitter-like arrow with a gate arrow, added microphone grille/wave detail, and increased label clearance after high-zoom visual review.
- Replaced the current-source artwork with a normalized adaptation of Chris Pikul's MIT-licensed `Source-COM-Current.svg`; the pinned source and license are recorded in `NOTICE.md`. Retained the existing speaker artwork after rejecting candidates whose terminal layout did not match the fixed pins.
- Added fixed pin geometry for the new symbols and optional `CT` support on `transformer`; `transformer_ct` remains supported.
- Added explicit user-supplied `properties.pinout` tables for `ic`, `ic_unit`, and `connector`. Missing, duplicate, or unknown pin declarations fail closed; physical pin numbers are never guessed.
- Added ground/supply marker rendering through explicit one-pin `port` records and X markers for `no_connect` endpoints. DSL now accepts alphanumeric pin names such as `ac1` and optional `CT`; numeric-only DSL pin names remain unsupported.
- Documented the W1 symbol and pin-table formats in `README.md`.

### Verification

- `node --test tests/w1-symbols.test.js`: **3/3 passed**.
- `npm test`: **31/31 passed**.
- `npm run trace`: `TRACE_OK M1: D1, D2, D3, D4, A1, G1, G2, G5.`
- `npm run build`: `STATIC_SITE_OK` and the CLI divider build succeeded.
- Restarted the preview server as `circuitlens-w1-preview-5eb65e20` on port 3001. A direct browser check loaded an 11-part W1 review circuit with 4 nets and 0 errors; the symbols were present after Fit, and the 100%, Fit, and high-zoom screenshots were visually inspected.
- After the internet-artwork adaptation, restarted the preview as `circuitlens-w1-internet-artwork--4647891c` on port 3001. The browser check again loaded 11 parts, 4 nets, and 0 errors with no page/console errors; it confirmed the MIT-artwork marker and visually inspected the Fit view and high-zoom current source.
- Review artifacts: `review/w1-review.png`, `review/w1-review.json`, `review/w1-bridge-zoom.png`, `review/w1-jfet-zoom.png`, `review/w1-microphone-zoom.png`, `review/w1-ic-zoom.png`, `review/w1-internet-artwork.png`, `review/w1-current-source-zoom.png`, and `review/w1-internet-review.json` (untracked review files, not generated build output).
- No new commit, CI run, or Arena embedded-preview verification is claimed.

### Component-by-component zoom review (capture only)

- Re-rendered the same 11-part review circuit and captured each component individually in order: V1, R1, D1, C1, I1, MIC1, U1, J1, J2, J3, J4. Files are `review/w1-component-<ref>.png`; the ordered observations are in `review/w1-component-zoom-index.json`.
- This was a capture-and-inspection pass only; no artwork fixes were applied. Open visual findings are D1's bottom `-`/GND collision, U1's left `2`/VCC collision and repeated box labels, J1's repeated pin numbers, J2's tight S/GND labels, J3's unclear ground orientation, and MIC1's wave/lead intersection.

### Earlier artwork review limits

- The component zoom observations remain capture-only findings; they were not treated as W5 collision testing.

## W1 — full tscircuit catalog integration (local)

### Implemented

- Added the owner-selected full `tscircuit/schematic-symbols` catalog at pinned commit `964517cd52d0345f83ae27b111aa58aef052a995` (package `0.0.252`, MIT). All **445 orientation variants** are in `src/tscircuit-catalog.js`; the input panel provides search, port-labelled previews, and apply/clear actions.
- Added explicit fixed-family and pin-alias mappings in `src/tscircuit.js`, plus an explicit `properties.pinout` port override for fixed types when aliases are insufficient. Existing W1 artwork remains the default, and `properties.symbol_variant` is opt-in. Applying a variant preserves part values, pins, and nets.
- Added the owner-approved battery/inductor mapping increment: six battery variants map `p`/`n` to ports `1`/`2` from the long/short plate evidence, and four inductor variants map `a`/`b` to ports `1`/`2`. No new package or artwork was copied; ambiguous op-amp, potentiometer, transformer, and current-source mappings remain explicit-pinout-only.
- Added the generic `library_symbol` drawing record (reference prefix `X`) with a complete user-supplied `properties.pinout` port mapping. Every port must be mapped exactly once; `usbc` is supported as port-less artwork with an empty table. Unknown, missing, duplicate, or ambiguous mappings fail closed with `LIB-001`/`LIB-002`.
- Added fail-closed layout integrity: missing, unknown, or duplicate placements produce located `LAY-005`–`LAY-007` errors; labeled-pin fallback rejects inferred wires/grounds; wired layouts reject malformed wires, unknown or pin-mismatched net names, and invalid ground-pin references (`LAY-008`–`LAY-011`). The SVG renderer refuses invalid layouts instead of silently omitting parts or drawing false connections. Labeled-pin remains the documented net-label view, not an independent geometry round trip.
- Fixed schema-version normalization: a supplied `schema` is preserved instead of being rewritten to `circuitlens/1`, so unsupported versions, `null`, and non-string values produce located `SCHEMA-001` errors. An omitted schema retains the existing `circuitlens/1` default for compatibility.
- Added DSL `symbol_variant=<variant>` for compatible fixed types. Numeric-only DSL pin names and generic pinout tables still require JSON.
- Updated only the existing series, RC, and divider candidates to land on actual selected variant ports with straight or one-bend orthogonal connections. A candidate guard sends vertical, reversed, and same-edge terminal layouts to labeled-pin fallback. No general router, independent geometry round trip, collision testing, or viewer expansion was added.
- Documented the format, mapping policy, scope, and upstream MIT notices in `README.md`, `RESEARCH.md`, `DECISIONS.md`, and `NOTICE.md`.

### Verification

- `node --test tests/tscircuit-symbols.test.js`: **5/5 passed**, including all 445 previews, explicit generic pinouts, and the 10 new fixed mappings.
- `npm test`: **45/45 passed**, including the layout-coverage/adversarial wiring, supplied-schema-version, and W2 geometry regressions.
- `npm run trace`: **45/45 passed**, `TRACE_OK M1: D1, D2, D3, D4, A1, G1, G2, G5.`
- `npm run build`: `STATIC_SITE_OK` and the CLI divider build succeeded; `git diff --check` passed.
- A CLI `check - --json` probe with `schema: circuitlens/2` exited **1** and returned `SCHEMA-001` at `schema` with the expected fix; the current-schema and omitted-schema compatibility cases are covered by the D1 regression.
- The generic `library_symbol` path also passed a CLI `build`: canonical circuit JSON, SVG with the selected variant, BOM, netlist, both manuals, and report were written with the explicit pins and nets retained. This probe used the catalog's actual `1`/`2` port labels, not CircuitLens pin aliases.
- A separate CLI smoke with `battery_right` and `inductor_right` passed all seven output files and retained both variants, pins, and nets; its SVG contained no `NaN`, `undefined`, or `Infinity` (`/tmp/circuitlens-library-mapping-smoke`).
- Fresh-browser check on port 3001 passed: **445 catalog options**, apply/clear, unchanged pins/nets, incompatible mapping blocked, USB-C artwork loaded, **0 page/console errors**. Artifacts are `review/tscircuit-catalog.png`, `review/tscircuit-applied.png`, and `review/tscircuit-browser-review.json` (untracked review files).
- A 390×844 mobile browser check also passed with **0 errors** and no page-level horizontal overflow; `review/tscircuit-mobile.png` and `review/tscircuit-mobile-review.json` record it.
- `sw.js` was bumped to `circuitlens-shell-v11` for the W2 checkpoint so the updated pin adapter and W2 rendering modules were also the offline fallback; earlier v9/v10 shell checks remain historical, and the current W3 shell is v12 below.
- After the mapping increment, a Chromium probe passed **445 catalog options**, battery and inductor apply, unchanged electrical parts, automatic series routing, incompatible op-amp blocking, and clear behavior with **0 page/console errors**. The rendered screenshot was inspected; temporary evidence is `/tmp/circuitlens-battery-inductor.png` and `/tmp/circuitlens-battery-inductor-review.json`.
- After the layout and schema validation fixes, a fresh Chromium probe again passed **445 catalog options**, battery/inductor apply and clear, unchanged electrical parts, automatic series routing, incompatible op-amp blocking, and **0 page/console errors**. The updated screenshot was visually inspected; evidence is `review/layout-safety-browser.png` and `review/layout-safety-browser.json` (copied from `/tmp/circuitlens-battery-inductor.png` and `/tmp/circuitlens-battery-inductor-review.json`).
- The existing W1 focused suite remains **3/3 passed** within the full suite. No commit, push, CI run, or Arena embedded-preview verification is claimed for this integration.

### W1 remaining limitations

- At the W1 checkpoint, W3–W7 were not complete. W3 is now recorded below; W4–W7, V1–V4, and G8 remain incomplete. The earlier D1/U1/J1/J2/J3/MIC1 visual findings remain open review observations, not fixed collision tests. Independent W4 geometry/round-trip verification remains separate.

## W2 — symbol geometry tests (local)

### Implemented

- Added `tests/w2-geometry.test.js` with independent SVG coordinate checks for NPN arrow-out, PNP arrow-in, diode anode-to-cathode direction, and polarized-capacitor `+` placement.
- Covered rotations **0, 45, 90, 180, 270, 360, and -90 degrees**, plus layout-only mirrors `true`/`x`/`horizontal`, `y`/`vertical`, and `both` across the fixed symbol families and all **445** pinned catalog variants.
- Corrected transistor arrow geometry by deriving both arrowheads from the emitter branch; NPN points away from the base and PNP points toward it.
- Added finite general-angle rotation math and matching mirror transforms for pins and artwork. Mirrored artwork text is compensated so glyphs remain readable. Invalid rotation/mirror placements fail closed with `LAY-012`; mirroring a routed placement without updating its wires is also blocked.
- Bumped the offline shell to `circuitlens-shell-v11` because shared rendering modules changed.

### Verification

- `node --test tests/w2-geometry.test.js`: **6/6 passed**.
- `npm test`: **45/45 passed**.
- `npm run trace`: **45/45 passed**, `TRACE_OK M1: D1, D2, D3, D4, A1, G1, G2, G5.` `npm run build` passed with `STATIC_SITE_OK` and the CLI divider build; `git diff --check` passed.
- The catalog transform probe rendered **8,900** variant/rotation/mirror combinations with **0 failures**; the same matrix is covered by the W2 regression test.
- A fresh Chromium probe after W2 passed **445 catalog options**, battery/inductor apply and clear, unchanged electrical parts, automatic series routing, incompatible op-amp blocking, and **0 page/console errors**.
- The fresh offline check confirmed `serviceWorker: circuitlens-shell-v11`, all three tscircuit modules cached, and **0 errors** (`/tmp/circuitlens-sw-check-v11.mjs`).
- Visually inspected corrected NPN/PNP arrows, diode rotations/mirrors, and polarized-capacitor rotations/mirrors. Reference/value labels remained readable; evidence is `review/w2-transistors.png`, `review/w2-mirrors.png`, and `review/w2-diodes.png`.
- At the W2 checkpoint, no W3 wire-crossing, W4 independent round-trip, W5 collision, or viewer work was claimed.

### W3 follows

- The owner approved W3 after W2. Its implementation and verification are recorded below. At that checkpoint W4 was the next single requirement; W4 is now recorded separately below.

## W3 — horizontal/vertical wires and junctions (local)

### Implemented

- Added `src/wire-semantics.js` and `tests/w3-wires.test.js`. Every wire segment is checked for horizontal/vertical geometry; diagonal and zero-length segments fail closed.
- Added explicit `layout.junctions` dot records. Same-net tees and shared endpoints connect geometrically; four-way crossings, including polyline-vertex crossings, require an explicit dot.
- A dot joins only incident wires with one net. Different-net, malformed, off-wire, and mislabeled dots return located `LAY-013` errors. Pin landing and net connectivity now use the same wire graph as SVG junction rendering.
- Kept the existing series, RC, and divider router unchanged. No general router, layout overlay, W4 round trip, W5 collision work, or LA4440 redraw was added.
- Bumped the offline shell to `circuitlens-shell-v12` and added `src/wire-semantics.js` to the cached shell.

### Verification

- `node --test tests/w3-wires.test.js`: **7/7 passed**.
- `npm test`: **52/52 passed**.
- Focused coverage includes diagonal rejection, undotted same-net and different-net crossings, dotted same-net crossings, different-net dot rejection, T-junctions, polyline vertices, and malformed/off-wire/mislabeled dots.
- `npm run build`: `STATIC_SITE_OK` and the CLI divider build succeeded. `npm run trace`: **52/52 passed**, `TRACE_OK M1: D1, D2, D3, D4, A1, G1, G2, G5.` `git diff --check` passed.
- Restarted the port **3001** preview so the server loaded the W3 modules. The API divider check returned `layout: divider` with **0 layout errors**; a fresh Chromium regression passed **445 catalog options**, battery/inductor apply and clear, unchanged electrical parts, automatic series routing, incompatible-mapping blocking, and **0 page/console errors**.
- A fresh offline check confirmed `serviceWorker: circuitlens-shell-v12`, the catalog modules and `src/wire-semantics.js` cached, and **0 errors** (`/tmp/circuitlens-sw-check-v12.mjs`).

### W4 checkpoint

- At the W3 checkpoint, W4 independent geometry round-trip was the next single requirement. W4 is now implemented and verified below; W5–W7 remain separate and unauthorized.

## W4 — independent SVG geometry round trip (local)

### Implemented

- Added `src/roundtrip.js`, a dependency-free XML/SVG reader and geometry graph. It does not import the layout router or `src/wire-semantics.js`; it reads drawn parts, absolute pin coordinates, labeled-pin net text, orthogonal wires and titles, junction dots, grounds, and no-connect markers.
- The reader rebuilds pin/net assignments from the drawing, checks part refs/types/values/pin sets and supplied net records, and compares the rebuilt record with `circuit.json`. Labeled-pin mode is read and tested too; it is not accepted merely because the router chose fallback mode.
- Wired reconstruction preserves W3 semantics: dots join same-net incident wires, undotted crossings remain separate, and malformed contacts, floating pins, ambiguous labels, extra/missing parts, and altered geometry fail closed with located `W4-*` findings.
- Renderer metadata now includes absolute pin coordinates, labeled-pin net labels, wire net titles, and the drawing ground. Browser, CLI, API artifact, report, SPICE, and simulation-deck paths require a successful round trip; a mismatch produces no export artifacts or download. PNG export also cancels if the circuit changes during rasterization.
- Bumped the offline shell to `circuitlens-shell-v13` and added `src/roundtrip.js` to the cached shell.

### Verification

- `node --test tests/w4-roundtrip.test.js`: **7/7 passed**, including exact wired/labeled-pin rebuilds, labeled-label tampering, wired geometry tampering, dot/crossing behavior, supplied net records, and tampered-SVG SPICE blocking.
- `npm test`: **59/59 passed**. `npm run trace`: **59/59 passed**, `TRACE_OK M1: D1, D2, D3, D4, A1, G1, G2, G5.` `npm run build` passed with `STATIC_SITE_OK` and the CLI divider build.
- A catalog probe rebuilt **445/445** pinned library variants in labeled-pin mode with **0 failures**.
- Restarted the preview as `circuitlens-website-2928933b` (PID **44740**) on `0.0.0.0:3001`. The existing browser regression passed **445 variants**, battery/inductor apply and clear, unchanged electrical parts, automatic series routing, incompatible-mapping blocking, and **0 page/console errors**.
- A dedicated W4 Chromium check passed wired and labeled-pin round trips, a labeled-pin report download with `roundTrip.ok: true`, and a forced reader failure that blocked the JSON download and showed `BLOCKED`; **0 page/console errors**. Evidence: `/tmp/circuitlens-w4-browser-review.json`.
- API health/parse/check/simulate probes passed; the divider check returned all seven artifacts and zero layout errors. Offline inspection confirmed `circuitlens-shell-v13`, catalog modules, `src/wire-semantics.js`, and `src/roundtrip.js` cached with **0 errors**.
- No commit, push, or CI run was performed for the earlier W4 checkpoint.

### Final W4 fail-closed hardening

- Only an omitted SPICE drawing is regenerated. Explicitly empty, null, whitespace-only, or malformed supplied SVG input is read and rejected instead of being replaced by a default drawing.
- SPICE and report exports require a clean successful result with an exact rebuilt-circuit match. A missing circuit, stale circuit, or non-empty error list on an `ok: true` result blocks export. CLI, API artifact, and browser readiness gates use the same exact-match predicate.
- Supplied net records using either `pins` or `endpoints` are covered for exact rebuilds, altered endpoints, and missing records. Pure JSON, BOM, and netlist serializers remain unchanged.
- Bumped the offline shell to `circuitlens-shell-v14` for the updated reader, export, and browser files.

### Final verification

- Focused W4/core tests passed **23/23**; the final full suite passed **59/59**, and `npm run trace` passed **59/59** with `TRACE_OK M1: D1, D2, D3, D4, A1, G1, G2, G5.`
- `npm run build` passed with `STATIC_SITE_OK` and the CLI divider build; `npm run trial:m0` passed with elkjs **0.12.2**, OP **1 point**, and AC **401 points**. `git diff --check` passed.
- The restarted port **3001** preview passed the W4 Chromium regression: wired and labeled-pin round trips, report download, and forced-mismatch download blocking, with **0** page/console errors. Evidence: `/tmp/circuitlens-w4-browser-review.json`.
- API health/parse/check/simulate probes passed; the check returned all seven artifacts. The offline check confirmed `circuitlens-shell-v14`, catalog modules, reader, export, and browser files cached with **0** errors (`/tmp/circuitlens-sw-check-v14.mjs`).
- An isolated fresh copy without `.git`, dependencies, build output, review images, or `LAYOUT_PLAN.md` passed `npm ci`, **59/59** tests, **59/59** trace, build, and M0 trials.

### Remaining scope

- W5 collision/layout work, W6 presentation work, W7 randomized circuits, V1–V4 viewer work, G8, a general router, overlays, and the LA4440 redraw remain untouched. `LAYOUT_PLAN.md` remains an unapproved proposal.

## Other-branch proposal review (verification only)

- Current HEAD and `origin/arena/5f4179d0-for-ai-rewrite-name-leter` are both `64f9f9d9812630fde8cd7244acdd6c737634fd5b`; no newer commit has been pushed. The uncommitted W1 work above remains intact. The pre-increment review passed **35/35**, and the full suite passed **36/36** after the approved battery/inductor increment.
- The remote `arena/25f1b808-for-ai-rewrite-name-leter` branch exists at `c8e939a5b08e1bd90d7f4150eb2fd9cd40780af6` and contains `outputs/circuit_draw` artifacts. A separate remote `arena/80825fcf-for-ai-rewrite-name-leter` commit, `22e1373fdd71012961912980238519c7ccae46eb`, does contain `text2circuit/` and `t2m/`; it was inspected only as a reference and was not checked out or copied.
- The attached `weave-1.3.1.zip.txt` is a Weave LTspice netlist converter, not that text2circuit implementation. Its README claims MIT for Weave's own code, but no license file was found in the archive or upstream repository; GitHub license metadata was also absent. Weave was not imported. The other inspected text2circuit/t2m commit likewise has no license file.
- Visual and source inspection found V-SHUNT stage captions and parts-list strips, but the inspected SVG has no grid pattern or grid-reference markers; LA4440 has no stage captions. Its `gridVisible` JSON flag is not evidence of rendered grid references.
- The other branch's LA4440 source and committed outputs contain **17 components**, not the G7-required **18**, and omit `C1 1000µF`. Its expected-net table also omits C1, so its netlist QA cannot detect that omission. The visible `R4` label lacks its value, and exported SPICE contains fallback values such as `R1 … 1k` alongside a `10Ω` label.
- A positions overlay is compatible with the specification only when it is **user-supplied layout data**, not AI-written coordinates. It must preserve `circuit.json`, validate references and geometry, and retain automatic layout when omitted. Do not import the other branch's code or artwork without a separate license review.
- The owner selected **review the plan first**. The proposed `layout.json` contract, validation behavior, tests, licensing limits, and LA4440 dependencies are recorded in `LAYOUT_PLAN.md`. No overlay implementation was started; owner approval is still required before implementing the overlay or changing the current W4 sequence.
