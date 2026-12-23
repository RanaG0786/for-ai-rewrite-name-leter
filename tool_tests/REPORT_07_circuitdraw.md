# Tool 8: `Lway-ai/circuit-draw` — "Schematic Canvas"

- **Repo:** https://github.com/Lway-ai/circuit-draw (MIT, v1.1.6)
- **Type:** **Zero-dependency single-page browser app** — analog/RF schematic editor →
  SVG/PNG/JPG/PDF + **SPICE/Spectre netlist export** + DRC + MCP server for AI assistants
- **Tested:** 2026-12-23 — tests run in Node; app served **live** for the user

## What was run

```bash
npm test        # node --test netlist.test.js tests/regressions.test.js
# → 36/36 tests PASSED (0 fail), exit 0
python3 -m http.server 8642 --bind 0.0.0.0   # from tools/circuit-draw (their serve.py
#                                             binds 127.0.0.1 only — not preview-safe)
```

**Live preview started** as process `Schematic Canvas (circuit-draw)` on port 8642
(→ user can open it in the browser and draw circuits immediately).

## Test coverage (what the 36 tests actually prove)

- T-junction = one net + junction dot; **pure crossing stays disconnected**
- Device pin landing on a wire interior splits it; 3-way join gets a dot
- Rotate applied to pin coordinates before net lookup; explicit port names win over
  auto-naming; ground port forces net name `0`
- Regression suite (`tests/regressions.test.js`)

→ i.e. the **electrical connectivity rules** (the exact class of bug that ruins auto-drawn
schematics) are unit-tested and passing.

## Features confirmed from README + repo

- Keyboard-first editor (insert `I`, wire `W`, rotate `R`, mirror, undo/redo)
- Exports: SVG, PNG, JPG, PDF, **SPICE**, **Spectre** with correct pin ordering
- Built-in templates (5-transistor OTA), noise sources, small-signal symbols,
  transformer artwork, DRC report (floating pins, dangling wires)
- `mcp.json` + `server/mcp-server.js` → can be wired to an AI assistant to draw/review

## Observed quirks / limitations

1. `serve.py` binds **127.0.0.1** — fine locally, but any proxied/remote preview needs
   `0.0.0.0` (I served with `python3 -m http.server --bind 0.0.0.0` instead).
2. It is an **editor**, not text→diagram: you draw (or drive it via MCP); there is no
   "type a description, get a schematic" entry point.
3. Browser tool → **not scriptable headless** beyond its Node netlist tests; visual QA
   happens in the live preview, not in CI.

## Verdict

**PASS (as an editor + netlist exporter).** 36/36 connectivity tests green; live preview
running. Pairs well with the text-first tools: generate a netlist with circuitgen/NetlistDraw,
paste into SPICE export here, or draw interactively and export SPICE out.
