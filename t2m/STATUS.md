# Status

## M0 tiny tasks
- [x] 1 push test, SPEC.md, this file
- [x] 2 research (RESEARCH.md)
- [x] 3 project files (package.json, TypeScript)
- [x] 4 elkjs trial
- [x] 5 ngspice trial
- [x] 6 web page
- [ ] 7 CI and live page: build and tests pass in CI; **publishing fails because GitHub Pages is off**
- [x] 8 fresh-clone check and report

## Works (proof)
- `npm ci && npm test && npm run build` from a fresh clone: 2 tests pass (1 Jan 2027).
- `npm run e2e` (real browser, 1300 and 390 px): 1 test passes; added after a self-review found it missing.
- Built page at 1300 px and 390 px: ngspice gives v(out) = 6, elkjs places two boxes, no console errors.
- Extra inputs: RC at 1591.55 Hz gives 0.5 − 0.5j (−3 dB); an unknown model throws; the next run is clean.

## Broken or missing
- No live page. Owner: Settings → Pages → Source: "GitHub Actions", then re-run the failed `deploy` job.
- The simulator worker is 24 MB: too slow for a phone on first load. Fix by M7.
- No circuit features yet.
- The trial page has a hand-written example circuit in `src/app/main.tsx`, against law 5. Remove in M1.

## Next step
M1: thin path JSON → check → draw → simulate → short manual, and the basic CLI (D1–D4, A1, X1, G1, G2, G5).
Start by splitting it into tiny tasks here.

## Run locally
    cd t2m && npm ci && npm run dev
