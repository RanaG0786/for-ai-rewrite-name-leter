# Blueprint from another AI (attached by the owner as "New file.txt")

Reference only: advice, not instructions, and not verified here. It was written after seeing only
`autolayout.zip`, not the app, so much of what it asks for already exists. The plan to follow is in
[HANDOFF.md](../HANDOFF.md). Picture links removed.

### Ultimate schematic auto-layout engine — research and engineering blueprint

Yes. Your prompt is already pointing in the right direction, but I would improve it considerably.

The important thing is that we shouldn't simply find another layout library, install it, and replace your existing engine. We should study the strongest algorithms from different EDA projects, extract their useful ideas, and build a hybrid engine that knows when to use each algorithm.

I would call the project:

CircuitForge AutoLayout — Hybrid EDA Geometry Engine

The goal is not merely to make circuits look tidy. It is to produce electrically correct, readable, editable schematics for arbitrary circuits, from simple resistor networks to complex SMPS, amplifiers, protection networks and digital circuits.

### 1\. I inspected your uploaded project

Your ZIP contains:

* `layout.mjs` — placement, optimization, routing and verification.

* `draw.mjs` — SVG symbol rendering and drawing.

* `test.mjs` — sample circuits and random circuit testing.

* Three rendered examples, including the 555 timer and 35-part circuit.

The project already has some genuinely useful engineering ideas:

| Existing feature                     | My assessment                                               |
| ------------------------------------ | ----------------------------------------------------------- |
| Simulated-annealing placement        | Good foundation                                             |
| A* orthogonal routing                | Good foundation                                             |
| Component collision avoidance        | Partially implemented                                       |
| Grid-based placement                 | Implemented, but polishing can move parts off-grid          |
| Wire crossing detection              | Basic implementation                                        |
| Junction dots                        | Implemented for generated wire trees                        |
| Electrical connectivity verification | Good starting point                                         |
| Unrouted-net labels                  | Useful fallback                                             |
| Component symbol library             | Incomplete                                                  |
| Label collision detection            | Needs major improvement                                     |
| Topological signal flow              | Basic net-distance heuristic, not true stage-aware topology |

### Problems visible in the supplied 555 drawing

Your generated result has several issues:

* The supply source and IC supply pins are visually separated instead of being presented as one coherent supply structure.

* The IC and its surrounding components have inconsistent spacing.

* The control capacitor connection takes an unnecessarily awkward route.

* Supply labels and pin numbers compete for visual space.

* The layout is readable, but it doesn't yet have the visual hierarchy of a professional EDA drawing.

One particularly important code issue: your current `route()` implementation does not actually route every connection. If routing fails, it moves the net to `labelled`. This is a useful fallback, but it must be reported as an incomplete physical route, not a successfully routed net.

My recommendation: preserve your current engine as the baseline, not replace it.

### 2\. The best projects to learn from and combine

I found several projects worth studying. The biggest discovery is that there isn't one engine that solves every part of schematic drawing.

We need to combine different approaches.

Engine 1 — NetlistDraw

Highest priority

* Recognizes analog structures.

* Detects differential pairs, current mirrors, cascodes and active loads.

* Uses semantic placement on top of ELK.

* Has a browser-compatible headless JavaScript engine.

* Supports SVG output.

Steal the idea: recognize circuit structures before attempting placement.

