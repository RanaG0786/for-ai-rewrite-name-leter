"""Small layer over reportlab: headings, tables, plots, block diagrams, schematic sheets."""
import io
import json
import sys
from pathlib import Path
from xml.sax.saxutils import escape

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.ticker import FixedLocator, FuncFormatter, NullFormatter  # noqa: E402
from matplotlib.transforms import ScaledTranslation  # noqa: E402
from reportlab.graphics.shapes import Drawing, Line, Polygon, Rect, String  # noqa: E402
from reportlab.lib import colors  # noqa: E402
from reportlab.lib.pagesizes import A4, landscape  # noqa: E402
from reportlab.lib.styles import ParagraphStyle  # noqa: E402
from reportlab.pdfbase import pdfmetrics  # noqa: E402
from reportlab.pdfbase.ttfonts import TTFont  # noqa: E402
from reportlab.platypus import (BaseDocTemplate, Frame, Image, NextPageTemplate, PageBreak,  # noqa: E402
                                PageTemplate, Paragraph, Spacer, Table, TableStyle)
from reportlab.platypus.tableofcontents import TableOfContents  # noqa: E402

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE.parents[1] / "tool_tests" / "datasheet_check"))
import build  # noqa: E402
import fonts  # noqa: E402
import qa  # noqa: E402
import tidy  # noqa: E402
from render import render  # noqa: E402

pdfmetrics.registerFont(TTFont("DV", str(fonts.FONT_DIR / "DejaVuSans.ttf")))
pdfmetrics.registerFont(TTFont("DVB", str(fonts.FONT_DIR / "DejaVuSans-Bold.ttf")))
pdfmetrics.registerFontFamily("DV", normal="DV", bold="DVB", italic="DV", boldItalic="DVB")

NAVY = colors.HexColor("#12233f")
BODY = ParagraphStyle("body", fontName="DV", fontSize=9, leading=13, spaceAfter=5)
SMALL = ParagraphStyle("small", parent=BODY, fontSize=7.5, leading=10, spaceAfter=0)
H1 = ParagraphStyle("h1", fontName="DVB", fontSize=15, leading=19, textColor=NAVY, spaceAfter=8)
H2 = ParagraphStyle("h2", fontName="DVB", fontSize=11, leading=15, textColor=NAVY, spaceBefore=6, spaceAfter=4)
MARGIN = 40
WIDTH = A4[0] - 2 * MARGIN
FILL = {"PASS": "#d8f0d8", "FAIL": "#f7d4d4", "NOT VERIFIED": "#eeeeee"}


