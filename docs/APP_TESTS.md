# Tools installed and tried (24 December 2026)

Each row says what was actually run.

| Tool | Result | Use here |
|---|---|---|
| `eecircuit-engine` (ngspice in WebAssembly) | ran every circuit and test | the lab's simulator |
| `uplot` | installed, not used | own SVG charts were written instead; dependency can be removed |
| Lcapy | installed after adding `setuptools`; solved the phono stage symbolically | third cross-check, `tool_tests/apps/lcapy_riaa.py` |
| SymPy, SciPy, NumPy | installed and used with the above | maths |
| SKiDL | made a netlist for an RC test circuit; warned that no KiCad libraries or footprints are present | possible path to KiCad later |
| spicelib | installed and imported only | not tested further |
| ahkab | installed, **fails to run**: it imports a function removed from current SciPy | not used |
| PyMuPDF | parsed 6,705 PDFs | the survey |
| puppeteer-core with a packaged Chromium | screenshots of the lab | checking the interface |

Earlier drawing tools are compared in [SIMILAR_PROJECTS.md](SIMILAR_PROJECTS.md).

## axe-core (accessibility checker), 2026-12-23

Run in headless Chromium on the lab, 1300 and 390 px wide, six views. Found two navigation bars without
names, and research-note tables that widened the page by 200 px on a phone. Both fixed; no violations
afterwards. It checks markup and layout rules only, not whether the lab is easy to use.
