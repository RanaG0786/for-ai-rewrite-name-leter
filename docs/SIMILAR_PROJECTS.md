# Projects like text2circuit (checked 2026-12-23)

Stars, licence and last push come from the GitHub API on that date. Descriptions come from each
project's own page or paper; none of these tools was installed or tested here. Stars measure
attention, not drawing quality.

## Big code-to-hardware projects (bigger than us; aimed at building boards)

| Project | Stars | Licence | Last push | What it does |
|---|---|---|---|---|
| [atopile](https://github.com/atopile/atopile) | 4229 | MIT | 2026-10-14 | Circuit as code, KiCad PCB output |
| [tscircuit](https://github.com/tscircuit/tscircuit) | 3234 | MIT | 2026-12-23 | TypeScript/React to schematic, PCB, fabrication files |
| [SKiDL](https://github.com/devbisme/skidl) | 1766 | MIT | 2026-12-20 | Python to netlist, ERC, KiCad/SVG schematics |

## Netlist to drawing (closest to our problem)

| Project | Stars | Licence | Last push | Idea worth taking |
|---|---|---|---|---|
| [netlistsvg](https://github.com/nturley/netlistsvg) | 849 | MIT | 2024-01-25 | ELK layered auto-layout, swappable symbol "skin" |
| [lcapy](https://github.com/mph-/lcapy) | 306 | LGPL-2.1 | 2026-12-23 | Netlist plus a direction hint per part |
| [schematizer](https://github.com/devbisme/schematizer) | 5 | MIT | 2026-12-05 | JSON netlist to KiCad file or SVG |
| [Weave](https://github.com/senolgulgonul/weave) | 18 | README says MIT; GitHub detects none | 2026-10-29 | Auto-layout with elkjs plus patterns for feedback and shunts; re-reads its own output to prove connectivity |
| [NetlistDraw](https://github.com/flxkrlv/NetlistDraw) | 3 | README says MIT | 2026-12-22 | SPICE to interactive schematic with ELK |

## AI text to schematic (closest to our goal)

| Project | Notes |
|---|---|
| [SchGen](https://github.com/microsoft/SchGen) ([paper](https://arxiv.org/html/2605.30345)) | 47 stars, MIT, archived 2026-11-10. Fine-tuned model writes placement relative to anchors and wiring by pin name; outputs editable KiCad. |
| [AMSchem](https://arxiv.org/html/2611.12333) (paper) | AI writes a plan without coordinates; code turns it into geometry; checks plus zoomed visual review repair it. Authors report 85.0% valid against 32.5% for direct generation (40 circuits). |
| [CircuitLM](https://github.com/Khandakar227/CircuitLM) ([paper](https://arxiv.org/html/2601.04505v1)) | 7 stars, MIT. Component database first, then JSON and force-directed drawing. |

## Where we stand

- Much smaller: 15 symbol types, 3 example circuits, no known users.
- Parts are placed by hand-written coordinates. That is the main gap for "an AI makes it in one go".
- What we have: a manual-style sheet and build-failing readability checks. Whether our drawings are
  better than any project above is untested.

## Suggested next step

Replace coordinates with a plan: the AI names stages, the main signal chain, and what is a feedback
path, shunt or mirrored half. Code computes positions (Weave's patterns, AMSchem's split). The
existing checks judge the result. Test it on the three current circuits against the hand layouts.
