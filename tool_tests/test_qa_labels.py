#!/usr/bin/env python3
"""Self-test for outputs/circuit_draw/qa_labels.py.

A gate that never fires is worthless, so each of the three label-placement gates
is exercised against a hand-built SVG that reproduces the exact review defect:

  A  art-text   -> the LA4440 pin-name bug (VCC printed over OUT2)
  B  stack      -> R3 1kO / R1 10O stacked with a 1 px gap
  C  header     -> Cb 82nF parked 10 px above the sheet title

and a control SVG with well-placed labels, which must pass.

Run:  python tool_tests/test_qa_labels.py
"""
import subprocess
import sys
import tempfile
from pathlib import Path

QA = Path(__file__).resolve().parents[1] / "outputs" / "circuit_draw" / "qa_labels.py"

HEAD = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 400">'
        '<style>.wire{stroke:#000;stroke-width:3.2}</style>')

# --- A: two pin names inside one symbol instance, printed on each other ------
ART_BAD = HEAD + (
    '<g transform="translate(300,200)"><g transform="scale(2)">'
    '<rect x="-40" y="-50" width="80" height="100" fill="none" stroke="#000"/>'
    '<text x="14" y="-42" font-size="7">VCC</text>'
    '<text x="37" y="-38" font-size="7" text-anchor="end">OUT2</text>'
    '</g></g></svg>')

# --- B: two component labels stacked 1 px apart -----------------------------
STACK_BAD = HEAD + (
    '<text x="200" y="150" font-size="30" font-family="Times">R3 1kOhm</text>'
    '<text x="200" y="185" font-size="30" font-family="Times">R1 10Ohm</text>'
    '</svg>')

# --- C: a part label 10 px above the sheet title ----------------------------
TITLE_BAD = HEAD + (
    '<text x="60" y="40" font-size="30" font-family="Times">V-SHUNT ULTIMATE PREAMP</text>'
    '<text x="200" y="10" font-size="30" font-family="Times">Cb 82nF</text>'
    '</svg>')

# --- control: correct placement, must pass ---------------------------------
GOOD = HEAD + (
    '<g transform="translate(300,200)"><g transform="scale(2)">'
    '<rect x="-40" y="-50" width="80" height="100" fill="none" stroke="#000"/>'
    '<text x="6" y="-43" font-size="7">VCC</text>'
    '<text x="36" y="-26" font-size="7" text-anchor="end">OUT2</text>'
    '</g></g>'
    '<text x="60" y="40" font-size="30" font-family="Times">V-SHUNT ULTIMATE PREAMP</text>'
    '<text x="120" y="150" font-size="30" font-family="Times">R3 1kOhm</text>'
    '<text x="120" y="200" font-size="30" font-family="Times">R1 10Ohm</text>'
    '<text x="420" y="150" font-size="30" font-family="Times">Cb 82nF</text>'
    '</svg>')


def run(svg_text):
    with tempfile.NamedTemporaryFile("w", suffix=".svg", delete=False) as f:
        f.write(svg_text)
        name = f.name
    p = subprocess.run([sys.executable, str(QA), name], capture_output=True, text=True)
    return p.returncode, p.stdout


CASES = [("art-text overlap (LA4440 VCC/OUT2)", ART_BAD, "A_art_text"),
         ("stacked labels (R3/R1 1 px)", STACK_BAD, "B_stack"),
         ("label crowding the title (Cb)", TITLE_BAD, "C_header")]


def main():
    failures = []
    for label, svg, gate in CASES:
        code, out = run(svg)
        # gate name in the printed class tag is the first letter
        fired = code != 0 and f"[{gate[0]}]" in out
        print(f'{"ok  " if fired else "FAIL"} gate fires: {label}')
        if not fired:
            failures.append(label)
    code, out = run(GOOD)
    ok = code == 0
    print(f'{"ok  " if ok else "FAIL"} control sheet passes all three gates')
    if not ok:
        failures.append("control sheet")
        print(out)
    print(f"\n{len(CASES) + 1 - len(failures)}/{len(CASES) + 1} checks passed")
    return 0 if not failures else 1


if __name__ == "__main__":
    sys.exit(main())