class Manual(BaseDocTemplate):
    def __init__(self, path, title, number):
        super().__init__(str(path), pagesize=A4, title=title, author="text2circuit",
                         leftMargin=MARGIN, rightMargin=MARGIN, invariant=1)
        self.story, self.head, self.number, self.count = [], title, number, 0
        wide = landscape(A4)
        self.addPageTemplates([
            PageTemplate("cover", [Frame(MARGIN, 45, WIDTH, A4[1] - 90)], pagesize=A4),
            PageTemplate("page", [Frame(MARGIN, 45, WIDTH, A4[1] - 95)], pagesize=A4, onPage=self.furniture),
            PageTemplate("sheet", [Frame(20, 30, wide[0] - 40, wide[1] - 70)], pagesize=wide,
                         onPage=self.furniture)])

    def furniture(self, canvas, _):
        w, h = canvas._pagesize
        canvas.setFont("DV", 7.5)
        canvas.setFillColor(colors.HexColor("#555555"))
        canvas.drawString(MARGIN, h - 25, self.head)
        canvas.drawRightString(w - MARGIN, h - 25, self.number)
        canvas.drawRightString(w - MARGIN, 22, f"page {canvas.getPageNumber()}")
        canvas.drawString(MARGIN, 22, "Values marked SIM come from ngspice simulation, not from a built unit.")
        canvas.setStrokeColor(NAVY)
        canvas.line(MARGIN, h - 31, w - MARGIN, h - 31)

    def afterFlowable(self, flowable):
        if isinstance(flowable, Paragraph) and flowable.style.name == "h1":
            self.notify("TOCEntry", (0, flowable.getPlainText(), self.page))

    def p(self, text, style=BODY):
        self.story.append(Paragraph(text, style))

    def h1(self, title, new_page=True):
        self.count += 1
        if new_page:
            self.story.append(PageBreak())
        self.story.append(Paragraph(f"{self.count}. {escape(title)}", H1))

    def h2(self, title):
        self.story.append(Paragraph(escape(title), H2))

    def table(self, rows, widths=None, status=None):
        cells = [[Paragraph(f"<b>{c}</b>" if i == 0 else str(c), SMALL) for c in row] for i, row in enumerate(rows)]
        widths = widths or [1] * len(rows[0])
        style = [("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#999999")),
                 ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#dde5f2")),
                 ("VALIGN", (0, 0), (-1, -1), "TOP")]
        if status is not None:
            style += [("BACKGROUND", (status, i), (status, i), colors.HexColor(FILL[row[status]]))
                      for i, row in enumerate(rows) if i and row[status] in FILL]
        self.story += [Table(cells, colWidths=[WIDTH * w / sum(widths) for w in widths],
                             style=TableStyle(style), repeatRows=1), Spacer(1, 8)]

    def plot(self, lines, title, ylabel, xlabel="Frequency (Hz)", log=True, height=2.7, ylim=None,
             marks=(), limits=(), band=None, ylog=False):
        """Line chart. Log charts use an audio axis, 20 Hz to 20 kHz. The legend sits below the plot so it
        cannot hide a curve. marks: (x, y, label) points. limits: (y, label) lines. band: (x, low, high, label)."""
        fig, ax = plt.subplots(figsize=(7.2, height + 0.3))
        if band:
            ax.fill_between(*band[:3], alpha=0.25, color="C0", label=band[3])
        for x, y, label, *fmt in lines:
            ax.plot(x, y, fmt[0] if fmt else "-", label=label, linewidth=1.4)
        for y, label in limits:
            ax.axhline(y, color="#b00020", linestyle=":", linewidth=1, label=label)
        if marks:
            ax.plot([m[0] for m in marks], [m[1] for m in marks], "kx", markersize=7, label=marks[0][2])
        if ylog:
            ax.set_yscale("log")
        if log == "wide":                       # logarithmic over the data's own range
            ax.set_xscale("log")
        elif log:
            ax.set_xscale("log")
            ax.set_xlim(20, 20000)
            ticks = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]
            ax.xaxis.set_major_locator(FixedLocator(ticks))
            ax.xaxis.set_major_formatter(FuncFormatter(lambda f, _: f"{f / 1000:g}k" if f >= 1000 else f"{f:g}"))
            ax.xaxis.set_minor_formatter(NullFormatter())
        if ylim:
            ax.set_ylim(*ylim)
        ax.set_title(title, fontsize=10)
        ax.set_xlabel(xlabel, fontsize=8)
        ax.set_ylabel(ylabel, fontsize=8)
        ax.tick_params(labelsize=7)
        ax.grid(True, which="both", alpha=0.3)
        below = ax.transAxes + ScaledTranslation(0, -28 / 72, fig.dpi_scale_trans)  # 28 pt under the axis, any height
        ax.legend(fontsize=7, ncol=4, loc="upper center", bbox_to_anchor=(0.5, 0), bbox_transform=below, frameon=False)
        fig.tight_layout()
        buf = io.BytesIO()
        fig.savefig(buf, format="png", dpi=200)
        plt.close(fig)
        buf.seek(0)
        self.story += [Image(buf, width=WIDTH, height=WIDTH * (height + 0.3) / 7.2), Spacer(1, 6)]

    def blocks(self, rows):
        """rows = [(channel, [(title, subtitle), ...])]"""
        h = 62 * len(rows)
        d = Drawing(WIDTH, h)
        for r, (channel, items) in enumerate(rows):
            y = h - 62 * r - 48
            d.add(String(0, y + 15, channel, fontName="DVB", fontSize=8))
            step = (WIDTH - 40) / len(items)
            for i, (title, sub) in enumerate(items):
                x = 40 + i * step
                d.add(Rect(x, y, step - 18, 36, fillColor=colors.HexColor("#eef2fa"), strokeColor=NAVY))
                d.add(String(x + (step - 18) / 2, y + 21, title, textAnchor="middle", fontName="DVB", fontSize=7.5))
                d.add(String(x + (step - 18) / 2, y + 8, sub, textAnchor="middle", fontName="DV", fontSize=6.5))
                if i < len(items) - 1:
                    end = x + step
                    d.add(Line(x + step - 18, y + 18, end - 5, y + 18, strokeColor=NAVY))
                    d.add(Polygon([end, y + 18, end - 6, y + 21, end - 6, y + 15], fillColor=NAVY))
        self.story += [d, Spacer(1, 8)]

    def sheet(self, spec, heading):
        """Full schematic on a landscape page; the drawing QA must pass."""
        svg = render(spec)
        bad = {**qa.check(svg, spec), **tidy.check(svg)}
        if spec.get("large"):                   # same allowance as build.py
            bad.pop("crossing", None)
            bad.pop("uneven-grounds", None)
        if any(bad.values()):
            raise ValueError(f"{heading}: drawing QA failed: {json.dumps(bad)[:800]}")
        width = float(svg.split('width="')[1].split('"')[0])
        big = svg.replace('width="', f'width="{int(width * 2.5)}" data-w="', 1)
        height = float(svg.split('height="')[1].split('"')[0])
        big = big.replace('height="', f'height="{int(height * 2.5)}" data-h="', 1)
        max_w, max_h = landscape(A4)[0] - 55, landscape(A4)[1] - 120
        k = min(max_w / width, max_h / height)
        self.story += [NextPageTemplate("sheet"), PageBreak()]
        self.count += 1
        self.story += [Paragraph(f"{self.count}. {escape(heading)}", H1),
                       Image(io.BytesIO(build.to_png(big)), width=width * k, height=height * k),
                       NextPageTemplate("page")]

    def cover(self, product, model, kind, facts):
        self.story += [Spacer(1, 90), Paragraph(product, ParagraphStyle("c", parent=H1, fontSize=30, leading=36)),
                       Paragraph(kind, ParagraphStyle("c2", parent=H1, fontSize=15, leading=20)),
                       Paragraph(f"Model {model} · generated from the circuit netlist", BODY), Spacer(1, 30)]
        self.table([["Item", "Status"], *facts], [1, 2])
        self.story += [NextPageTemplate("page"), PageBreak(), Paragraph("Contents", ParagraphStyle("contents", parent=H1))]
        toc = TableOfContents()
        toc.levelStyles = [ParagraphStyle("toc", fontName="DV", fontSize=10, leading=17)]
        self.story.append(toc)

    def save(self):
        self.multiBuild(self.story)
