"""Which parts set the V-SHUNT noise, and what would reach the >110 dB claim?  Calculation only.
  text2circuit/.venv/bin/python tool_tests/datasheet_check/noise_budget.py"""
import json

import numpy as np

import calc


def snr(change=None, bypass=None, scale=1.0, **opamp):
    c = calc.Circuit({"VR3": .87}, change=change)
    if scale != 1:                      # all signal resistors lower, capacitors higher: same response
        c.r = [(a, b, v if v >= 90e3 else v * scale) for a, b, v in c.r]
        c.c = [(a, b, v / scale) for a, b, v in c.c]
    if bypass:                          # capacitor from U2a's + input to ground
        c.c.append((c.op[2][0], -1, bypass))
    return -20 * np.log10(calc.noise_rms(c, **opamp))


def main():
    for name in ("vshunt", "vshunt_rev_c"):
        calc.SPEC = json.loads((calc.ROOT / f"text2circuit/specs/{name}.json").read_text(encoding="utf-8"))
        calc.SPEC["nets"].setdefault("RG_IN", [])
        print(name)
        for label, kw in (("as drawn", {}),
                          ("R_bias3 bypassed with 100 nF", {"bypass": 1e-7}),
                          ("R_bias3 bypassed with 1 µF", {"bypass": 1e-6}),
                          ("R_bias3 replaced by a link", {"change": {"R_bias3": 1.0}}),
                          ("link + Rg 4.3k, Rf 8.2k", {"change": {"R_bias3": 1.0, "Rg": 4300, "Rf": 8200}}),
                          ("link + impedances halved", {"change": {"R_bias3": 1.0}, "scale": .5}),
                          ("link + impedances x0.4 (B20K pots)", {"change": {"R_bias3": 1.0}, "scale": .4}),
                          ("link + impedances x0.2 (B10K pots)", {"change": {"R_bias3": 1.0}, "scale": .2}),
                          ("noiseless resistors are impossible; op-amp noise zero", {"en": 0, "inn": 0})):
            print(f"  {label:55s} {snr(**kw):6.1f} dB")
        print("  side effects of the two changes that matter (dB at 1 kHz by volume setting; 20 Hz against 1 kHz)")
        for label, change in (("as drawn", {}), ("link only", {"R_bias3": 1.0}),
                              ("link + Rg 4.3k, Rf 8.2k", {"R_bias3": 1.0, "Rg": 4300, "Rf": 8200}),
                              ("... and C_couple 22 µF", {"R_bias3": 1.0, "Rg": 4300, "Rf": 8200, "C_couple": 22e-6})):
            c = lambda a: calc.Circuit({"VR3": a}, change=change)  # noqa: E731
            law = "  ".join(f"{int(a * 100)} %: {c(a).db(1000):+.1f}" for a in (.15, .5, .87, 1))
            print(f"    {label:28s} {law}   20 Hz: {c(.87).db(20) - c(.87).db(1000):+.2f}")
        scaled(name)


def scaled(name):
    """Whole output side at half impedance: B25K volume pot, Rg, Rf and the loudness parts halved, capacitors doubled."""
    drawn = calc.Circuit
    spec = calc.SPEC
    out_side = {"Rg", "Rf", "R_LB", "R_LB2", "R_LB3", "R_LT", "C_couple", "C_LB", "C_LT"}
    change = {"R_bias3": 1.0}
    for p in spec["parts"]:
        if p["ref"] in out_side:
            change[p["ref"]] = calc.spice.value(p["value"]) * (2 if p["type"] == "capacitor" else .5)
    half = json.loads(json.dumps(spec))
    next(p for p in half["parts"] if p["ref"] == "VR3")["value"] = "B25K VOL"

    def response(s, ch, loud):
        calc.SPEC = s
        return [drawn({"VR3": a}, loud=loud, change=ch).db(f) for a in (.15, .5, .87, 1) for f in (20, 100, 1000, 10000)]

    for loud in (False, True):
        diff = max(abs(a - b) for a, b in zip(response(spec, {}, loud), response(half, change, loud)))
        print(f"  half-impedance output side, loudness {'on' if loud else 'off'}: response differs by at most {diff:.2f} dB")
    calc.SPEC = half
    print(f"  {'half-impedance output side, B25K pot, R_bias3 linked':55s} "
          f"{-20 * np.log10(calc.noise_rms(drawn({'VR3': .87}, change=change))):6.1f} dB")
    calc.SPEC = spec


if __name__ == "__main__":
    main()
