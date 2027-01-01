# Agent loop

1. Read `SPEC.md`, `STATUS.md`, and `DECISIONS.md`; `SPEC.md` is owner-supplied and immutable.
2. Run `npm test`; fix red tests before new work.
3. Do only the next milestone listed in section 9 of `SPEC.md`; no requirement IDs are due in M0.
4. Keep circuit facts separate from generated layout; never invent values, pins, ratings, or procedures.
5. Use `UNKNOWN` and ask when evidence is missing; never silently add, drop, or merge parts or nets.
6. Check licences and run a small trial before adding or copying a package.
7. Do not copy GPL code, KiCad libraries, or scanned manual pages/images.
8. Keep generated files and dependencies out of Git; use the existing `.gitignore`.
9. Run `npm run build` and `npm run trial:m0` for M0 verification.
10. Check the pushed CI and live page; inspect 1300 px and 390 px screenshots.
11. Update `STATUS.md` with proof, broken items, and the exact next step before stopping.
