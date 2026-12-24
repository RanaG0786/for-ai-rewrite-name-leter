# QA collision report (rendered-space)

## la4440.svg — PASS
texts=83 wire-segments=54 symbol-bboxes=27
(a) text-text: 0  (b) text-wire: 0  (c) text-symbol: 0  (d) margin: 0

## vshunt.svg — PASS
texts=127 wire-segments=143 symbol-bboxes=35
(a) text-text: 0  (b) text-wire: 0  (c) text-symbol: 0  (d) margin: 0

## amp1.svg — PASS
texts=47 wire-segments=36 symbol-bboxes=10
(a) text-text: 0  (b) text-wire: 0  (c) text-symbol: 0  (d) margin: 0

**Overall: PASS — zero collisions in all four checks**
# QA label-placement report

gates (labels >= 26 px only): art-text overlap (<0.5 px), stacked labels (x-overlap >=90% and <6 px apart), title clearance (<12 px)

## la4440.svg — PASS
labels=26 symbol-instances-with-art-text=3
(A) art-text: 0  (B) stacked labels: 0  (C) title: 0

## vshunt.svg — PASS
labels=38 symbol-instances-with-art-text=0
(A) art-text: 0  (B) stacked labels: 0  (C) title: 0

## amp1.svg — PASS
labels=11 symbol-instances-with-art-text=0
(A) art-text: 0  (B) stacked labels: 0  (C) title: 0

**Overall: PASS — no art-text overlap, no stacked label pairs, title clear**
## la4440.svg
  ortho wires: PASS (0 non-ortho)
  junctions: PASS (1 drawn, 1 expected, 0 missing, 0 stray)
  crossings: 1 proper X (0 connected with dot, 1 isolated by convention)
  tether (label-box gap <=60px): PASS (0 violations)

## vshunt.svg
  ortho wires: PASS (0 non-ortho)
  junctions: PASS (18 drawn, 18 expected, 0 missing, 0 stray)
  crossings: 3 proper X (0 connected with dot, 3 isolated by convention)
  tether (label-box gap <=60px): PASS (0 violations)

## amp1.svg
  ortho wires: PASS (0 non-ortho)
  junctions: PASS (0 drawn, 0 expected, 0 missing, 0 stray)
  crossings: 0 proper X (0 connected with dot, 0 isolated by convention)
  tether (label-box gap <=60px): PASS (0 violations)

DRAFTING: PASS
