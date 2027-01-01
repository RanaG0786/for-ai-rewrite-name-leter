# Third-party notices

No third-party application code or dependency source is vendored into this repository. `node_modules/` and `build/` are ignored. `npm ci` retrieves the pinned packages with their own licence and notice files. Third-party artwork is limited to the licensed current-source adaptation and the pinned tscircuit symbol catalog listed below; CircuitLens' mapping and rendering adapters are original project code.

- **elkjs 0.12.2** — [npm package](https://www.npmjs.com/package/elkjs/v/0.12.2), [source](https://github.com/kieler/elkjs), licence `EPL-2.0 OR GPL-3.0-or-later`. The installed `LICENSE.md` and source notices were inspected. The M0 trial uses the package unmodified and does not relicense it. ELK is not included in `build/site`.
- **eecircuit-engine 2.2.0** — [npm package](https://www.npmjs.com/package/eecircuit-engine/v/2.2.0), [source](https://github.com/eelab-dev/EEcircuit-engine), top-level licence MIT. Its package also contains `CMG-NOTICES.txt`, `PKP3-NOTICE.txt`, and ECL-2.0/MPL-2.0/BSD-3-Clause notices for bundled models. It is used only as an external Node trial/server dependency in M0, not bundled into Pages. The top-level MIT label is not treated as a complete bundled-code licensing review.

- **Chris Pikul / electronic-symbols** — the W1 `current_source` drawing is adapted from [`SVG/Source-COM-Current.svg`](https://github.com/chris-pikul/electronic-symbols/blob/9c22054b11cb865cda7c817e4a9f4a4d3be6256e/SVG/Source-COM-Current.svg) at commit `9c22054b11cb865cda7c817e4a9f4a4d3be6256e`. The pinned SVG and repository [`LICENSE`](https://github.com/chris-pikul/electronic-symbols/blob/9c22054b11cb865cda7c817e4a9f4a4d3be6256e/LICENSE) were inspected. Licence: **MIT**, copyright (c) 2022 Chris Pikul. The adaptation normalizes the drawing to CircuitLens' existing `-60/+60` pin coordinates and extends its leads; it does not copy editor metadata or change any pin name.
- **tscircuit / schematic-symbols** — `src/tscircuit-catalog.js` contains generated drawing primitives and port data from [`tscircuit/schematic-symbols`](https://github.com/tscircuit/schematic-symbols) version `0.0.252`, pinned commit `964517cd52d0345f83ae27b111aa58aef052a995`. The pinned repository and top-level [`LICENSE`](https://github.com/tscircuit/schematic-symbols/blob/964517cd52d0345f83ae27b111aa58aef052a995/LICENSE) were inspected. Licence: **MIT**, copyright (c) 2024 tscircuit. The catalog contains all **445** exported orientation variants; upstream debug port crosses and `{REF}`/`{VAL}` placeholders are not emitted as CircuitLens debug artwork. The full MIT notice follows.

### MIT notice for the adapted current-source artwork

Copyright (c) 2022 Chris Pikul

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

### MIT notice for the tscircuit symbol catalog

Copyright (c) 2024 tscircuit

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

No GPL source, KiCad library file, scanned manual page, or manual page image is copied into this repository.
