# Generator for the transformer-coupled push-pull amplifier schematic.
# Produces a clean black-and-white 2D SVG using standard IEEE symbols.

W, H = 1200, 750
out = []

def add(s): out.append(s)

def wire(pts, w=2):
    d = "M " + " L ".join(f"{x:.1f} {y:.1f}" for x, y in pts)
    add(f'<path d="{d}" fill="none" stroke="black" stroke-width="{w}" stroke-linejoin="round" stroke-linecap="round"/>')

def dot(x, y, r=4):
    add(f'<circle cx="{x}" cy="{y}" r="{r}" fill="black"/>')

def text(x, y, s, size=13, anchor="middle", weight="normal"):
    add(f'<text x="{x}" y="{y}" font-family="Helvetica,Arial,sans-serif" font-size="{size}" '
        f'text-anchor="{anchor}" font-weight="{weight}" fill="black">{s}</text>')

def resistor_h(x1, x2, y, label=None, dy=-13):
    lead = 14; xa = x1 + lead; xb = x2 - lead; n = 6; a = 7
    seg = (xb - xa) / n
    p = [(x1, y), (xa, y)]
    for i in range(n):
        xx = xa + seg * (i + 0.5); yy = y + (a if i % 2 == 0 else -a)
        p.append((xx, yy))
    p += [(xb, y), (x2, y)]
    d = "M " + " L ".join(f"{x:.1f} {y:.1f}" for x, y in p)
    add(f'<path d="{d}" fill="none" stroke="black" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>')
    if label:
        text((x1 + x2) / 2, y + dy, label, size=11)

def resistor_v(x, y1, y2, label=None, dx=13):
    lead = 14; ya = y1 + lead; yb = y2 - lead; n = 6; a = 7
    seg = (yb - ya) / n
    p = [(x, y1), (x, ya)]
    for i in range(n):
        yy = ya + seg * (i + 0.5); xx = x + (a if i % 2 == 0 else -a)
        p.append((xx, yy))
    p += [(x, yb), (x, y2)]
    d = "M " + " L ".join(f"{x:.1f} {y:.1f}" for x, y in p)
    add(f'<path d="{d}" fill="none" stroke="black" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>')
    if label:
        text(x + dx, (y1 + y2) / 2, label, size=11, anchor="start")

def cap_pol_v(x, y1, y2, label=None):
    mid = (y1 + y2) / 2; gap = 22; yt = mid - gap / 2; yb = mid + gap / 2
    wire([(x, y1), (x, yt)]); wire([(x, yb), (x, y2)])
    # positive (top) plate: straight line
    add(f'<line x1="{x-16}" y1="{yt}" x2="{x+16}" y2="{yt}" stroke="black" stroke-width="2.5"/>')
    # negative (bottom) plate: curved (bulges away)
    add(f'<path d="M {x-16} {yb} A 16 10 0 0 0 {x+16} {yb}" fill="none" stroke="black" stroke-width="2"/>')
    text(x + 24, yt + 5, "+", size=14, anchor="middle")
    if label:
        text(x + 32, mid, label, size=11, anchor="start")

def transistor(x, y, name, sub):
    r = 28
    add(f'<circle cx="{x}" cy="{y}" r="{r}" fill="white" stroke="black" stroke-width="2"/>')
    wire([(x - r, y), (x - r - 26, y)])   # base (left)
    wire([(x, y - r), (x, y - r - 20)])   # collector (up)
    wire([(x, y + r), (x, y + r + 26)])   # emitter (down)
    ay = y + r + 11
    add(f'<path d="M {x-5} {ay-7} L {x+5} {ay-7} L {x} {ay+4} Z" fill="black"/>')  # NPN arrow (out)
    text(x - r - 30, y - 7, "B", size=12, anchor="end")
    text(x + 8, y - r - 22, "C", size=12, anchor="start")
    text(x + 8, y + r + 34, "E", size=12, anchor="start")
    text(x + r + 10, y - 2, name, size=11, anchor="start", weight="bold")
    text(x + r + 10, y + 14, sub, size=10, anchor="start")

