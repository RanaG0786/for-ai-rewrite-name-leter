import schemdraw
schemdraw.use('svg')
schemdraw.svgconfig.text = 'text'
import schemdraw.elements as elm
from schemdraw import Drawing

d = Drawing()
d.config(fontsize=10, unit=2.2, lw=1.8)

# ==============================================================================
# STAGE 1: INPUT BUFFER (U1a - NE5532, Unity Gain)
# ==============================================================================
d.add(elm.Dot(open=True).at((0, 0)).label('L_IN\n(RCA)', loc='left', fontsize=10))
d.add(elm.Capacitor().at((0, 0)).to((2.8, 0)).label('C_in\n1µF Film', loc='top', fontsize=8.5))
d.add(elm.Dot().at((2.8, 0)))

# R_bias1 47k to GND
d.add(elm.Resistor().at((2.8, 0)).to((2.8, -2.8)).label('R_bias1\n47kΩ', loc='bottom', fontsize=8.5))
d.add(elm.Ground().at((2.8, -2.8)))

# Wire into U1a (+)
d.add(elm.Line().at((2.8, 0)).to((4.2, 0)))
u1a = d.add(elm.Opamp(sign=True).at((4.2, -0.5)).anchor('in1').label('U1a\nNE5532', loc='center', fontsize=8.5))
# Wait: default Opamp has in1 (top, -) and in2 (bottom, +). Let's flip vertically so + is top or route cleanly.
# Let's redraw cleanly: keep in2 (+) connected to L_IN line at y=0, in1 (-) above for unity feedback.
d.elements.pop()
u1a = d.add(elm.Opamp(sign=True).at((4.2, 0)).anchor('in2'))
d.add(elm.Label(label='U1a\nNE5532', fontsize=8).at((u1a.center[0] - 0.15, u1a.center[1] - 1.15)))

# Unity gain feedback: U1a.out -> U1a.in1
fb_y = u1a.in1[1] + 1.0
d.add(elm.Line().at(u1a.out).to((u1a.out[0] + 0.6, u1a.out[1])))
d.add(elm.Dot().at((u1a.out[0] + 0.6, u1a.out[1])))
d.add(elm.Line().at((u1a.out[0] + 0.6, u1a.out[1])).to((u1a.out[0] + 0.6, fb_y)))
d.add(elm.Line().at((u1a.out[0] + 0.6, fb_y)).to((u1a.in1[0] - 0.5, fb_y)))
d.add(elm.Line().at((u1a.in1[0] - 0.5, fb_y)).to((u1a.in1[0] - 0.5, u1a.in1[1])))
d.add(elm.Line().at((u1a.in1[0] - 0.5, u1a.in1[1])).to(u1a.in1))

# Node A
node_a_x = 9.0
node_a_y = u1a.out[1]
d.add(elm.Line().at((u1a.out[0] + 0.6, node_a_y)).to((node_a_x, node_a_y)))
d.add(elm.Dot().at((node_a_x, node_a_y)))
d.add(elm.Label(label='NODE A', fontsize=8.5).at((node_a_x - 0.7, node_a_y + 0.45)))

# ==============================================================================
# STAGE 2: BAXANDALL TONE CONTROL (U1b - NE5532, Option B ±10dB)
# ==============================================================================
# Main line: NODE A -> R1 (4.7k) -> U1b.in1 (-)
d.add(elm.Resistor().at((node_a_x, node_a_y)).to((12.8, node_a_y)).label('R1\n4.7kΩ', loc='bottom', fontsize=8.5))
d.add(elm.Dot().at((12.8, node_a_y)))

u1b = d.add(elm.Opamp(sign=True).at((14.2, node_a_y)).anchor('in1'))
d.add(elm.Line().at((12.8, node_a_y)).to(u1b.in1))
d.add(elm.Label(label='U1b\nNE5532', fontsize=8).at((u1b.center[0] - 0.15, u1b.center[1] - 1.15)))

# U1b (+) -> R_bias_tone 4.7k to GND (shifted slightly right so VR2 wiper clears it cleanly)
d.add(elm.Line().at(u1b.in2).to((u1b.in2[0] - 0.1, u1b.in2[1])))
d.add(elm.Resistor().at((u1b.in2[0] - 0.1, u1b.in2[1])).to((u1b.in2[0] - 0.1, u1b.in2[1] - 2.3)).label('R_bias2\n4.7kΩ', loc='bottom', fontsize=8))
d.add(elm.Ground().at((u1b.in2[0] - 0.1, u1b.in2[1] - 2.3)))

# Node B = U1b.out
node_b_x = 18.8
d.add(elm.Line().at(u1b.out).to((node_b_x, u1b.out[1])))
d.add(elm.Dot().at((node_b_x, u1b.out[1])))
d.add(elm.Label(label='NODE B', fontsize=8.5).at((node_b_x + 0.85, u1b.out[1] - 0.55)))

