"""Orthogonal wire routing and fixed-length component lead helpers."""
import schemdraw.elements as elm


def add_horizontal_resistor(d, x0, x1, y, text, body=1.4, loc="top", fontsize=9):
    """Draw a fixed-length horizontal resistor with wire leads at both ends."""
    if x1 - x0 <= body:
        raise ValueError(f"Span {x1 - x0:.2f} is shorter than resistor body {body}")
    xc = (x0 + x1) / 2.0
    a = (xc - body / 2.0, y)
    b = (xc + body / 2.0, y)
    d.add(elm.Line().at((x0, y)).to(a))
    d.add(elm.Resistor().at(a).to(b).label(text, loc=loc, fontsize=fontsize))
    d.add(elm.Line().at(b).to((x1, y)))


def route_orthogonal_mid(d, p1, p2, mid_x):
    """Route p1 -> p2 via three orthogonal segments bending at mid_x."""
    d.add(elm.Line().at(p1).to((mid_x, p1[1])))
    d.add(elm.Line().at((mid_x, p1[1])).to((mid_x, p2[1])))
    d.add(elm.Line().at((mid_x, p2[1])).to(p2))
