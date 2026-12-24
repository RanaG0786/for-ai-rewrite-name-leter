#!/usr/bin/env python3
"""Label-placement QA for circuit-draw SVGs — the three defect classes that
plain collision QA is blind to.

Review round 3 rejected a sheet that passed qa_collisions.py 0/0/0/0 while still
showing, on inspection:

  1. text-vs-text *inside a symbol's own art*  (LA4440: pin name "VCC" printed on
     top of pin name "OUT2" because OUT2 sat 8 art-units above its own lead);
  2. two part labels stacked into one visual two-line block  (R3 1kO over
     R1 10O with a 1 px gap, so the pair reads as one label for neither part);
  3. a part label parked against the sheet title / header  (Cb 82nF sat 10 px
     above "V-SHUNT ULTIMATE PREAMP ...", reading as part of the banner).

Gates:
  (A) art-text   : each symbol instance is checked internally — no two of its
                   own <text> boxes may overlap (clearance -a).
  (B) stack      : two labels whose boxes overlap in x by >= --stack-x of the
                   narrower one must keep >= --stack-gap px vertically, else
                   they render as one block.
  (C) header     : no label may come within --title-gap px of the sheet title,
                   nor float above it while overlapping it in x.

Usage:  qa_labels.py FILE.svg [FILE2.svg ...] [--report out.md]
Exit 0 iff every file passes all three gates.
"""
import argparse
import math
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

from qa_collisions import (SVG, apply, combine_bbox, mat_mul, parse_transform,
                           text_box)

ART_CLEARANCE = 0.5      # in-symbol pin names: touching = overlap
STACK_GAP = 6.0          # minimum vertical air between stacked labels
STACK_X = 0.90           # x-overlap fraction that makes two labels a "stack"
TITLE_GAP = 12.0         # minimum air between a label and the sheet title
LABEL_MIN_SIZE = 26.0    # BOM / parts-list rows are smaller and *should* be tight


def _walk_texts(el, m, out):
    tag = el.tag.replace(SVG, "")
    if tag == "g":
        m2 = mat_mul(m, parse_transform(el.get("transform")))
        for c in el:
            _walk_texts(c, m2, out)
        return
    if tag != "text":
        return
    x, y = float(el.get("x") or 0), float(el.get("y") or 0)
    wx, wy = apply(m, x, y)
    s = "".join(el.itertext())
    # symbol art is drawn inside scale(2): metrics must scale with the matrix
    scale = max(math.hypot(m[0], m[1]), 1e-6)
    size = float(el.get("font-size") or 30) * scale
    anchor = el.get("text-anchor") or "start"
    b = text_box(wx, wy, s, size, anchor, italic=size >= 20)
    if b:
        out.append({"s": s, "box": b, "x": wx, "y": wy, "size": size})


def _boxes_overlap(a, b, clr=0.0):
    return not (a[2] + clr <= b[0] or b[2] + clr <= a[0] or
                a[3] + clr <= b[1] or b[3] + clr <= a[1])


def _gap_v(a, b):
    """Vertical gap between two boxes (negative when they overlap)."""
    return max(a[1], b[1]) - min(a[3], b[3])


def _gap_1d(lo1, hi1, lo2, hi2):
    return max(lo1, lo2) - min(hi1, hi2)


def _x_overlap_frac(a, b):
    ov = min(a[2], b[2]) - max(a[0], b[0])
    if ov <= 0:
        return 0.0
    narrower = min(a[2] - a[0], b[2] - b[0])
    return ov / narrower if narrower > 0 else 0.0


