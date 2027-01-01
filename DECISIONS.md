# Decisions

- **M0 scope:** implement only the setup milestone in `SPEC.md`; no M1 feature IDs are due.
- **Existing implementation:** preserve the current JavaScript/Node CircuitLens app and its tests. M0 does not rewrite it into another framework.
- **Specification:** `SPEC.md` is the unchanged owner-supplied specification; project notes must not edit it.
- **Layout trial:** pin `elkjs@0.12.2`, inspect its licence, and use the package unmodified under the EPL-2.0 option for a small trial only. Do not copy GPL code or adopt ELK routing yet.
- **Simulation trial:** use the existing pinned `eecircuit-engine@2.2.0` as an external Node/server dependency. Its top-level MIT licence does not replace review of its bundled model notices.
- **Pages fallback:** the connection cannot change the `github-pages` environment branch policy. Use the verified Arena preview and defer public Pages; do not bypass protection or deploy another branch.
- **Static Pages limit:** M0 publishes the browser workspace, not the simulation API or engine bundle. The UI simulation button requires `npm start`; no browser-WASM integration is claimed.
- **Research:** record ideas and licences in `RESEARCH.md`; do not copy third-party application code, manual pages, or KiCad libraries.
- **Dependency distribution:** neither `elkjs` nor the engine is copied into `build/site`; see `NOTICE.md`.
- **Generated output:** keep browser-site and CLI smoke output under ignored `build/`; never commit generated artifacts.
