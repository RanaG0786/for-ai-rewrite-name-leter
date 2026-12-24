"""Symbol definitions and expected pin-anchor maps."""
from typing import Dict, Tuple

# Canonical pin sets required for each logical component kind
SYMBOL_PINS: Dict[str, Tuple[str, ...]] = {
    "resistor": ("1", "2"),
    "capacitor": ("1", "2"),
    "capacitor_polar": ("1", "2"),
    "potentiometer": ("1", "2", "3"),
    "switch": ("1", "2"),
    "bjt_npn": ("B", "C", "E"),
    "opamp": ("in+", "in-", "out"),
    "transformer_ct_sec": ("p1", "p2", "s1", "s2", "CT"),
    "transformer_ct_pri": ("p1", "p2", "CT", "s1", "s2"),
    "speaker": ("in1", "in2"),
    "ic_la4440": ("VCC", "GND", "OUT1", "OUT2"),
    "port": ("1",),
}
