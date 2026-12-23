"""Reusable schematic layout & verification helpers for schemdraw."""
from pathlib import Path
import re
import schemdraw.elements as elm

EPS = 1e-6


def add_horizontal_resistor(d, x0, x1, y, text, body=1.4, loc='top', fontsize=9):
    """Draw a short, fixed-length horizontal resistor with wire leads at each end."""
    if x1 - x0 <= body:
        raise ValueError(f"Span {x1 - x0:.2f} is shorter than resistor body {body}")
    xc = (x0 + x1) / 2.0
    a = (xc - body / 2.0, y)
    b = (xc + body / 2.0, y)
    d.add(elm.Line().at((x0, y)).to(a))
    d.add(elm.Resistor().at(a).to(b).label(text, loc=loc, fontsize=fontsize))
    d.add(elm.Line().at(b).to((x1, y)))


def assert_aligned(p1, p2, axis='y', label=''):
    """Assert two component anchors share the exact same x or y coordinate."""
    idx = 1 if axis == 'y' else 0
    if abs(p1[idx] - p2[idx]) >= EPS:
        raise AssertionError(
            f"Misaligned ({label}): {axis}1={p1[idx]:.4f} vs {axis}2={p2[idx]:.4f}"
        )


def assert_bjt_upright(q, name):
    """Verify BJT orientation: collector above base above emitter."""
    c_y, b_y, e_y = q.collector[1], q.base[1], q.emitter[1]
    if not (c_y > b_y > e_y):
        raise AssertionError(
            f"{name} is not upright: C.y={c_y:.3f}, B.y={b_y:.3f}, E.y={e_y:.3f}"
        )


def inject_white_bg_svg(svg_path):
    """Ensure the exported SVG has an explicit white background rect."""
    p = Path(svg_path)
    text = p.read_text(encoding='utf-8')
    if 'data-qa-bg="white"' in text:
        return
    m = re.search(r'viewBox="([^"]+)"', text)
    if not m:
        return
    vx, vy, vw, vh = m.group(1).split()
    bg_rect = (
        f'<rect data-qa-bg="white" x="{vx}" y="{vy}" width="{vw}" height="{vh}" '
        f'fill="white" />'
    )
    text = re.sub(r'(<svg[^>]*>)', r'\1' + bg_rect, text, count=1)
    p.write_text(text, encoding='utf-8')


def render_png(svg_path, png_path, width=1500, height=520):
    """Render SVG to PNG with a crisp white background."""
    import cairosvg
    inject_white_bg_svg(svg_path)
    cairosvg.svg2png(
        url=str(svg_path),
        write_to=str(png_path),
        output_width=width,
        output_height=height,
        background_color='white',
    )
