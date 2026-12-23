"""Example 1: LA4440 Transformer-Coupled Push-Pull Booster (data-driven)."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import schemdraw
schemdraw.use("svg")
schemdraw.svgconfig.text = "text"
import schemdraw.elements as elm
from schemdraw import Drawing

from schematic_generator.model import Circuit, Component
from schematic_generator.validate import validate_circuit
from schematic_generator.layout import assert_aligned, assert_bjt_upright
from schematic_generator.router import add_horizontal_resistor, route_orthogonal_mid
from schematic_generator.render import render_circuit_outputs
from schematic_generator.qa import check_png


def build_circuit() -> Circuit:
    c = Circuit(name="LA4440 Push-Pull Booster", supplies=["+12V"], grounds=["GND"])
    c.add(Component("U1", "ic_la4440", "LA4440", {"VCC": "+12V", "GND": "GND", "OUT2": "LA_OUT2", "OUT1": "LA_OUT1"}))
    c.add(Component("T1", "transformer_ct_sec", "T1", {"p1": "LA_OUT2", "p2": "LA_OUT1", "s1": "T1_S1", "CT": "BIAS", "s2": "T1_S2"}))
    c.add(Component("R1", "resistor", "10Ω", {"1": "T1_S1", "2": "Q1D_B"}))
    c.add(Component("R2", "resistor", "10Ω", {"1": "T1_S2", "2": "Q2D_B"}))
    c.add(Component("R3", "resistor", "1kΩ", {"1": "+12V", "2": "BIAS"}))
    c.add(Component("R4", "resistor", "130Ω", {"1": "BIAS", "2": "GND"}))
    c.add(Component("C2", "capacitor_polar", "47µF", {"1": "BIAS", "2": "GND"}))
    c.add(Component("Q1_DRV", "bjt_npn", "BD139", {"B": "Q1D_B", "C": "+12V", "E": "Q1D_E"}))
    c.add(Component("Q2_DRV", "bjt_npn", "BD139", {"B": "Q2D_B", "C": "+12V", "E": "Q2D_E"}))
    c.add(Component("R5", "resistor", "100Ω", {"1": "Q1D_E", "2": "Q1P_B"}))
    c.add(Component("R6", "resistor", "100Ω", {"1": "Q2D_E", "2": "Q2P_B"}))
    c.add(Component("Q1_PWR", "bjt_npn", "2SC5200", {"B": "Q1P_B", "C": "+12V", "E": "Q1P_E"}))
    c.add(Component("Q2_PWR", "bjt_npn", "2SC5200", {"B": "Q2P_B", "C": "+12V", "E": "Q2P_E"}))
    c.add(Component("R7", "resistor", "0.22Ω", {"1": "Q1P_E", "2": "T2_P1"}))
    c.add(Component("R8", "resistor", "0.22Ω", {"1": "Q2P_E", "2": "T2_P2"}))
    c.add(Component("T2", "transformer_ct_pri", "T2", {"p1": "T2_P1", "CT": "GND", "p2": "T2_P2", "s1": "SPK_1", "s2": "SPK_2"}))
    c.add(Component("SPK", "speaker", "SPEAKER", {"in1": "SPK_1", "in2": "SPK_2"}))
    return c


def render_la4440(svg_path="/home/user/schematic_final.svg", png_path="/home/user/schematic_final.png"):
    circuit = build_circuit()
    errors = validate_circuit(circuit)
    if errors:
        raise ValueError("Validation failed:\n" + "\n".join(errors))

    d = Drawing()
    d.config(fontsize=11, unit=2.2, lw=2.0)
    Y_GND, Y_VCC = 0.0, 12.0

    la = d.add(elm.Ic(pins=[
        elm.IcPin(name="VCC", side="top"),
        elm.IcPin(name="GND", side="bottom"),
        elm.IcPin(name="OUT1", side="right"),
        elm.IcPin(name="OUT2", side="right"),
    ], pinspacing=1.6, edgepadW=1.2, edgepadH=0.8).at((2.5, 4.4)).label("LA4440", loc="center", fontsize=12))
    assert la.OUT2[1] > la.OUT1[1]

    t1 = d.add(elm.Transformer(t1=12, t2=12, core=True).right()
               .tap(name="CT", pos=6, side="secondary").at((10.5, 3.2)).label("T1", loc="top", fontsize=12))
    route_orthogonal_mid(d, la.OUT2, t1.p1, 8.5)
    route_orthogonal_mid(d, la.OUT1, t1.p2, 8.5)

    q1d = d.add(elm.BjtNpn(circle=True).right().at((22.0, 8.0)))
    d.add(elm.Label(label="Q1_DRV\nBD139", fontsize=8.5, halign="right").at((q1d.base[0] - 0.3, q1d.base[1] + 0.9)))
    q2d = d.add(elm.BjtNpn(circle=True).right().at((22.0, 3.2)))
    d.add(elm.Label(label="Q2_DRV\nBD139", fontsize=8.5, halign="right").at((q2d.base[0] - 0.3, q2d.base[1] + 0.9)))
    q1p = d.add(elm.BjtNpn(circle=True).right().at((30.0, q1d.emitter[1])))
    d.add(elm.Label(label="Q1_PWR\n2SC5200", fontsize=8.5, halign="right").at((q1p.base[0] - 0.3, q1p.base[1] + 0.9)))
    q2p = d.add(elm.BjtNpn(circle=True).right().at((30.0, q2d.emitter[1])))
    d.add(elm.Label(label="Q2_PWR\n2SC5200", fontsize=8.5, halign="right").at((q2p.base[0] - 0.3, q2p.base[1] + 0.9)))
    for name, q in [("Q1_DRV", q1d), ("Q2_DRV", q2d), ("Q1_PWR", q1p), ("Q2_PWR", q2p)]:
        assert_bjt_upright(q, name)

    t2 = d.add(elm.Transformer(t1=12, t2=12, core=True).right()
               .tap(name="CT", pos=6, side="primary").at((38.5, q2p.emitter[1])).label("T2", loc="top", fontsize=12))
    spk = d.add(elm.Speaker().at((43.5, 4.2)).label("SPEAKER", loc="right", fontsize=11))

    assert_aligned(t1.s1, q1d.base, "y", "T1.s1 -> Q1_DRV.base")
    assert_aligned(t1.s2, q2d.base, "y", "T1.s2 -> Q2_DRV.base")
    assert_aligned(q1d.emitter, q1p.base, "y", "Q1_DRV.emitter -> Q1_PWR.base")
    assert_aligned(q2d.emitter, q2p.base, "y", "Q2_DRV.emitter -> Q2_PWR.base")
    assert_aligned(q1p.emitter, t2.p1, "y", "Q1_PWR.emitter -> T2.p1")
    assert_aligned(q2p.emitter, t2.p2, "y", "Q2_PWR.emitter -> T2.p2")

    add_horizontal_resistor(d, t1.s1[0], q1d.base[0], t1.s1[1], "R1 10Ω", loc="top")
    add_horizontal_resistor(d, t1.s2[0], q2d.base[0], t1.s2[1], "R2 10Ω", loc="bottom")
    add_horizontal_resistor(d, q1d.emitter[0], q1p.base[0], q1d.emitter[1], "R5 100Ω", loc="top")
    add_horizontal_resistor(d, q2d.emitter[0], q2p.base[0], q2d.emitter[1], "R6 100Ω", loc="bottom")
    add_horizontal_resistor(d, q1p.emitter[0], t2.p1[0], q1p.emitter[1], "R7 0.22Ω", loc="top")
    add_horizontal_resistor(d, q2p.emitter[0], t2.p2[0], q2p.emitter[1], "R8 0.22Ω", loc="bottom")

    d.add(elm.Line().at((1.0, Y_VCC)).to((q2p.collector[0] + 2.6, Y_VCC)).label("+12V", loc="left", fontsize=12))
    d.add(elm.Line().at((1.0, Y_GND)).to((19.8, Y_GND)).label("GND", loc="left", fontsize=12))
    d.add(elm.Line().at(la.VCC).to((la.VCC[0], Y_VCC))); d.add(elm.Dot().at((la.VCC[0], Y_VCC)))
    d.add(elm.Line().at(la.GND).to((la.GND[0], Y_GND))); d.add(elm.Dot().at((la.GND[0], Y_GND)))

    bias_y, bx, cx = t1.CT[1], 14.4, 18.6
    d.add(elm.Resistor().at((bx, Y_VCC)).to((bx, 8.7)))
    d.add(elm.Label(label="R3 1kΩ", fontsize=8.5, halign="right").at((bx - 1.35, 10.35)))
    d.add(elm.Dot().at((bx, Y_VCC)))
    d.add(elm.Line().at((bx, 8.7)).to((bx, bias_y))); d.add(elm.Dot().at((bx, bias_y)))
    d.add(elm.Line().at((bx, bias_y)).to((bx, 2.5)))
    d.add(elm.Resistor().at((bx, 2.5)).to((bx, Y_GND)))
    d.add(elm.Label(label="R4 130Ω", fontsize=8.5, halign="right").at((bx - 1.5, 1.25)))
    d.add(elm.Dot().at((bx, Y_GND)))
    d.add(elm.Line().at((cx, bias_y)).to((cx, 2.5)))
    d.add(elm.Capacitor(polar=True).at((cx, 2.5)).to((cx, Y_GND)))
    d.add(elm.Label(label="C2 47µF", fontsize=8.5, halign="left").at((cx + 1.45, 1.25)))
    d.add(elm.Dot().at((cx, Y_GND)))
    d.add(elm.Line().at(t1.CT).to((cx, bias_y)))
    d.add(elm.Dot().at(t1.CT)); d.add(elm.Dot().at((cx, bias_y)))
    d.add(elm.Label(label="BIAS 1.38V", fontsize=8.5).at((t1.CT[0] + 1.5, bias_y + 0.5)))

    for q in (q1d, q1p):
        d.add(elm.Line().at(q.collector).to((q.collector[0], Y_VCC)))
        d.add(elm.Dot().at((q.collector[0], Y_VCC)))
    for q in (q2d, q2p):
        c_x, c_y = q.collector
        jog_x = c_x + 1.4
        d.add(elm.Line().at((c_x, c_y)).to((c_x, c_y + 0.4)))
        d.add(elm.Line().at((c_x, c_y + 0.4)).to((jog_x, c_y + 0.4)))
        d.add(elm.Line().at((jog_x, c_y + 0.4)).to((jog_x, Y_VCC)))
        d.add(elm.Dot().at((jog_x, Y_VCC)))

    gnd_pt = (t2.CT[0] - 1.5, t2.CT[1])
    d.add(elm.Line().at(t2.CT).to(gnd_pt)); d.add(elm.Ground().at(gnd_pt))
    d.add(elm.Label(label="GND", fontsize=8.5, halign="center").at((gnd_pt[0], gnd_pt[1] - 1.0)))
    d.add(elm.Wire("-|").at(t2.s1).to(spk.in1))
    d.add(elm.Wire("-|").at(t2.s2).to(spk.in2))

    render_circuit_outputs(d, svg_path, png_path, width=1500, height=520)
    return check_png(png_path)


if __name__ == "__main__":
    print("LA4440 QA:", render_la4440())
