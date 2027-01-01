# Decisions

- The app lives in `t2m/`; the older app in this repository is reference only.
- All work stays on the one session branch (`arena/80825fcf-for-ai-rewrite-name-leter`), with no
  separate branch or pull request per milestone.
- Versions are pinned exactly.
- elkjs: licence EPL-2.0. Its output carries an internal `$H` counter that changes between runs;
  remove it before saving or comparing (needed for D4).
- ngspice `getError()` also returns harmless lines starting "Note:". M1 must not treat those as
  failures. A run that cannot finish throws instead.
- Drawing (first M2 piece): signal line left to right, ground symbols, our own layout, not elkjs yet.
- M1 part types: resistor, capacitor, inductor, voltage and current source, connector. Others are rejected.
- Before simulating, refuse loops of sources and coils, and nets with no DC path to ground: ngspice
  can print a meaningless number for these.
- The command line runs on Node's built-in TypeScript support, so imports end in `.ts`.
- Vitest 5 writes its JSON report to a file; `npm run trace` reads that file.
- The finished SVG is read back (src/core/roundtrip.ts); a drawing that differs from the circuit is not exported.
