# Text-to-Schematic Tool Testing Log

**Goal:** Test free apps/websites/OSS tools that turn TEXT descriptions into circuit diagrams, one by one.
**Storage:** This GitHub repo (branch `arena/25f1b808-for-ai-rewrite-name-leter`).
**Date:** 2026-12-23 (UTC)

## Testing rules (honesty)
- Every tool gets a real run in this sandbox — no claims without actual command output.
- Outputs saved under `tool_tests/<tool_name>/`.
- Sandbox network allowlist: github.com, codeload, api.github.com, registry.npmjs.org, pypi.org, files.pythonhosted.org only.
  → Plain-HTML web apps (CircuitMaker.ai, ChatDiagram, etc.) CANNOT be run here; they are marked **[WEB-APP: not runnable in sandbox]**, not falsely "tested".

## Test matrix

| # | Tool | Repo/URL | Type | Status | Verdict |
|---|------|----------|------|--------|---------|
| 1 | circuitmark | github.com/kosys0224-spec/circuitmark | Python CLI, Mermaid-style .ckt → SVG | TESTED | see details below |
| 2 | circuitgen | github.com/ghostfix-pm/circuitgen | Python, JSON netlist → SVG + ERC | TESTED | see details below |
| 3 | netlistsvg | github.com/nturley/netlistsvg | Node, Yosys JSON → SVG | TESTED | see details below |
| 4 | doee-hc/schematic | github.com/doee-hc/schematic | JSON → SVG/.drawio (ELK layout) | TESTED | see details below |
| 5 | netlist_viewer | github.com/MatthewFreestone/netlist_viewer | SPICE netlist → Qt viewer | TESTED (headless limits) | see details below |
| 6 | wavedrompy | pypi.org/project/wavedrom | JSON timing diagrams → SVG | TESTED | see details below |
| 7 | circuit-draw | github.com/Lway-ai/circuit-draw | Browser schematic editor + SPICE export | TESTED (served) | see details below |
| 8 | schemdraw | pypi.org/project/schemdraw | Python drawing DSL → SVG | TESTED | see details below |
| 9 | CircuitMaker.ai / ChatDiagram / ChatFlowchart / TikzMaker | plain-English web apps | WEB-APP | **[WEB-APP: not runnable in sandbox]** — network allowlist blocks them |
| 10 | Falstad CircuitJS | browser simulator | WEB-APP | **[WEB-APP: not runnable in sandbox]** |
| 11 | tscircuit / SKiDL / atopile | React/Python EDA frameworks | heavyweight; SKiDL needs KiCad for full flow | see per-tool notes |

---
