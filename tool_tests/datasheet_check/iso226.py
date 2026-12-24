"""ISO 226:2003 equal-loudness formula: how much extra bass a turned-down volume needs.

Lp = (10/af)·lg(Af) − Lu + 94,   Af = 4.47e-3·(10^(0.025·Ln) − 1.15) + [0.4·10^((Tf+Lu)/10 − 9)]^af
Formula and table: https://www.dsprelated.com/showcode/174.php
"""
import math

#      f Hz:   (af,    Lu,   Tf)
TABLE = {50: (.432, -15.9, 44.0), 100: (.367, -8.1, 26.5), 1000: (.250, 0.0, 2.4), 10000: (.271, -10.7, 13.9)}


def spl(f, phon):
    af, lu, tf = TABLE[f]
    a = 4.47e-3 * (10 ** (.025 * phon) - 1.15) + (.4 * 10 ** ((tf + lu) / 10 - 9)) ** af
    return 10 / af * math.log10(a) - lu + 94


def extra(f, loud=80, quiet=40):
    """Boost needed at f, relative to 1 kHz, when the level drops from loud to quiet (phon)."""
    return (spl(f, quiet) - spl(1000, quiet)) - (spl(f, loud) - spl(1000, loud))


if __name__ == "__main__":
    for quiet in (70, 60, 40):
        print(f"80 -> {quiet} phon: " + ", ".join(f"{f} Hz {extra(f, quiet=quiet):+.1f} dB" for f in (50, 100, 10000)))
