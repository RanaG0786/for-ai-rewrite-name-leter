"""SVG and PNG export with guaranteed white page background."""
from pathlib import Path
import re


def inject_white_bg_svg(svg_path) -> None:
    """Ensure SVG has an explicit white background rectangle covering its viewBox."""
    p = Path(svg_path)
    text = p.read_text(encoding="utf-8")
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
    text = re.sub(r"(<svg[^>]*>)", r"\1" + bg_rect, text, count=1)
    p.write_text(text, encoding="utf-8")


def render_circuit_outputs(drawing, svg_path, png_path, width=1500, height=560) -> None:
    """Save schemdraw Drawing to SVG (white bg) and rasterize to PNG (white bg)."""
    import cairosvg

    svg_p = Path(svg_path)
    png_p = Path(png_path)
    svg_p.parent.mkdir(parents=True, exist_ok=True)
    png_p.parent.mkdir(parents=True, exist_ok=True)

    drawing.save(str(svg_p))
    inject_white_bg_svg(svg_p)
    cairosvg.svg2png(
        url=str(svg_p),
        write_to=str(png_p),
        output_width=width,
        output_height=height,
        background_color="white",
    )
