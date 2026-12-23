# Tool 7: WaveDrom (timing diagrams / bitfields from text)

- **Repos:** https://github.com/wavedrom/wavedrom (official JS, MIT, v3.11.1, active 2026-12)
  and **PyPI `wavedrom`** (Python port) — the research cited the PyPI one.
- **Tested:** 2026-12-23 — both; `npx wavedrom --input file.json` (official CLI) + `wavedrom` PyPI package

## Results by variant

| Variant | Result |
|---|---|
| **PyPI `wavedrom` (python)** | **BROKEN** — renders only fragments of one row, canvas stuck at 400×30, missing rows/labels; also legacy `setup.py` install (no wheel) and `render()` wants a JSON *string* + returns an svgwrite object (`saveas()`), which the docs don't explain |
| **npm `wavedrom` CLI (official)** | **WORKS** — `npx wavedrom --input x.json > out.svg` renders correctly after working around 3 quirks (below) |

## Quirks found & worked around (official CLI)

1. **Array shorthand rows silently lose their wave:** `["clk", "010101"]` → name drawn,
   waveform **missing**. Must use object form `{"name":"clk","wave":"010101"}`.
2. **Output `viewBox`/width/height are wrong** for multi-row diagrams (stuck near 400×30,
   `overflow="hidden"`) — the browser editor resizes after render; the CLI doesn't.
   Fix: rewrite viewBox/width/height (I used a generous box + `overflow:visible`).
3. **Text uses `font-family:Helvetica` + CSS `font-size:…pt`:** headless rasterizers without
   Helvetica drop the text; and I found that **resvg silently drops ALL text when a CSS rule
   uses `pt` font-size units** (`11px` works, `11pt` → zero glyphs). Fix: swap `Helvetica` →
   installed font and convert `pt`→`px` before rasterizing. (In a normal browser none of
   this matters — it's a headless-render issue, but worth knowing.)

## Verification

- **Bitfield** (`bitfield_js_final.jpg`): `OPCODE|FLAGS|LEN` with bit ranges 15…0 and
  `0x3F` attr — perfect.
- **My I²C-style timing diagram** (`i2c_FINAL_view.jpg`): 4 rows (clk/data/sel/rd), bus labels
  A/D/B, hatched unknown regions, dotted grid, blue signal names — perfect after fixes.
- **Cross-checked against the project's own committed reference** (`test/signal-arcs1.svg`):
  the small V-ticks at period boundaries are WaveDrom's normal style, not a rendering bug.
  Their `signal-step4.json5` fixture also renders all rows correctly.

## Verdict

- **Official npm WaveDrom: PASS** for timing diagrams + register bitfields (text → SVG).
  Use object-form WaveJSON; fix viewBox for CLI output.
- **PyPI Python port: FAIL** — use the npm CLI instead (or wavedrom.com / svg.wavedrom.com
  server, which is network-blocked from this sandbox).