# R2 (4.7k) feedback from NODE B to U1b (-) node (12.8, node_a_y)
r2_y = node_a_y + 1.8
d.add(elm.Line().at((node_b_x, u1b.out[1])).to((node_b_x, r2_y)))
d.add(elm.Resistor().at((node_b_x, r2_y)).to((12.8, r2_y)).label('R2 4.7kΩ', loc='top', fontsize=8))
d.add(elm.Line().at((12.8, r2_y)).to((12.8, node_a_y)))

# BASS NETWORK (above R2): NODE A -> Rs 6.8k -> VR1 (B50K) -> Rs 6.8k -> NODE B, Cb 82nF across VR1
bass_y = node_a_y + 4.3
cb_y = bass_y + 1.6
d.add(elm.Line().at((node_a_x, node_a_y)).to((node_a_x, bass_y)))
d.add(elm.Resistor().at((node_a_x, bass_y)).to((11.8, bass_y)).label('Rs1 6.8kΩ', loc='bottom', fontsize=7.5))
d.add(elm.Dot().at((11.8, bass_y)))
vr1 = d.add(elm.Potentiometer().at((11.8, bass_y)).to((16.0, bass_y)).flip())
d.add(elm.Label(label='VR1 B50K (BASS)', fontsize=7.5).at((13.9, bass_y + 0.55)))
d.add(elm.Dot().at((16.0, bass_y)))
d.add(elm.Resistor().at((16.0, bass_y)).to((node_b_x, bass_y)).label('Rs2 6.8kΩ', loc='bottom', fontsize=7.5))
d.add(elm.Line().at((node_b_x, bass_y)).to((node_b_x, r2_y)))
# Cb 82nF across VR1
d.add(elm.Line().at((11.8, bass_y)).to((11.8, cb_y)))
d.add(elm.Capacitor().at((11.8, cb_y)).to((16.0, cb_y)).label('Cb 82nF Film', loc='top', fontsize=8))
d.add(elm.Line().at((16.0, cb_y)).to((16.0, bass_y)))
# VR1 wiper -> U1b (-) node (12.8, r2_y)
d.add(elm.Line().at(vr1.tap).to((vr1.tap[0], r2_y + 0.6)))
d.add(elm.Line().at((vr1.tap[0], r2_y + 0.6)).to((12.8, r2_y + 0.6)))
d.add(elm.Line().at((12.8, r2_y + 0.6)).to((12.8, r2_y)))
d.add(elm.Dot().at((12.8, r2_y)))

# TREBLE NETWORK (below U1b): NODE A -> Ct 4.7nF -> Rs 6.8k -> VR2 (B50K) -> Rs 6.8k -> Ct 4.7nF -> NODE B
treb_y = node_a_y - 5.2
d.add(elm.Line().at((node_a_x, node_a_y)).to((node_a_x, treb_y)))
d.add(elm.Capacitor().at((node_a_x, treb_y)).to((11.0, treb_y)).label('Ct1 4.7nF', loc='bottom', fontsize=7.5))
d.add(elm.Resistor().at((11.0, treb_y)).to((12.8, treb_y)).label('Rs3 6.8kΩ', loc='bottom', fontsize=7.5))
vr2 = d.add(elm.Potentiometer().at((12.8, treb_y)).to((15.8, treb_y)).label('VR2 B50K\n(TREBLE)', loc='bottom', fontsize=8))
d.add(elm.Resistor().at((15.8, treb_y)).to((17.4, treb_y)).label('Rs4 6.8kΩ', loc='bottom', fontsize=7.5))
d.add(elm.Capacitor().at((17.4, treb_y)).to((node_b_x, treb_y)).label('Ct2 4.7nF', loc='bottom', fontsize=7.5))
d.add(elm.Line().at((node_b_x, treb_y)).to((node_b_x, u1b.out[1])))
# VR2 wiper -> U1b (-) node (12.8, node_a_y)
d.add(elm.Line().at(vr2.tap).to((vr2.tap[0], treb_y + 1.0)))
d.add(elm.Line().at((vr2.tap[0], treb_y + 1.0)).to((12.8, treb_y + 1.0)))
d.add(elm.Line().at((12.8, treb_y + 1.0)).to((12.8, node_a_y)))

# ==============================================================================
# STAGE 3: SHUNT VOLUME (VR3 B50K) + SWITCHABLE LOUDNESS (SW1)
# ==============================================================================
vr3_x = 22.8
vr3_top_y = u1b.out[1]
vr3_bot_y = vr3_top_y - 3.6
d.add(elm.Line().at((node_b_x, vr3_top_y)).to((vr3_x, vr3_top_y)))
d.add(elm.Dot().at((vr3_x, vr3_top_y)))
vr3 = d.add(elm.Potentiometer().at((vr3_x, vr3_top_y)).to((vr3_x, vr3_bot_y)))
d.add(elm.Label(label='VR3\nB50K\n(VOL)', fontsize=8, halign='right').at((vr3_x - 1.25, (vr3_top_y + vr3_bot_y) / 2)))
d.add(elm.Ground().at((vr3_x, vr3_bot_y)))

