# Third-party notices

No third-party source is vendored into this repository. `node_modules/` and `build/` are ignored. `npm ci` retrieves the pinned packages with their own licence and notice files.

- **elkjs 0.12.2** — [npm package](https://www.npmjs.com/package/elkjs/v/0.12.2), [source](https://github.com/kieler/elkjs), licence `EPL-2.0 OR GPL-3.0-or-later`. The installed `LICENSE.md` and source notices were inspected. The M0 trial uses the package unmodified and does not relicense it. ELK is not included in `build/site`.
- **eecircuit-engine 2.2.0** — [npm package](https://www.npmjs.com/package/eecircuit-engine/v/2.2.0), [source](https://github.com/eelab-dev/EEcircuit-engine), top-level licence MIT. Its package also contains `CMG-NOTICES.txt`, `PKP3-NOTICE.txt`, and ECL-2.0/MPL-2.0/BSD-3-Clause notices for bundled models. It is used only as an external Node trial/server dependency in M0, not bundled into Pages. The top-level MIT label is not treated as a complete bundled-code licensing review.

No GPL source, KiCad library file, scanned manual page, or manual page image is copied into this repository.
