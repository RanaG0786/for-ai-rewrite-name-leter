# Schemdraw Research Reference — READ ON EVERY PROMPT

Researched from schemdraw docs (readthedocs 0.22/0.23), GitHub (cdelker/schemdraw,
RonSheely/schemdraw), StackOverflow, allaboutcircuits, eeeguide, hamradiobase,
utmel, electronicsforu, and the schemdraw example pack. Written 2026-12-22.

## 1. THE #1 BUG I KEPT MAKING — anchor access
- `element.anchors['base']` → **LOCAL** coords (relative to element origin). WRONG for wiring.
- `element.base` (attribute access) → **ABSOLUTE** coords (relative to drawing origin). USE THIS.
- `element.absanchors` dict → absolute coords too.
- Anchors are only valid AFTER the element is added to the drawing (`d.add(...)`).
- Deferred form: `at=(element, 'anchorname')` resolves when the drawing is built.
- Two-terminal elements: anchors `start`, `center`, `end`. BJT: `base`, `collector`,
  `emitter`, `center`. Transformer: `p1,p2,s1,s2` + tap names.

## 2. SVG BACKEND (use this — kills the viewBox/aspect mess)
```python
import schemdraw
schemdraw.use('svg')            # or Drawing(canvas='svg')
schemdraw.svgconfig.text = 'text'   # searchable text (default renders text as paths)
schemdraw.svgconfig.svg2 = False    # SVG 1.x compat if needed
schemdraw.svgconfig.precision = 2
```
- No matplotlib dependency, 4–10× faster, clean auto viewBox.
- matplotlib backend renders labels as paths (not searchable); set
  `matplotlib.rcParams['svg.fonttype']='none'` if you must use it.
- Save: `d.save('x.svg')` or `Drawing(file='x.svg')`.

## 3. PLACEMENT MODEL — cursor chaining (the intended workflow)
- A Drawing has a cursor (`d.here`) + direction (`d.theta`). New elements start
  where the previous ended, same direction, unless you override.
- `.up() .down() .left() .right()` rotate the element AND set drawing direction.
- `.theta(deg)` arbitrary rotation. `.flip()`/`.reverse()` flip directional parts
  (diodes) without changing direction.
- `.at(xy)` place at coords or another element's anchor (e.g. `.at(Q.base)`).
- `.anchor('collector')` place that anchor AT the cursor.
- `.hold()` place without moving the cursor. `.drop('emitter')` set cursor to anchor.
- `.move_from(anchor, dx, dy)`, `d.move(dx,dy)`, `d.push()`/`d.pop()` save/restore state.
- `.tox(x)`/`.toy(y)` extend a 2-terminal element to a target x/y (close loops).
- `.endpoints(a, b)` exact start/end. `.length(L)`, `.l=L`.
- `d.config(unit=3, inches_per_unit=.5, fontsize=12)` — unit scales element size.

## 4. WIRE — clean right-angle routing (use instead of manual Line segments)
```python
elm.Wire('-').at(A).to(B)        # straight
elm.Wire('|-').at(A).to(B)       # vertical then horizontal
elm.Wire('-|').at(A).to(B)       # horizontal then vertical
elm.Wire('n', k=1).at(A).to(B)   # n/u jog (k = distance before turning)
elm.Wire('c', k=1).at(A).to(B)   # c jog
elm.Wire('z').at(A).to(B)        # horizontal-diagonal-horizontal
```
- `.to(xy, dx, dy)`, `.delta(dx,dy)`, `.arrow('->')`, `.dot()`, `.idot()`.

## 5. KEY ELEMENTS
- `elm.BjtNpn(circle=True)` — anchors base/collector/emitter/center.
  Default: base left, collector up, emitter down. Use `.down()` to flip
  (collector down) for lower push-pull devices — anchors update correctly.
- `elm.Transformer(t1=4, t2=8, core=True).tap(name='CT', pos=4, side='secondary')`
  — anchors p1,p2 (primary, left), s1,s2 (secondary, right), tap name.
  t1/t2 = turns; height ≈ 0.4 × turns. Center tap: pos = t2/2.
  Access anchors as attributes: `x.s1`, `x.p1`, `x.CT`.
- `elm.Ic(pins=[elm.IcPin(name='VCC', side='top'), ...])` — proper IC box with
  named pins/anchors. Sides: 'left','right','top','bottom' (or L/R/T/B).
  Use this for the LA4440 instead of a plain Rect.
- `elm.Speaker()` — speaker symbol. `elm.Rect` via elements for plain boxes.
- `elm.Resistor()`, `elm.Capacitor(polar=True)`, `elm.Ground()`, `elm.Dot()`,
  `elm.Label(label=..., fontsize=...)`, `elm.Line()`.
