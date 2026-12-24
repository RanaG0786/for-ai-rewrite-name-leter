# QA collision report (rendered-space)

## la4440.svg — PASS
texts=79 wire-segments=52 symbol-bboxes=27
(a) text-text: 0  (b) text-wire: 0  (c) text-symbol: 0  (d) margin: 0

## vshunt.svg — PASS
texts=123 wire-segments=143 symbol-bboxes=35
(a) text-text: 0  (b) text-wire: 0  (c) text-symbol: 0  (d) margin: 0

**Overall: PASS — zero collisions in all four checks**

## Drafting gates (qa_drafting.py)

## la4440.svg
  ortho wires: PASS (0 non-ortho)
  junctions: PASS (1 drawn, 1 expected, 0 missing, 0 stray)
  crossings: 1 proper X (0 connected with dot, 1 isolated by convention)
  tether (<=90px label->part): PASS (0 violations)

## vshunt.svg
  ortho wires: PASS (0 non-ortho)
  junctions: PASS (18 drawn, 18 expected, 0 missing, 0 stray)
  crossings: 3 proper X (0 connected with dot, 3 isolated by convention)
  tether (<=90px label->part): PASS (0 violations)

DRAFTING: PASS
