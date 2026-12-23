import schemdraw
schemdraw.use('svg')
schemdraw.svgconfig.text = 'text'
import schemdraw.elements as elm
from schemdraw import Drawing

from schematic_qa import (
    add_horizontal_resistor,
    assert_aligned,
    assert_bjt_upright,
    render_png,
)

d = Drawing()
d.config(fontsize=11, unit=2.2, lw=2.0)

Y_GND = 0.0
Y_VCC = 12.0

# ---------------- LA4440 (IC) ----------------
la = d.add(elm.Ic(pins=[
    elm.IcPin(name='VCC', side='top'),
    elm.IcPin(name='GND', side='bottom'),
    elm.IcPin(name='OUT1', side='right'),
    elm.IcPin(name='OUT2', side='right'),
], pinspacing=1.6, edgepadW=1.2, edgepadH=0.8).at((2.5, 4.4)).label('LA4440', loc='center', fontsize=12))

# Verify LA4440 output pin order: OUT2 must be above OUT1
assert la.OUT2[1] > la.OUT1[1], f"Expected OUT2 above OUT1: {la.OUT2} vs {la.OUT1}"

# ---------------- T1 input transformer (t=12 -> height 4.8) ----------------
t1 = d.add(elm.Transformer(t1=12, t2=12, core=True).right()
           .tap(name='CT', pos=6, side='secondary').at((10.5, 3.2)).label('T1', loc='top', fontsize=12))

# Orthogonal 90-degree routing: LA4440 -> T1
mid_t1_x = 8.5
d.add(elm.Line().at(la.OUT2).to((mid_t1_x, la.OUT2[1])))
d.add(elm.Line().at((mid_t1_x, la.OUT2[1])).to((mid_t1_x, t1.p1[1])))
d.add(elm.Line().at((mid_t1_x, t1.p1[1])).to(t1.p1))

d.add(elm.Line().at(la.OUT1).to((mid_t1_x, la.OUT1[1])))
d.add(elm.Line().at((mid_t1_x, la.OUT1[1])).to((mid_t1_x, t1.p2[1])))
d.add(elm.Line().at((mid_t1_x, t1.p2[1])).to(t1.p2))

# ---------------- Drivers & Power Transistors (ALL upright .right()) ----------------
q1d = d.add(elm.BjtNpn(circle=True).right().at((22.0, 8.0)))
d.add(elm.Label(label='Q1_DRV\nBD139', fontsize=8.5, halign='right').at((q1d.base[0] - 0.3, q1d.base[1] + 0.9)))

q2d = d.add(elm.BjtNpn(circle=True).right().at((22.0, 3.2)))
d.add(elm.Label(label='Q2_DRV\nBD139', fontsize=8.5, halign='right').at((q2d.base[0] - 0.3, q2d.base[1] + 0.9)))

q1p = d.add(elm.BjtNpn(circle=True).right().at((30.0, q1d.emitter[1])))
d.add(elm.Label(label='Q1_PWR\n2SC5200', fontsize=8.5, halign='right').at((q1p.base[0] - 0.3, q1p.base[1] + 0.9)))

q2p = d.add(elm.BjtNpn(circle=True).right().at((30.0, q2d.emitter[1])))
d.add(elm.Label(label='Q2_PWR\n2SC5200', fontsize=8.5, halign='right').at((q2p.base[0] - 0.3, q2p.base[1] + 0.9)))

for name, q in [('Q1_DRV', q1d), ('Q2_DRV', q2d), ('Q1_PWR', q1p), ('Q2_PWR', q2p)]:
    assert_bjt_upright(q, name)

# ---------------- T2 output transformer (t=12 -> height 4.8) ----------------
t2 = d.add(elm.Transformer(t1=12, t2=12, core=True).right()
           .tap(name='CT', pos=6, side='primary').at((38.5, q2p.emitter[1])).label('T2', loc='top', fontsize=12))

# ---------------- Speaker ----------------
spk = d.add(elm.Speaker().at((43.5, 4.2)).label('SPEAKER', loc='right', fontsize=11))

# ---------------- Assert exact horizontal signal alignments ----------------
assert_aligned(t1.s1, q1d.base, 'y', 'T1.s1 -> Q1_DRV.base')
assert_aligned(t1.s2, q2d.base, 'y', 'T1.s2 -> Q2_DRV.base')
assert_aligned(q1d.emitter, q1p.base, 'y', 'Q1_DRV.emitter -> Q1_PWR.base')
assert_aligned(q2d.emitter, q2p.base, 'y', 'Q2_DRV.emitter -> Q2_PWR.base')
assert_aligned(q1p.emitter, t2.p1, 'y', 'Q1_PWR.emitter -> T2.p1')
assert_aligned(q2p.emitter, t2.p2, 'y', 'Q2_PWR.emitter -> T2.p2')