- Labels: `.label('R1')`, `.label('x', loc='bottom')`, loc can be an anchor name.
  LaTeX math in `$...$`. Unicode Ω µ OK. `elm.Label().label('text')` free-floating.
- Junction dots: `.dot()` on a Line/Wire end, or `elm.Dot()`.

## 6. CIRCUIT TOPOLOGY — transformer-coupled push-pull (LA4440 design)
Signal chain: LA4440 (BTL) → T1 → Darlington push-pull → T2 → Speaker.
- LA4440: dual audio amp IC. BTL (bridge) mode = 19W mono. Pins: VCC(11),
  OUT1(12), OUT2(10), GND. BTL outputs are differential — NEITHER goes to GND.
- T1 (input/driver transformer): primary ← LA4440 BTL OUT1/OUT2 (differential).
  Secondary center-tap → V_bias. Secondary ends → antiphase drives to the two
  driver bases (node A in phase, node B 180° out of phase around V_bias).
- V_bias = 12V × 130Ω/(1000Ω+130Ω) = 1.38V (R3=1k, R4=130Ω divider; C2=47µF bypass).
- Output stage = Darlington pairs, COMMON-COLLECTOR (emitter follower):
  - Upper: Q1_PWR collector → +12V, emitter → R7 (0.22Ω) → T2 primary top.
  - Lower: Q2_PWR collector → GND,  emitter → R8 (0.22Ω) → T2 primary bottom.
  - T2 primary center-tap → GND. T2 secondary → Speaker.
  - Drivers BD139 (Q1_DRV/Q2_DRV): emitter → power base; R5/R6 (100Ω) base resistors.
  - Power 2SC5200 (Q1_PWR/Q2_PWR). R1/R2 (10Ω) from T1 secondary to driver bases.
- (Classic variant instead: T2 primary CT → V_CC, output emitters grounded,
  collectors to T2 primary. The emitter-resistor version above is what this
  design uses — keep it.)

## 7. GOTCHAS
- `.lw()` does NOT exist → pass `lw=` to constructor (e.g. `Line(lw=2)`).
- `Annotate` raises TypeError → use `Label(label=..., fontsize=...)`.
- `Circle` not in `schemdraw.elements` → use `Speaker` / composed geometry.
- `Inductor(core=False).theta(90)` is BUGGY in 0.23 (viewBox explodes) → use
  native `Transformer(...).tap(...)` for transformers.
- matplotlib backend: `/home/user/.config/matplotlib` is a FILE → always
  `export MPLCONFIGDIR=/tmp/matplotlib` before importing schemdraw.
- SVG backend avoids the matplotlib viewBox/defs-clipping measurement traps.
- schemdraw renders text as <path> (matplotlib backend) → label regex on
  `<text>` finds 0. Use SVG backend with text='text' or substring search.

## 8. WORKFLOW (do this every time)
1. Research first (docs + examples + GitHub) before coding a new element type.
2. Build with SVG backend + attribute anchors + Wire routing.
3. Render PNG via cairosvg, VIEW it with read_file, iterate until clean.
4. Verify: all labels present, no wire crossings, fills the canvas.

## 9. HOW AI MAKES CIRCUITS (researched 2026-12-22)
Key fact: LLMs are BAD at 2D geometry (tokenization flattens 2D→1D; no 2D
inductive bias). 2026 HWE-Bench: top model passes only 8.15% spec→schematic.
AI is GOOD at connectivity (netlists), BAD at coordinates. So the winning
pattern is: **declare connectivity (netlist) + let a layout engine do geometry.**
- **lcapy** (BEST fit): netlist + one direction word per part → clean circuitikz
  render, guaranteed correct-to-netlist. BUT needs LaTeX (not installed here).
- **circuit-synth / SKiDL**: Python→netlist→KiCad .kicad_sch. Needs KiCad
  (not installed). SKiDL auto-schematics are "hard to read" anyway.
- **netlistsvg** (Node+ELK): JSON netlist→SVG auto-layout. BUT ELK doesn't know
  EE conventions → scatters multi-stage amps. OK for simple circuits only.
- **CircuitLM** (research): multi-agent LLM → CircuitJSON → force-directed SVG.
  Not a ready tool.
- **KiCad has NO netlist→schematic import** and no schematic API (PCB-only).
CONCLUSION for this env (no LaTeX, no KiCad): hand-plan the layout in schemdraw
but design it like a netlist — fix connectivity first, then align terminal
heights so every signal wire is horizontal. For a Darlington push-pull, the
signal drops 1.4 units (2×0.7 emitter offsets) from T1 secondary to T2 primary,
so use T1 height = T2 height + 2.8 (e.g. T1 t=16/6.4, T2 t=9/3.6) → all of
R1,R2,R5,R6,R7,R8 horizontal. BJT emitter offset = 0.70 below base (default),
0.70 above base (.left()).