[Package and installation](https://www.npmjs.com/package/netlistdraw?utm_source=chatgpt.com) · [GitHub repository](https://github.com/flxkrlv/NetlistDraw?utm_source=chatgpt.com)

Engine 2 — HOLA

High priority

* Human-like orthogonal graph arrangement.

* Compact and symmetric placement.

* Better visual grouping.

* Designed around human diagram-reading preferences.

Steal the idea: make the drawing look engineered, not merely mathematically valid.

[HOLA implementation](https://github.com/skieffer/hola?utm_source=chatgpt.com) · [Original research paper](https://pubmed.ncbi.nlm.nih.gov/26390483/?utm_source=chatgpt.com)

Engine 3 — Wirewright

High priority

* Uses HOLA.

* Has an intermediate representation.

* Pluggable placement engines.

* Analog idiom pattern recognition.

* Separate routing, symbol and output modules.

Steal the idea: a modular architecture in which placement algorithms can be exchanged without rewriting the entire application.

It is pre-alpha, so don't adopt it as a production dependency without testing.

[Wirewright repository and documentation](https://github.com/house-of-houses/wirewright?utm_source=chatgpt.com)

Engine 4 — ELK / elkjs

Keep as a core backend

* Left-to-right layered placement.

* Ports and fixed attachment points.

* Orthogonal routing.

* Compound graphs and clusters.

* Crossing minimization.

Steal the idea: use it for signal-flow placement and complex hierarchical structures.

[elkjs](https://github.com/kieler/elkjs?utm_source=chatgpt.com) · [ELK algorithm documentation](https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html?utm_source=chatgpt.com)

Engine 5 — KiCad Eeschema

Essential reference

* Real schematic connectivity semantics.

* Proper symbol libraries and pin definitions.

* Junctions, power flags, labels and no-connect markers.

* Electrical rule checking.

* Multi-sheet hierarchy.

Steal the idea: professional symbol and connectivity behavior, not necessarily its whole editor.

[KiCad schematic documentation](https://github.com/KiCad/kicad-doc/blob/master/src/eeschema/eeschema_schematic_creation_and_editing.adoc?utm_source=chatgpt.com) · [KiCad file format](https://dev-docs.kicad.org/en/file-formats/sexpr-intro/?utm_source=chatgpt.com)

Engine 6 — Lcapy

* Netlist-based schematic generation.

* Component orientation controls.

* Circuitikz rendering.

* Electrical circuit analysis.

Steal the idea: explicit component geometry and orientation constraints.

It is semi-automatic rather than a complete automatic placement solution.

[Lcapy schematic documentation](https://github.com/mph-/lcapy/blob/master/doc/schematics.rst?utm_source=chatgpt.com)

Engine 7 — EEschematic

* Visual Chain-of-Thought refinement.

* Few-shot subcircuit recognition.

* Six analog substructure examples.

* Editable schematic output.

Steal the idea: compare a rendered drawing against visual engineering rules and improve it iteratively.

[GitHub repository](https://github.com/eelab-dev/EEschematic?utm_source=chatgpt.com) · [Research paper](https://arxiv.org/abs/2510.17002?utm_source=chatgpt.com)

Engine 8 — Schemato

* Learned netlist-to-schematic conversion.

* Human-like schematic reconstruction.

* Reported up to 76% compilation success in its evaluation.

Steal the idea: use learned placement suggestions, but never let a model override electrical connectivity verification.

[Sony AI research](https://ai.sony/publications/schemato-an-llm-for-netlist-to-schematic-conversion?utm_source=chatgpt.com)

### Two additional discoveries

Libavoid: A dedicated obstacle-avoiding edge router that can reroute wires after components move, without requiring a complete new placement. This is particularly useful for an interactive editor. [Libavoid integration](https://github.com/TypeFox/elk-libavoid?utm_source=chatgpt.com).

ALIGN: An excellent analog layout research project, but it generates physical integrated-circuit layouts (GDSII), not ordinary schematic drawings. Its hierarchical circuit recognition is worth studying, but its physical-design engine is not a drop-in schematic engine. [ALIGN repository](https://github.com/ALIGN-analoglayout/ALIGN-public?utm_source=chatgpt.com).

### What I would actually combine

| Technology                  | Responsibility                     | Decision                       |
| --------------------------- | ---------------------------------- | ------------------------------ |
| NetlistDraw                 | Analog recognition                 | Adopt ideas; benchmark package |
| HOLA                        | Human-like arrangement             | Prototype backend              |
| ELK                         | Layered placement                  | Retain                         |
| Libavoid                    | Interactive obstacle avoidance     | Evaluate                       |
| A* / multi-terminal routing | Electrical wires                   | Upgrade                        |
| KiCad                       | Symbols and connectivity reference | Adopt conventions              |
| EEschematic                 | Visual refinement                  | Inspiration                    |
| Schemato                    | Learned placement                  | Research direction             |
| ALIGN                       | Hierarchical recognition           | Borrow concepts                |

Important: Don't blindly install all eight. Some are complete libraries, some are research prototypes, and some solve a different problem. Audit dependencies, licenses, browser compatibility, and performance before integrating code. Borrowing algorithms and architecture is different from copying licensed source code.

### 3\. The real breakthrough: don't use one placement algorithm

Here is what I think most previous attempts are missing.

A simple resistor divider, an NE555 timer, a push-pull amplifier and an SMPS transformer circuit do not have the same visual structure.

A general graph layout engine cannot understand all of them equally well.

Instead, use a hybrid system:

INPUT: Netlist / Existing circuit

Components, pins, nets, symbols and values

1\. Circuit Intelligence

Topology analysis, pin roles, connectivity, power domains

2\. Semantic Pattern Recognition

Differential pair

SMPS stages

Push-pull

555 / IC

Filters

Protection

3\. Hybrid Placement Selector

Templates

Known analog structures

ELK

Directed stages and hierarchy

HOLA

Human-like geometry

Existing engine

Fallback and baseline

4\. Geometry Optimizer

Alignment, symmetry, spacing and label reservations

5\. Orthogonal Routing Engine

Obstacle-aware multi-terminal A\*, crossing control, junctions

6\. Independent Electrical + Visual Verification

Compare rendered connectivity with original netlist

Professional SVG / Editable Schematic

Readable, aligned, connected and verified

The key is that each engine should be allowed to compete. The system evaluates their output and chooses the best valid result.

For example, if a known NE555 layout template produces a cleaner result than ELK, use the template. If an unknown circuit works better with HOLA, use HOLA. If both fail, use the existing fallback.

Never sacrifice connectivity just to make a drawing beautiful.

### 4\. Problems in your current code that must be fixed

These are more important than adding another library.

| Problem                                                      | Location           | Required improvement                                        |
| ------------------------------------------------------------ | ------------------ | ----------------------------------------------------------- |
| Power-source batteries are separated from the main placement | layout.mjs         | Integrate their visual position into the supply structure   |
| Placement ranking uses simple net distance                   | ranks()            | Replace with stage-aware graph analysis                     |
| Cycles are not properly handled as signal-flow stages        | ranks()            | Detect strongly connected components                        |
| Polish can move components off-grid                          | polish()           | Snap final positions and preserve pin alignment             |
| Component keep-out areas are simplistic rectangles           | route()            | Use symbol-specific obstacle geometry                       |
| Only a few component types have proper symbols               | shape() / draw.mjs | Create a real symbol registry                               |
| Text placement is not independently optimized                | draw.mjs           | Add text measurement and collision avoidance                |
| Multi-terminal routing is basic                              | route()            | Add better Steiner-tree routing and congestion optimization |
| Failed nets become labels                                    | route()            | Report incomplete routes and offer repair                   |
| Visual verification is incomplete                            | verify()           | Add independent rendered-geometry and electrical checks     |

### A particularly important problem: the cost function

Your current optimizer combines many different costs into one number:

* Component overlap.

* Wire length.

* Crossing penalties.

* Component orientation.

* Supply orientation.

* Backward connections.

This is a good prototype, but the weights are fixed and can produce undesirable trade-offs.

For example, a shorter drawing could receive a better score despite having poor label spacing.

I would introduce a hierarchical optimization system:

* Electrical correctness: absolute requirement.

* Component and pin collisions: absolute prohibition.

* Broken connections: absolute prohibition.

* Unintended net shorts: absolute prohibition.

* Label and symbol collisions: absolute prohibition.

* Crossings: minimize.

* Bends: minimize.

* Signal flow and stage grouping: strongly prefer.

* Symmetry and alignment: strongly prefer.

* Wire length and overall area: optimize.

Use hard constraints for actual violations and weighted optimization only for aesthetic preferences.

### A smarter routing cost function

Your proposed bend penalty is correct, but it needs more.

I recommend:

C_{\\text{route}} =
w_lL+
w_bB+
w_cC+
w_dD+
w_oO+
w_xX

Where:

* : total wire length.

* : number of 90-degree bends.

* : crossing penalties.

* : distance from preferred routing channels.

* : obstacle violations.

* : undesirable electrical intersections.

Hard obstacle violations should make a candidate invalid, not merely expensive.

For schematic routing, replace PCB via minimization with bend minimization, channel consistency and route detour minimization. There are no PCB vias in a normal two-dimensional schematic.

### The most important missing concept: electrical connectivity is not visual geometry

The router should maintain two separate representations:

Electrical representation: which pins belong to the same net.

Visual representation: which wires, branches, junctions and labels communicate that connection.

The visual drawing must be independently reconstructed and checked against the electrical representation.

This is how we prevent a beautiful-looking schematic from accidentally connecting the wrong pins.

KiCad's distinction between wires, labels, junctions, power ports and no-connect markers is a good reference for this. GitHub +1

### 5\. Circuit-specific intelligence

I would not make a separate complete engine for every circuit. Instead, create a pattern library and let a general engine handle everything it doesn't recognize.

V1 — Simple passive circuits

* Resistor dividers.

* RC/RL filters.

* Series and parallel networks.

* Diode rectifiers.

* Bridge rectifiers.

Target: clean, compact, immediate results.

V2 — Analog circuits

* Common-emitter amplifiers.

* Common-source MOSFET stages.

* Differential pairs.

* Current mirrors.

* Op-amp feedback networks.

* Active filters.

Target: recognizable engineering topology.

V3 — IC and digital circuits

* NE555 circuits.

* Logic gates.

* Comparators.

* Controllers.

* Microcontrollers.

* Connectors and pin headers.

Target: clear pin alignment and uncluttered IC connections.

V4 — SMPS and power electronics

* Flyback.

* Forward converters.

* Buck and boost.

* TL431 feedback.

* Optocoupler isolation.

* Transformer switching networks.

* Half-bridge and full-bridge.

Target: functional stage grouping, primary/secondary separation and feedback clarity.

V5 — Complex analog and power amplifiers

* Push-pull output stages.

* Class AB.

* Complementary symmetry.

* Protection circuits.

* Zobel networks.

* Current limiting.

* Multi-stage amplifiers.

Target: symmetry, local grouping and readable feedback loops.

V6 — Arbitrary circuit fallback

* Unknown topologies.

* Mixed analog/digital.

* Large multi-stage networks.

* Unrecognized components.

* Disconnected or partially specified nets.

Target: never crash, never silently invent connections, report what could not be routed.

These are layout profiles and pattern families, not six separate products.

### 6\. The UI also needs improvements

An excellent engine is useless if the user cannot control it, inspect its mistakes or recover from a bad layout.

I would add the following controls.

### Auto-layout control panel

Illustrative proposed settings

Placement engine

Auto-select best engine

Semantic templates

ELK layered

HOLA

Original engine

Optimization quality

Fast

Balanced

Maximum quality

Signal direction

Left to right

Top to bottom

Automatic

Grid size

10 px

20 px

40 px

Wire crossing style

Plain crossings + explicit junction dots

Dots at connected junctions only

Preserve circuit symmetry

Prevent label collisions

Attempt automatic route repair

CONFIGURATION PREVIEW

Engine: auto · Quality: balanced · Direction: right · Grid: 20px

This is a UI concept, not connected to your actual application.

### Other essential buttons

| Button             | Function                                  |
| ------------------ | ----------------------------------------- |
| Auto Layout        | Generate the best arrangement             |
| Compare Engines    | Run multiple backends on the same netlist |
| Optimize Wires     | Reroute without moving components         |
| Fix Alignment      | Correct grid and pin alignment            |
| Fix Labels         | Resolve text collisions                   |
| Fix Crossings      | Resolve ambiguous intersections           |
| Fix Power Rails    | Organize power and ground structures      |
| Symmetry Fix       | Correct complementary stages              |
| Repair Connections | Attempt to repair incomplete routes       |
| Validate Circuit   | Independent electrical check              |
| Before / After     | Compare original and optimized            |
| Undo / Redo        | Restore previous geometry                 |
| Lock Components    | Preserve manually positioned parts        |
| Reset Layout       | Restore original placement                |
| Export SVG         | Save vector drawing                       |
| Export PNG / PDF   | Export publication-quality drawing        |
| Export JSON        | Save editable layout data                 |

### Additional advanced features

* Layout inspector: click a component to see its pins, nets, bounding box and detected stage.

* Wire inspector: click a wire to inspect its source, destination, bends and junctions.

* Collision heatmap: highlight overlapping symbols, labels and wires.

* Net highlighting: select a net and illuminate every connected pin.

* Engine comparison: show ELK, HOLA, templates and original engine side by side.

* Manual overrides: preserve user-fixed positions during subsequent optimization.

* Automatic repair suggestions: tell the user why a route failed and how it can be repaired.

* Quality report: provide crossing count, bends, wire length, collisions, unconnected pins and routing failures.

* Circuit presets: amplifier, SMPS, digital, passive, mixed signal and automatic.

* Responsive preview: allow zoom, pan, fit-to-sheet and high-resolution export.

A crucial detail: the Compare Engines button must compare electrically valid results only. A layout with zero crossings but three broken nets must never win.

### 7\. Master implementation prompt for the other AI

This is the main instruction I would give Claude Code, Codex, or another coding agent with access to your complete project.

It tells the AI to research, inspect, benchmark, integrate and build rather than simply rewrite your existing engine.

# MASTER ENGINEERING MISSION
# CIRCUITFORGE — ULTIMATE HYBRID SCHEMATIC AUTOLAYOUT ENGINE

## ROLE

Act as a principal EDA software architect, computational geometry engineer, graph optimization researcher, analog circuit designer, SVG rendering specialist and senior JavaScript/TypeScript developer.

Your mission is to transform the existing schematic drawing application's automatic layout, component placement, symbol rendering and orthogonal wire-routing system into a professional-grade hybrid EDA engine.

The visual quality target is KiCad, Altium and LTspice.

Do not simply copy their appearance. Reproduce the engineering principles responsible for readable, electrically correct schematics.

The system must work with:
- Simple resistor and capacitor circuits.
- Analog amplifiers.
- Differential pairs.
- Push-pull stages.
- Op-amp circuits.
- NE555 timers.
- Digital logic.
- MOSFET circuits.
- SMPS converters.
- TL431 optocoupler feedback.
- Transformer circuits.
- Protection networks.
- Filters.
- Mixed analog/digital circuits.
- Large arbitrary netlists.
- Unknown circuit topologies.

The primary objective is to improve the existing application WITHOUT breaking existing features, APIs, circuit data, manual editing, rendering or exports.

---

## PART 1 — INSPECT BEFORE CHANGING ANYTHING

First inspect the complete existing repository.

Do not assume the supplied ZIP represents every application file.

Identify:

1. Application architecture.
2. Frontend framework.
3. Existing drawing engine.
4. Existing component data model.
5. Netlist representation.
6. Symbol library.
7. Wire-routing implementation.
8. Placement algorithm.
9. SVG/canvas rendering.
10. Existing circuit import/export.
11. Existing controls and buttons.
12. Existing tests and benchmark circuits.
13. Dependencies and package versions.
14. Browser compatibility requirements.

Inspect:
- layout.mjs
- draw.mjs
- test.mjs
- Every application file that uses these modules.

Create an architecture map before implementation.

Never replace a working subsystem simply because another library exists.

Keep the original engine as a baseline and fallback.

Create a separate experimental branch or versioned engine module.

Record all changes.

---

## PART 2 — EXTERNAL RESEARCH AND ALGORITHM EXTRACTION

Investigate these projects and their current implementations.

A. NetlistDraw
https://github.com/flxkrlv/NetlistDraw

Study:
- Analog semantic recognition.
- Differential pair detection.
- Current mirror detection.
- Cascode recognition.
- Active load recognition.
- Semantic block placement.
- ELK fallback.
- Browser compatibility.

B. Wirewright
https://github.com/house-of-houses/wirewright

Study:
- HOLA placement.
- Analog idiom templates.
- Intermediate representation.
- Modular placement backends.
- Routing separation.
- Symbol geometry.

C. HOLA
https://github.com/skieffer/hola

Study:
- Human-like orthogonal placement.
- Symmetry.
- Graph decomposition.
- Compactness.
- Human-readable edge routing.

D. ELK / elkjs
https://github.com/kieler/elkjs

Study:
- Layer assignment.
- Crossing minimization.
- Network simplex.
- Port constraints.
- Orthogonal edge routing.
- Compound graphs.
- Label placement.

E. Libavoid
https://github.com/eclipse-elk/elk

Investigate the current Libavoid integration and dedicated obstacle-avoiding routing.

F. KiCad
https://github.com/KiCad/kicad-source-mirror

Study:
- Symbol libraries.
- Pin definitions.
- Junction semantics.
- Power symbols.
- Electrical connectivity.
- Symbol transforms.
- Schematic file formats.

G. EEschematic
https://github.com/eelab-dev/EEschematic

Study:
- Multimodal visual refinement.
- Analog substructure recognition.
- Few-shot examples.
- Editable output.

H. Schemato
https://ai.sony/publications/schemato-an-llm-for-netlist-to-schematic-conversion

Study learned netlist-to-schematic conversion and how it can assist placement without controlling electrical connectivity.

I. Lcapy
https://github.com/mph-/lcapy

Study component orientation and schematic geometry.

J. ALIGN
https://github.com/ALIGN-analoglayout/ALIGN-public

Study hierarchical analog structure recognition. Do not confuse its transistor-level physical layout generation with schematic drawing.

Also search for better algorithms, recent academic research, graph-layout libraries and schematic-generation repositories.

IMPORTANT:
- Audit licenses before using source code.
- Preserve attribution and license requirements.
- Do not copy incompatible Python dependencies into a browser application.
- Extract ideas and algorithms where direct integration is impractical.
- Benchmark actual outputs rather than trusting README descriptions.
- Document which algorithms were tested and which were only studied.

---

## PART 3 — BUILD A MODULAR HYBRID ARCHITECTURE

Create separate modules:

1. CircuitParser
2. CircuitIR
3. TopologyAnalyzer
4. SemanticRecognizer
5. StageClassifier
6. PatternLibrary
7. PlacementEngine
8. GeometryOptimizer
9. SymbolRegistry
10. LabelLayoutEngine
11. OrthogonalRouter
12. JunctionManager
13. ElectricalVerifier
14. VisualVerifier
15. LayoutScorer
16. SVGRenderer
17. LayoutDiagnostics
18. EngineComparison

All modules must communicate through a stable intermediate representation.

Do not couple the rendering system directly to the placement algorithm.

Allow multiple engines to work with the same circuit representation.

Preserve existing input and output formats.

---

## PART 4 — ELECTRICAL TOPOLOGY INTELLIGENCE

Before drawing anything, analyze the circuit.

Build a graph representing:
- Components.
- Pins.
- Nets.
- Multi-terminal connections.
- Power domains.
- Ground domains.
- Signal paths.
- Feedback paths.
- Component polarity.
- Device direction.
- Stage relationships.

Treat a net as a multi-terminal electrical connection, not merely a collection of unrelated pairwise edges.

Identify:
- Sources.
- Loads.
- Inputs.
- Outputs.
- Feedback loops.
- Supply networks.
- Ground networks.
- Switching nodes.
- Transformer primary and secondary domains.
- Analog and digital sections.

Use strongly connected component analysis to detect feedback loops and cyclic signal paths.

Condense the graph into a directed acyclic stage graph where possible.

Do not force a circuit with feedback into an incorrect left-to-right ordering.

Recognize that power and control paths can have different visual directions.

Never infer an electrical connection from proximity alone.

---

## PART 5 — TOPOLOGICAL LEFT-TO-RIGHT PLACEMENT

Primary layout direction:

INPUT → PREPROCESSING → MAIN STAGE → OUTPUT → LOAD

Examples:

Power input → fuse → transformer → rectifier → filtering → regulator → output.

Audio input → input capacitor → differential stage → voltage amplification → driver → output stage → speaker.

SMPS input → rectifier → bulk capacitor → switching transistor → transformer → secondary rectifier → output filter.

For each circuit:
- Detect functional stages.
- Group related components.
- Place stage groups in flow order.
- Keep feedback networks close to their associated stages.
- Minimize unnecessary backward wires.
- Preserve meaningful circuit symmetry.
- Separate unrelated supply and signal structures.

Use stage grouping before individual component placement.

Do not force all circuits into the same topology.

---

## PART 6 — SEMANTIC PATTERN LIBRARY

Build reusable templates for:

ANALOG:
- Common emitter.
- Common collector.
- Common base.
- Common source.
- Common drain.
- Differential pair.
- Current mirror.
- Cascode.
- Darlington.
- Push-pull.
- Complementary output stage.
- Op-amp feedback.
- Sallen-Key filter.
- RC and LC filters.
- Zobel networks.

POWER:
- Bridge rectifier.
- Buck.
- Boost.
- Flyback.
- Forward converter.
- Half bridge.
- Full bridge.
- Transformer feedback.
- TL431 + optocoupler.
- MOSFET gate driver.
- Current sensing.
- Overcurrent protection.

DIGITAL:
- Logic gates.
- Flip-flops.
- Counters.
- Comparators.
- Timers.
- Microcontroller connections.

Templates must be composable.

A template must not falsely classify an unrelated circuit merely because a few components look similar.

Use confidence scores.

When recognition confidence is low, use a general layout engine.

---

## PART 7 — MULTIPLE PLACEMENT BACKENDS

Create an engine selector:

ENGINE 1: SEMANTIC TEMPLATE ENGINE
For recognized analog and power circuit structures.

ENGINE 2: ELK LAYERED ENGINE
For directed signal flow, ICs, digital logic and hierarchical networks.

ENGINE 3: HOLA ENGINE
For human-like orthogonal network arrangement and compactness.

ENGINE 4: EXISTING ANNEALING ENGINE
Preserve the original placement optimizer and improve it incrementally.

ENGINE 5: GENERAL GRAPH FALLBACK
For arbitrary circuits not recognized by the other engines.

The automatic selector must:
1. Analyze the circuit.
2. Generate candidate placements.
3. Route candidates.
4. Run electrical validation.
5. Run visual validation.
6. Calculate quality scores.
7. Select the best electrically valid candidate.

Do not select an engine solely by runtime or crossing count.

Allow the user to force an engine manually.

---

## PART 8 — STRICT GRID AND GEOMETRY

Use a configurable global schematic grid.

Requirements:
- Every component origin snaps to the grid.
- Every pin coordinate snaps to the grid.
- Every wire bend snaps to the grid.
- Every junction snaps to the grid.
- Every power symbol aligns with its pin.
- Labels occupy valid positions.
- Rotations preserve exact pin coordinates.
- Final polishing must never silently destroy grid alignment.

Implement:
- Horizontal pin alignment.
- Vertical pin alignment.
- Co-linear connected pins.
- Component orientation constraints.
- Fixed spacing constraints.
- Symmetry constraints.
- Manual component locks.
- Group placement locks.

If two connected pins face each other on the same horizontal or vertical axis, prioritize one straight wire.

Do not create unnecessary Z-shaped wires.

Preserve top/bottom symmetry in complementary stages and bridge rectifiers when appropriate.

---

## PART 9 — COLLISION-FREE SYMBOL GEOMETRY

Replace simplistic component rectangles with symbol-specific geometry.

Each symbol must provide:
- Width.
- Height.
- Pin coordinates.
- Pin directions.
- Body outline.
- Text anchor regions.
- Label regions.
- Routing keep-out zones.
- Rotation rules.
- Mirroring rules.
- Polarity information.
- Symbol-specific electrical properties.

Use accurate geometry for:
- Resistors.
- Capacitors.
- Polarized capacitors.
- Inductors.
- Diodes.
- LEDs.
- Zener diodes.
- Schottky diodes.
- BJTs.
- MOSFETs.
- JFETs.
- Op-amps.
- Comparators.
- ICs.
- Potentiometers.
- Fuses.
- Transformers.
- Switches.
- Relays.
- Speakers.
- Connectors.
- Batteries.
- Current sources.
- Voltage sources.
- Optocouplers.
- SCRs and triacs.

A potentiometer must have a proper resistor symbol and perpendicular wiper arrow.

A transformer must show separate windings and magnetic coupling conventions.

A polarized capacitor must show polarity correctly.

Never render an unknown electronic component as an ordinary resistor or generic box without identifying it as an unsupported symbol.

---

## PART 10 — PROFESSIONAL ORTHOGONAL WIRE ROUTING

Build a dedicated Manhattan routing engine.

All ordinary electrical wires must use horizontal and vertical segments.

Use A* with direction-aware state.

The cost function must consider:

- Total wire length.
- Number of bends.
- Component obstacle proximity.
- Label obstacles.
- Existing wire congestion.
- Crossings.
- Preferred routing channels.
- Pin entry direction.
- U-turn penalties.
- Route detours.
- Existing connected junctions.

Use a high bend penalty.

Prefer long straight horizontal and vertical runs.

Avoid:
- Unnecessary U-turns.
- Stair-step wiring.
- Random wire detours.
- Tight corners.
- Wires through components.
- Wires through labels.
- Wires touching unrelated pins.

Use a multi-terminal routing strategy for nets with three or more pins.

Consider Steiner-tree routing and negotiated congestion to improve dense networks.

Borrow the useful congestion ideas from PCB routing research, but adapt them to two-dimensional schematic geometry.

Do not route one difficult net in a way that makes every remaining net impossible.

Prioritize critical and highly connected nets intelligently.

If a net cannot be routed:
- Report the exact net.
- Identify blocked pins.
- Show the routing failure reason.
- Attempt alternate routing.
- Offer a label-based fallback.
- Mark the route as incomplete.

Never silently pretend a label-based fallback is a physical wire.

---

## PART 11 — CROSSINGS AND JUNCTIONS

Follow these exact rules.

CONNECTED INTERSECTION:
Draw a solid black junction dot.

UNCONNECTED PERPENDICULAR CROSSING:
Draw two straight crossing wires with no dot.

Never draw semi-circle jump bridges.

Never allow a visually ambiguous crossing.

Every intentional T-junction must have a clear junction marker.

Every connected four-way junction must have a junction marker.

Use net identity to determine whether a crossing is electrically connected.

Never infer connectivity solely from a wire crossing.

Build tests for:
- Two unconnected crossing nets.
- Connected T-junction.
- Connected four-way junction.
- Multiple branches on one net.
- Separate nets touching at nearby grid points.
- Crossings near component pins.

---

## PART 12 — LABEL AND TEXT OPTIMIZATION

This is a major priority.

Every component must have:
- Reference designator.
- Value or part number, when available.

Examples:
R1 / 10k
C1 / 100uF
Q1 / BC547
U1 / NE555
VR1 / 50k

Create a separate text layout engine.

Measure text using actual font metrics.

Reserve label bounding boxes before final wire routing.

Avoid text overlapping:
- Component symbols.
- Wire segments.
- Junction dots.
- Other labels.
- Pin numbers.
- Polarity signs.
- Power flags.

Support:
- Short labels.
- Long values.
- Multi-line values.
- Rotated labels.
- Adjustable font sizes.
- User-selected label positions.

If space is unavailable, increase local spacing rather than shrinking everything until unreadable.

---

## PART 13 — POWER AND GROUND MANAGEMENT

Create dedicated power-network organization.

Positive supplies should appear above their associated branches.

Negative supplies and ground symbols should appear below their branches where appropriate.

Support:
+35V, +24V, +15V, +12V, +5V, VCC, VDD, -15V, -35V, VEE, VSS, GND, AGND, DGND.

Detect actual power sources and power flags.

Never create visually orphaned batteries or supply branches.

Maintain primary/secondary isolation in transformer circuits.

Distinguish:
- Global power labels.
- Local net labels.
- Physical wires.
- Ground symbols.
- No-connect markers.

Do not merge separate electrical domains merely because they have similar names.

Provide a power-connectivity diagnostic.

---

## PART 14 — VISUAL OPTIMIZATION AND SCORING

Create a multi-objective quality system.

HARD CONSTRAINTS:
- No broken electrical connections.
- No unintended net shorts.
- No symbol collisions.
- No wire through symbol bodies.
- No missing required pin connections.
- No invalid junction semantics.
- No off-grid geometry where grid alignment is required.

SOFT OBJECTIVES:
- Minimize wire crossings.
- Minimize bends.
- Minimize unnecessary wire length.
- Minimize occupied area.
- Maximize stage readability.
- Maximize alignment.
- Maximize symmetry.
- Maximize component grouping.
- Maximize label readability.

Use a lexicographic or constrained optimization strategy so aesthetic improvements cannot override electrical correctness.

Support deterministic seeds for reproducibility.

---

## PART 15 — INDEPENDENT ELECTRICAL AND VISUAL VERIFICATION

This is mandatory.

After rendering, reconstruct electrical connectivity from:
- Pin endpoints.
- Wire segments.
- Junction dots.
- Explicit labels.
- Power ports.
- Global and local net scopes.

Compare reconstructed connectivity against the original circuit graph.

Detect:
- Broken nets.
- Accidental shorts.
- Floating pins.
- Duplicate junctions.
- Orphan supply ports.
- Unintended connections.
- Missing labels.
- Component overlaps.
- Text collisions.
- Wire-to-symbol collisions.
- Incorrect crossing semantics.

Create two separate reports:

ELECTRICAL REPORT:
Does the rendered drawing represent the original circuit correctly?

VISUAL REPORT:
Is the drawing readable, aligned and professional?

A circuit must not be marked fully successful if either report identifies a critical error.

---

## PART 16 — APPLICATION UI

Add a professional Auto Layout control panel.

Required controls:

1. Auto Layout.
2. Engine selector.
3. Auto engine selection.
4. Fast / Balanced / Maximum Quality.
5. Left-to-right / Top-to-bottom.
6. Grid size.
7. Wire spacing.
8. Component spacing.
9. Label spacing.
10. Symmetry preservation.
11. Power rail organization.
12. Orthogonal routing.
13. Junction dot style.
14. Label collision prevention.
15. Component lock.
16. Group lock.
17. Optimize wires only.
18. Optimize placement only.
19. Repair incomplete routes.
20. Fix alignment.
21. Fix labels.
22. Validate electrical connections.
23. Compare engines.
24. Before/after comparison.
25. Undo and redo.
26. Reset layout.
27. Export SVG.
28. Export PNG.
29. Export PDF.
30. Export editable layout.

Add an advanced diagnostic panel showing:
- Selected engine.
- Recognized circuit structures.
- Number of components.
- Number of nets.
- Number of wire crossings.
- Number of bends.
- Total wire length.
- Failed routes.
- Label collisions.
- Component collisions.
- Electrical verification status.
- Runtime.

Provide a visual explanation of why an engine was selected.

Keep advanced controls hidden by default if necessary.

Do not clutter the normal user interface.

---

## PART 17 — PERFORMANCE

The application must remain responsive.

Use:
- Spatial indexing.
- Incremental routing.
- Cached symbol geometry.
- Cached bounding boxes.
- Efficient graph traversal.
- Route invalidation only for affected nets.
- Deterministic optimization.
- Web Workers if supported by the current architecture.

Avoid repeatedly recalculating the complete drawing for every small change.

Implement quality presets.

FAST:
Use deterministic placement and fast routing.

BALANCED:
Use semantic placement and limited optimization.

MAXIMUM QUALITY:
Evaluate multiple placement candidates and optimize routing.

Use circuit size and complexity to control computational effort.

Never freeze the browser during a large optimization.

Provide progress, cancellation and recovery.

---

## PART 18 — BENCHMARKING

Build a permanent benchmark collection.

Include:

1. Resistor divider.
2. RC filter.
3. Bridge rectifier.
4. Single-transistor amplifier.
5. Differential amplifier.
6. Push-pull amplifier.
7. NE555 timer.
8. Op-amp filter.
9. MOSFET switching circuit.
10. TL431 feedback.
11. Flyback converter.
12. Buck converter.
13. Transformer power supply.
14. Audio amplifier.
15. Protection network.
16. Mixed analog/digital circuit.
17. Large 35+ component circuit.
18. Unknown random netlists.
19. Disconnected circuits.
20. Deliberately difficult routing circuits.

For each benchmark record:
- Original layout.
- New layout.
- Electrical correctness.
- Component collisions.
- Label collisions.
- Crossings.
- Bends.
- Wire length.
- Drawing area.
- Runtime.
- Failed routes.

Compare:
- Original engine.
- ELK.
- HOLA.
- Semantic templates.
- Hybrid engine.

Use the same inputs and scoring criteria.

Do not compare crossing counts from different counters without normalizing their definitions.

Keep golden images for regression testing.

Test after every major modification.

---

## PART 19 — NON-BREAKING DEVELOPMENT POLICY

THIS SECTION OVERRIDES ANY TEMPTATION TO REWRITE EVERYTHING.

1. Do not delete the original engine.
2. Do not change existing circuit formats unnecessarily.
3. Do not break existing imports.
4. Do not break SVG export.
5. Do not break existing symbol identifiers.
6. Do not change electrical connectivity semantics.
7. Do not remove existing buttons.
8. Do not remove manual editing.
9. Do not force users to use the new engine.
10. Do not silently change saved circuits.
11. Do not make the new engine the default until benchmarked.
12. Use feature flags for experimental algorithms.
13. Maintain backwards compatibility.
14. Provide rollback capability.
15. Add regression tests for every fixed problem.

If a new engine produces a worse result than the old one, keep the old result.

A simple circuit must never become slower or uglier just because a more sophisticated algorithm was installed.

---

## PART 20 — VERSIONED ENGINE ARCHITECTURE

Build the following independently selectable engines:

V1 — OriginalEngine
Preserved original placement and routing.

V2 — SemanticEngine
Circuit recognition and pattern-based placement.

V3 — ELKEngine
Layered graph placement.

V4 — HOLAEngine
Human-like orthogonal placement.

V5 — SmartRouterEngine
Advanced obstacle-aware orthogonal routing.

V6 — HybridEngine
Semantic recognition + best placement backend + advanced router + independent verification.

V7 — FutureLearningEngine
Optional placement learning from user corrections and approved examples.

The user should be able to compare and select engines.

Do not duplicate the entire application for each version.

Share the same IR, symbol registry, rendering engine and verification system.

---

## FINAL ACCEPTANCE CRITERIA

The project is not finished merely because the code compiles.

It is finished only when:

- Simple circuits render cleanly.
- Existing good circuits do not regress.
- Common analog patterns are recognized.
- Arbitrary circuits have a reliable fallback.
- ICs have proper pin geometry.
- All supported symbols render correctly.
- Wires are orthogonal.
- Crossings and junctions are unambiguous.
- Labels do not overlap.
- Components do not overlap.
- Power structures are visually coherent.
- The original electrical graph is preserved.
- Routing failures are reported honestly.
- Large circuits remain usable.
- The UI provides meaningful controls.
- Existing application functionality remains intact.

Produce:

1. Research findings.
2. Repository architecture report.
3. Algorithm comparison.
4. Implementation plan.
5. Dependency and license audit.
6. Versioned engine architecture.
7. Actual code changes.
8. Automated benchmark results.
9. Before/after circuit images.
10. Regression test results.
11. Known limitations.
12. Installation and rollback instructions.

DO NOT STOP AFTER WRITING A PLAN.

Implement the highest-value safe improvements in the actual repository.

Work in small, testable stages.

Preserve working features.

If an algorithm is unsuitable, document why and use a better alternative.

The ultimate objective is a hybrid schematic engine that produces the clearest electrically correct drawing possible, regardless of circuit topology.

### 8\. The development order I would enforce

Don't ask another AI to implement all 20 sections simultaneously. That is how working applications get broken.

I would enforce this order:

| Phase | Work                                            | Priority |
| ----- | ----------------------------------------------- | -------- |
| 0     | Repository audit and regression tests           | Critical |
| 1     | Fix power placement, grid and existing geometry | Critical |
| 2     | Symbol registry and label engine                | Critical |
| 3     | Independent electrical verification             | Critical |
| 4     | Improved A* and multi-terminal routing          | Critical |
| 5     | Topology and semantic recognition               | High     |
| 6     | ELK/HOLA engine comparison                      | High     |
| 7     | Hybrid automatic selector                       | High     |
| 8     | Advanced UI and diagnostics                     | High     |
| 9     | Learning from manual corrections                | Later    |

One important technical decision: HOLA should initially be an optional backend, not a mandatory dependency. Wirewright's implementation uses Python and its own integration requirements, while ELK already has a JavaScript implementation. The architecture should allow a later HOLA integration without making the browser dependent on a Python runtime. GitHub +2

### 9\. What I could verify, and what still needs testing

A few important distinctions:

* I inspected the uploaded `autolayout.zip`, including its placement, routing, drawing and test code.

* I inspected all three supplied circuit screenshots.

* I researched the external projects and their documented approaches.

* I did not install NetlistDraw, HOLA or Wirewright into your application.

* I attempted to execute your test runner, but it did not complete within the 200-second execution limit. This is not evidence that the engine fails its tests; it means its performance needs proper profiling.

* Your linked GitHub branch could not be retrieved through the available web access, so I cannot honestly claim to have inspected that complete application repository.

### 10\. My final engineering recommendations

### CircuitForge

Proposed hybrid schematic engineering platform

Recommended architecture

Keep

* Existing engine.

* Existing SVG renderer where it works.

* Existing circuit data format.

* Existing manual editing functionality.

Improve

* Symbol geometry.

* Component positioning.

* Power organization.

* Label placement.

* Orthogonal routing.

* Electrical verification.

Add

* Semantic recognition.

* ELK and HOLA backends.

* Smart routing.

* Multi-engine comparison.

* Automatic repair.

* Layout diagnostics.

* Circuit-specific templates.

My strongest recommendation is to make Phase 1 extremely good before adding sophisticated algorithms.

A resistor divider should look perfect. A transistor amplifier should look professional. An NE555 should have clean pin routing. A complex SMPS should have readable stages.

Then tackle arbitrary circuits.

The secret isn't finding one magical algorithm. It's combining circuit knowledge, geometric optimization, graph algorithms and electrical verification into one system.

The two research papers I would make the AI study especially carefully are [EEschematic](https://arxiv.org/abs/2510.17002?utm_source=chatgpt.com) and [HOLA](https://pubmed.ncbi.nlm.nih.gov/26390483/?utm_source=chatgpt.com). The first addresses visual circuit reasoning; the second addresses human-like graph geometry.

### What I suggest doing next

Upload the complete application repository as a ZIP, including the branch you linked, rather than just the isolated autolayout module. Then the next job should be a real integration audit: identify exactly where the current drawing engine is called, which UI controls already exist, which ones are missing, and implement Phase 1 without breaking the existing application.

That is how we turn this research into an actual better EDA engine rather than another impressive-looking prototype.