def coil(xc, y1, y2, n, bulge):
    lh = (y2 - y1) / n
    sweep = 1 if bulge > 0 else 0
    for i in range(n):
        yc = y1 + lh * (i + 0.5)
        add(f'<path d="M {xc:.1f} {yc-lh/2:.1f} A {lh/2:.1f} {lh/2:.1f} 0 0 {sweep} '
            f'{xc:.1f} {yc+lh/2:.1f}" fill="none" stroke="black" stroke-width="2"/>')

def transformer(xp, xs, y1, y2, label):
    n = 4
    coil(xp, y1, y2, n, 1)    # primary bulge right (toward secondary)
    coil(xs, y1, y2, n, -1)   # secondary bulge left (toward primary)
    wire([(xp, y1), (xp - 28, y1)]); wire([(xp, y2), (xp - 28, y2)])
    wire([(xs, y1), (xs + 28, y1)]); wire([(xs, y2), (xs + 28, y2)])
    # phase dots on top leads
    dot(xp - 14, y1, 3.5); dot(xs + 14, y1, 3.5)
    text((xp + xs) / 2, y2 + 28, label, size=12, weight="bold")

def ground(x, y):
    wire([(x, y), (x, y + 16)])
    for w, yy in [(13, y + 16), (9, y + 22), (5, y + 28)]:
        add(f'<line x1="{x-w}" y1="{yy}" x2="{x+w}" y2="{yy}" stroke="black" stroke-width="2"/>')

def speaker(x, y, label):
    r = 32
    add(f'<circle cx="{x}" cy="{y}" r="{r}" fill="white" stroke="black" stroke-width="2"/>')
    add(f'<path d="M {x-r+8} {y-15} L {x+r-10} {y} L {x-r+8} {y+15} Z" fill="none" stroke="black" stroke-width="2"/>')
    text(x, y + r + 24, label, size=12)

def hop_h(x, y):  # horizontal wire hops over a vertical crossing
    add(f'<line x1="{x-9}" y1="{y}" x2="{x+9}" y2="{y}" stroke="white" stroke-width="3.5"/>')
    add(f'<path d="M {x-9} {y} A 9 9 0 0 0 {x+9} {y}" fill="none" stroke="black" stroke-width="2"/>')

def hop_v(x, y):  # vertical wire hops over a horizontal crossing
    add(f'<line x1="{x}" y1="{y-9}" x2="{x}" y2="{y+9}" stroke="white" stroke-width="3.5"/>')
    add(f'<path d="M {x} {y-9} A 9 9 0 0 1 {x} {y+9}" fill="none" stroke="black" stroke-width="2"/>')

# ------------------------------------------------------------------ build
add(f'<rect x="0" y="0" width="{W}" height="{H}" fill="white"/>')

# ---- power rails ----
wire([(40, 75), (1160, 75)], 3)
wire([(40, 675), (1160, 675)], 3)
text(600, 58, "+12V DC", size=16, weight="bold")
text(600, 702, "GND (-12V)", size=16, weight="bold")
ground(40, 675)

# ---- title ----
text(600, 30, "Transformer-Coupled Push-Pull Amplifier — LA4440 BTL Driver", size=15, weight="bold")

# ---- C1 decoupling (far right, clear of all other nets) ----
cap_pol_v(1130, 75, 675, label=None)
text(1100, 375, "C1 1000µF 25V", size=11, anchor="end")

# ---- LA4440 BTL BOARD ----
add(f'<rect x="50" y="250" width="180" height="240" fill="white" stroke="black" stroke-width="2.5"/>')
text(140, 300, "LA4440", size=17, weight="bold")
text(140, 322, "BTL BOARD", size=13)
# terminals
wire([(140, 250), (140, 75)]);  dot(140, 75)         # +12V
text(140, 242, "+12V", size=11, anchor="middle")
wire([(140, 490), (140, 675)]);  dot(140, 675)       # GND
text(140, 482, "GND", size=11, anchor="middle")
wire([(230, 300), (290, 300), (290, 170), (317, 170)]); dot(317, 170)   # BTL SPK (+)
text(238, 296, "BTL SPK (+)", size=11, anchor="start")
wire([(230, 440), (290, 440), (290, 580), (317, 580)]); dot(317, 580)   # BTL SPK (-)
text(238, 436, "BTL SPK (−)", size=11, anchor="start")

# ---- T1 driver transformer ----
transformer(345, 400, 170, 580, "T1 (Driver Transformer)")
# center tap -> bias node
wire([(400, 375), (500, 375)]); dot(400, 375); dot(500, 375)