def analyze_labels(svg_path):
    root = ET.parse(svg_path).getroot()
    vb = [float(v) for v in (root.get("viewBox") or "0 0 100 100").split()]

    labels, art = [], []          # component labels ; per-symbol art text lists
    for child in root:
        tag = child.tag.replace(SVG, "")
        if tag == "text":
            got = []
            _walk_texts(child, (1, 0, 0, 1, 0, 0), got)
            labels.extend(got)
        elif tag == "g" and "translate(" in (child.get("transform") or ""):
            inner = []
            _walk_texts(child, (1, 0, 0, 1, 0, 0), inner)
            if inner:
                art.append(inner)
        elif tag == "g":
            got = []
            _walk_texts(child, (1, 0, 0, 1, 0, 0), got)
            labels.extend(got)

    labels = [t for t in labels if t["size"] >= LABEL_MIN_SIZE]   # ignore BOM rows
    viol = {"A_art_text": [], "B_stack": [], "C_header": []}

    # (A) pin-name / art-text overlap inside each symbol instance
    for texts in art:
        for i in range(len(texts)):
            for j in range(i + 1, len(texts)):
                if _boxes_overlap(texts[i]["box"], texts[j]["box"], -ART_CLEARANCE):
                    viol["A_art_text"].append(
                        f'symbol art: "{texts[i]["s"]}" @({texts[i]["x"]:.0f},{texts[i]["y"]:.0f}) '
                        f'overlaps "{texts[j]["s"]}" @({texts[j]["x"]:.0f},{texts[j]["y"]:.0f})')

    # (B) labels that visually merge into one two-line block
    for i in range(len(labels)):
        for j in range(i + 1, len(labels)):
            a, b = labels[i]["box"], labels[j]["box"]
            if _x_overlap_frac(a, b) >= STACK_X:
                g = _gap_v(a, b)
                if g < STACK_GAP:
                    viol["B_stack"].append(
                        f'"{labels[i]["s"]}" @({labels[i]["x"]:.0f},{labels[i]["y"]:.0f}) and '
                        f'"{labels[j]["s"]}" @({labels[j]["x"]:.0f},{labels[j]["y"]:.0f}) '
                        f'are {_x_overlap_frac(a, b)*100:.0f}% aligned with only {g:.1f} px gap')

    # (C) title / header clearance — title = topmost label on the sheet
    if labels:
        title = min(labels, key=lambda t: t["box"][1])
        tb = title["box"]
        for t in labels:
            if t is title:
                continue
            b = t["box"]
            above = b[1] < tb[1] and _gap_1d(b[0], b[2], tb[0], tb[2]) < 0
            dv = _gap_v(b, tb)
            if above or (dv < TITLE_GAP and _gap_1d(b[0], b[2], tb[0], tb[2]) < TITLE_GAP):
                viol["C_header"].append(
                    f'"{t["s"]}" @({t["x"]:.0f},{t["y"]:.0f}) crowds the sheet title '
                    f'"{title["s"][:38]}" (gap {dv:.1f} px)')

    return {"file": str(svg_path), "labels": len(labels), "symbols_with_text": len(art),
            "counts": {k: len(v) for k, v in viol.items()}, "violations": viol}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("files", nargs="+")
    ap.add_argument("--report", default=None)
    args = ap.parse_args()
    results = [analyze_labels(f) for f in args.files]
    lines = ["# QA label-placement report", "",
             f"gates (labels >= {LABEL_MIN_SIZE:.0f} px only): art-text overlap (<{ART_CLEARANCE} px), stacked labels "
             f"(x-overlap >={STACK_X:.0%} and <{STACK_GAP:.0f} px apart), "
             f"title clearance (<{TITLE_GAP:.0f} px)", ""]
    bad_total = 0
    for r in results:
        c = r["counts"]
        bad = sum(c.values())
        bad_total += bad
        lines.append(f'## {Path(r["file"]).name} — {"PASS" if bad == 0 else "FAIL"}')
        lines.append(f'labels={r["labels"]} symbol-instances-with-art-text={r["symbols_with_text"]}')
        lines.append(f'(A) art-text: {c["A_art_text"]}  (B) stacked labels: {c["B_stack"]}  '
                     f'(C) title: {c["C_header"]}')
        for cls, items in r["violations"].items():
            for it in items:
                lines.append(f"  [{cls[0]}] {it}")
        lines.append("")
    verdict = ("PASS — no art-text overlap, no stacked label pairs, title clear"
               if bad_total == 0 else f"FAIL — {bad_total} label-placement violations")
    lines.append(f"**Overall: {verdict}**")
    print("\n".join(lines))
    if args.report:
        Path(args.report).write_text("\n".join(lines) + "\n")
    sys.exit(0 if bad_total == 0 else 1)


if __name__ == "__main__":
    main()