# ---------------- Resistors (fixed-length bodies with wire leads) ----------------
add_horizontal_resistor(d, t1.s1[0], q1d.base[0], t1.s1[1], 'R1 10Ω', loc='top')
add_horizontal_resistor(d, t1.s2[0], q2d.base[0], t1.s2[1], 'R2 10Ω', loc='bottom')
add_horizontal_resistor(d, q1d.emitter[0], q1p.base[0], q1d.emitter[1], 'R5 100Ω', loc='top')
add_horizontal_resistor(d, q2d.emitter[0], q2p.base[0], q2d.emitter[1], 'R6 100Ω', loc='bottom')
add_horizontal_resistor(d, q1p.emitter[0], t2.p1[0], q1p.emitter[1], 'R7 0.22Ω', loc='top')
add_horizontal_resistor(d, q2p.emitter[0], t2.p2[0], q2p.emitter[1], 'R8 0.22Ω', loc='bottom')

# ---------------- Trimmed Power Rails (+12V and GND) ----------------
x_rail_start = 1.0
x_vcc_end = q2p.collector[0] + 1.4 + 1.2
x_gnd_end = 18.6 + 1.2

d.add(elm.Line().at((x_rail_start, Y_VCC)).to((x_vcc_end, Y_VCC)).label('+12V', loc='left', fontsize=12))
d.add(elm.Line().at((x_rail_start, Y_GND)).to((x_gnd_end, Y_GND)).label('GND', loc='left', fontsize=12))

# LA4440 power pins to rails
d.add(elm.Line().at(la.VCC).to((la.VCC[0], Y_VCC)))
d.add(elm.Dot().at((la.VCC[0], Y_VCC)))
d.add(elm.Line().at(la.GND).to((la.GND[0], Y_GND)))
d.add(elm.Dot().at((la.GND[0], Y_GND)))

# ---------------- Bias Divider (R3, R4, C2) ----------------
bias_y = t1.CT[1]
bx = 14.4
cx = 18.6

d.add(elm.Resistor().at((bx, Y_VCC)).to((bx, 8.7)))
d.add(elm.Label(label='R3 1kΩ', fontsize=8.5, halign='right').at((bx - 1.35, 10.35)))
d.add(elm.Dot().at((bx, Y_VCC)))
d.add(elm.Line().at((bx, 8.7)).to((bx, bias_y)))
d.add(elm.Dot().at((bx, bias_y)))

d.add(elm.Line().at((bx, bias_y)).to((bx, 2.5)))
d.add(elm.Resistor().at((bx, 2.5)).to((bx, Y_GND)))
d.add(elm.Label(label='R4 130Ω', fontsize=8.5, halign='right').at((bx - 1.5, 1.25)))
d.add(elm.Dot().at((bx, Y_GND)))

d.add(elm.Line().at((cx, bias_y)).to((cx, 2.5)))
d.add(elm.Capacitor(polar=True).at((cx, 2.5)).to((cx, Y_GND)))
d.add(elm.Label(label='C2 47µF', fontsize=8.5, halign='left').at((cx + 1.45, 1.25)))
d.add(elm.Dot().at((cx, Y_GND)))

d.add(elm.Line().at(t1.CT).to((cx, bias_y)))
d.add(elm.Dot().at(t1.CT))
d.add(elm.Dot().at((cx, bias_y)))  # explicit dot at C2 positive T-junction
d.add(elm.Label(label='BIAS 1.38V', fontsize=8.5).at((t1.CT[0] + 1.5, bias_y + 0.5)))

# ---------------- Collector ties to +12V ----------------
for q in (q1d, q1p):
    cx_q = q.collector[0]
    d.add(elm.Line().at(q.collector).to((cx_q, Y_VCC)))
    d.add(elm.Dot().at((cx_q, Y_VCC)))

for q in (q2d, q2p):
    c_x, c_y = q.collector
    jog_x = c_x + 1.4
    d.add(elm.Line().at((c_x, c_y)).to((c_x, c_y + 0.4)))
    d.add(elm.Line().at((c_x, c_y + 0.4)).to((jog_x, c_y + 0.4)))
    d.add(elm.Line().at((jog_x, c_y + 0.4)).to((jog_x, Y_VCC)))
    d.add(elm.Dot().at((jog_x, Y_VCC)))

# ---------------- T2 primary CT -> local GND & secondary -> Speaker ----------------
gnd_pt = (t2.CT[0] - 1.5, t2.CT[1])
d.add(elm.Line().at(t2.CT).to(gnd_pt))
d.add(elm.Ground().at(gnd_pt))

d.add(elm.Wire('-|').at(t2.s1).to(spk.in1))
d.add(elm.Wire('-|').at(t2.s2).to(spk.in2))

# ---------------- Save with white background & render PNG ----------------
svg_path = '/home/user/schematic_final.svg'
png_path = '/home/user/schematic_final.png'
d.save(svg_path)
render_png(svg_path, png_path, width=1500, height=520)
print("ALL ASSERTIONS PASSED — saved schematic_final.svg & schematic_final.png")