# Loudness network above VR3: C_LB 220nF + R_LB 68k // C_LT 150pF + R_LT 120k -> SW1 -> VR3 wiper
loud_y1 = vr3_top_y + 2.4
loud_y2 = vr3_top_y + 4.1
sw_x = 26.2
d.add(elm.Line().at((vr3_x, vr3_top_y)).to((vr3_x, loud_y2)))
d.add(elm.Dot().at((vr3_x, loud_y1)))
# Branch 1: C_LB 220nF + R_LB 68k
d.add(elm.Capacitor().at((vr3_x, loud_y1)).to((24.4, loud_y1)).label('C_LB 220nF', loc='bottom', fontsize=7.5))
d.add(elm.Resistor().at((24.4, loud_y1)).to((sw_x, loud_y1)).label('R_LB 68kΩ', loc='bottom', fontsize=7.5))
# Branch 2: C_LT 150pF + R_LT 120k
d.add(elm.Capacitor().at((vr3_x, loud_y2)).to((24.4, loud_y2)).label('C_LT 150pF', loc='top', fontsize=7.5))
d.add(elm.Resistor().at((24.4, loud_y2)).to((sw_x, loud_y2)).label('R_LT 120kΩ', loc='top', fontsize=7.5))
# Join branches -> SW1 -> wiper line (cleanly between C_couple and Rg!)
d.add(elm.Line().at((sw_x, loud_y2)).to((sw_x, loud_y1)))
d.add(elm.Dot().at((sw_x, loud_y1)))
sw1 = d.add(elm.Switch().at((sw_x, loud_y1)).to((sw_x, vr3.tap[1])))
d.add(elm.Label(label='SW1\n(LOUD)', fontsize=8, halign='left').at((sw_x + 1.15, (loud_y1 + vr3.tap[1]) / 2)))
d.add(elm.Dot().at((sw_x, vr3.tap[1])))

# ==============================================================================
# STAGE 4: INVERTING GAIN STAGE (U2a - NE5532, +5.8dB)
# ==============================================================================
wiper_y = vr3.tap[1]
d.add(elm.Capacitor().at(vr3.tap).to((26.2, wiper_y)).label('C_couple\n2.2µF', loc='bottom', fontsize=7.5))
d.add(elm.Resistor().at((26.2, wiper_y)).to((29.8, wiper_y)).label('Rg\n8.2kΩ', loc='bottom', fontsize=8))
d.add(elm.Dot().at((29.8, wiper_y)))

u2a = d.add(elm.Opamp(sign=True).at((31.0, wiper_y)).anchor('in1'))
d.add(elm.Line().at((29.8, wiper_y)).to(u2a.in1))
d.add(elm.Label(label='U2a\nNE5532\n(+5.8dB)', fontsize=8).at((u2a.center[0] - 0.15, u2a.center[1] - 1.35)))

# U2a (+) -> R_bias_gain 5.6k to GND
d.add(elm.Line().at(u2a.in2).to((u2a.in2[0] - 0.6, u2a.in2[1])))
d.add(elm.Resistor().at((u2a.in2[0] - 0.6, u2a.in2[1])).to((u2a.in2[0] - 0.6, u2a.in2[1] - 2.3)).label('R_bias3\n5.6kΩ', loc='bottom', fontsize=8))
d.add(elm.Ground().at((u2a.in2[0] - 0.6, u2a.in2[1] - 2.3)))

# Rf 16k feedback: U2a.out -> (29.8, wiper_y)
rf_y = wiper_y + 2.1
u2a_out_tap_x = u2a.out[0] + 0.6
d.add(elm.Line().at(u2a.out).to((u2a_out_tap_x, u2a.out[1])))
d.add(elm.Dot().at((u2a_out_tap_x, u2a.out[1])))
d.add(elm.Line().at((u2a_out_tap_x, u2a.out[1])).to((u2a_out_tap_x, rf_y)))
d.add(elm.Resistor().at((u2a_out_tap_x, rf_y)).to((29.8, rf_y)).label('Rf 16kΩ', loc='top', fontsize=8.5))
d.add(elm.Line().at((29.8, rf_y)).to((29.8, wiper_y)))

# Output: R_out 100Ω -> C_out 4.7µF -> L_OUT
d.add(elm.Resistor().at((u2a_out_tap_x, u2a.out[1])).to((u2a_out_tap_x + 2.8, u2a.out[1])).label('R_out\n100Ω', loc='top', fontsize=8))
d.add(elm.Capacitor().at((u2a_out_tap_x + 2.8, u2a.out[1])).to((u2a_out_tap_x + 5.6, u2a.out[1])).label('C_out\n4.7µF Film', loc='top', fontsize=8))
d.add(elm.Dot(open=True).at((u2a_out_tap_x + 5.6, u2a.out[1])).label('L_OUT\n(RCA)', loc='right', fontsize=10))

# Title
d.add(elm.Label(label='V-SHUNT ULTIMATE PREAMP (LEFT CHANNEL)  —  Option B ±10dB  |  Gain +5.8dB  |  NE5532  ±15V',
                fontsize=12).at((19.0, 7.6)))

d.save('/home/user/vshunt_schematic.svg')
print("saved vshunt_schematic.svg")
