# Status

## M0 — code and Arena live preview verified; GitHub Pages deferred

### Works and proof

- Push test `b1c23f7`; preserved application baseline `041c126`; M0 tooling/research `278b7ca`; fail-closed DSL fix `0ed1c1c`; status `25d0d98`; Pages workflow attempt `ed5cdab`.
- CI run `53062016697` passed on `ed5cdab`: clean install, 18 tests, static/CLI build, elkjs layout, and real ngspice RC OP/AC trials.
- Fresh clone `/tmp/circuitlens-m0-final-fresh-2Kbh6O/repo` of `0ed1c1c` passed `npm ci`, 18/18 tests, build, and trials.
- The **CircuitLens Website** Arena preview on port 3000 passed OP/AC/TRAN browser simulation checks and three new input probes.
- New divider probe calculated `OUT = 1.5625 V`; malformed numeric-pin DSL and a `47uF` resistor were blocked without a partial circuit or invented result.
- Desktop 1300 px and mobile 390 px screenshots were visually inspected; page-level horizontal overflow was absent.

### Not done / broken

- Public GitHub Pages deployment is not done. The `github-pages` environment rejected this branch, and the connection cannot change that policy (HTTP 403). The failed Pages workflow has been removed so CI remains green.
- Static hosting cannot provide the UI simulation API in M0; simulation requires `npm start` and the external engine dependency.
- Numeric DSL pin names such as `1=OUT` remain unsupported. Malformed DSL now fails closed instead of validating a partial circuit.

### Exact next step

The owner can reconnect GitHub in Arena with repository administration access to finish Pages later, or accept the verified Arena preview and defer Pages. Do not start M1 until the owner closes this M0 decision.