# ---- R1 / R2 (10 ohm) between T1 secondary and driver bases ----
wire([(428, 170), (445, 170)]); resistor_v(445, 170, 235); wire([(445, 235), (532, 235)]); dot(532, 235)
wire([(428, 580), (445, 580)]); resistor_v(445, 580, 515); wire([(445, 515), (532, 515)]); dot(532, 515)

# ---- bias divider + C2 ----
resistor_v(500, 75, 375)     # R3
resistor_v(500, 375, 675)    # R4
cap_pol_v(535, 375, 675, label=None)
wire([(500, 375), (535, 375)]); dot(535, 375)
text(500, 110, "R3 1kΩ 1W", size=11)
text(500, 642, "R4 130Ω 1W", size=11)
text(560, 525, "C2 47µF 25V", size=11, anchor="start")
text(500, 358, "BIAS (~1.38V)", size=11, weight="bold")

# R1/R2 hop over R3 ; Q2_DRV riser hops over R1 and CT wire
hop_h(500, 235)
hop_h(500, 515)
hop_v(480, 235)
hop_v(480, 375)

# ---- driver transistors ----
transistor(560, 235, "Q1_DRV", "BD139")
transistor(560, 515, "Q2_DRV", "BD139")
transistor(730, 235, "Q1_PWR", "2SC5200")
transistor(730, 515, "Q2_PWR", "2SC5200")
text(445, 160, "R1 10Ω 1W", size=11)
text(445, 600, "R2 10Ω 1W", size=11)

# ---- collectors to +12V ----
wire([(560, 207), (560, 75)]); dot(560, 75)            # Q1_DRV C
wire([(730, 207), (730, 75)]); dot(730, 75)            # Q1_PWR C
wire([(560, 487), (480, 487), (480, 75)]); dot(480, 75)   # Q2_DRV C  (riser)
wire([(730, 487), (760, 487), (760, 75)]); dot(760, 75)   # Q2_PWR C  (riser)
hop_v(760, 300)   # Q2_PWR riser hops over R7

# ---- TOP darlington: Q1_DRV emitter -> Q1_PWR base ; R5 ; R7 ----
wire([(560, 263), (560, 290), (655, 290), (655, 235)]); dot(655, 235)
wire([(655, 235), (676, 235)])
resistor_v(670, 235, 300); dot(670, 235)
wire([(670, 300), (730, 300)]); dot(730, 300)
wire([(730, 263), (730, 300)])
resistor_h(790, 845, 300, "R7 0.22Ω 5W"); wire([(845, 300), (875, 300)]); dot(875, 300)

# ---- BOTTOM darlington: Q2_DRV emitter -> Q2_PWR base ; R6 ; R8 ----
wire([(560, 543), (560, 570), (655, 570), (655, 515)]); dot(655, 515)
wire([(655, 515), (676, 515)])
resistor_v(670, 515, 590); dot(670, 515)
wire([(670, 590), (730, 590)]); dot(730, 590)
wire([(730, 543), (730, 590)])
wire([(730, 590), (820, 590)]); resistor_v(820, 590, 450, "R8 0.22Ω 5W"); wire([(820, 450), (875, 450)]); dot(875, 450)

# ---- T2 output transformer ----
transformer(875, 955, 300, 450, "T2 (Output Transformer 12V-0-12V)")
# primary center tap -> GND
wire([(875, 375), (895, 375), (895, 675)]); dot(875, 375); dot(895, 675)
dot(895, 375)  # center-tap dot

# ---- speaker ----
speaker(1065, 375, "SPEAKER (4Ω)")
wire([(983, 300), (1033, 300), (1033, 360)]); dot(983, 300)
wire([(983, 450), (1033, 450), (1033, 390)]); dot(983, 450)

# ---- remaining rail junction dots ----
dot(1130, 75); dot(1130, 675)   # C1
dot(535, 675)                    # C2 bottom

# ------------------------------------------------------------------ write
svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" '
       f'width="{W}" height="{H}">\n' + "\n".join(out) + "\n</svg>\n")
with open("/home/user/schematic.svg", "w") as f:
    f.write(svg)
print("wrote /home/user/schematic.svg  bytes:", len(svg))
