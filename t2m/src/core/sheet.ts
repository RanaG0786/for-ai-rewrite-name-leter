// Finishes a drawing the way a manufacturer's sheet looks: a border with grid zones (so a manual can say
// "R3 is in B2"), a title block, plain lettering, bold part names and one line width
// for wires and parts, so that no step shows where a wire meets a lead.
// It adds around the drawing and changes nothing inside it.
import { escape, text, type Drawing } from "./draw.ts";
import type { Circuit } from "./model.ts";

const EDGE = 22, ZONE = 200, BLOCK = 58;
const STYLE = "path,rect,circle{fill:none;stroke:#111;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}" +
  ".frame{stroke-width:1}circle.dot,path.f{fill:#111}text{font:13px Arial,Helvetica,sans-serif;fill:#111}text.b{font-weight:bold}";

export function finish(d: Drawing, c: Circuit): Drawing {
  const inner = Math.max(d.width, 440), tall = d.height + BLOCK;
  const width = inner + 2 * EDGE, height = tall + 2 * EDGE;
  const line = (x1: number, y1: number, x2: number, y2: number) => `<path class="frame" d="M${x1} ${y1}L${x2} ${y2}"/>`;
  const box = (x: number, y: number, w: number, h: number) => `<rect class="frame" x="${x}" y="${y}" width="${w}" height="${h}"/>`;

  let frame = box(0, 0, inner, tall) + box(-EDGE + 4, -EDGE + 4, width - 8, height - 8);
  const across = Math.max(2, Math.round(inner / ZONE)), down = Math.max(2, Math.round(tall / ZONE));
  for (let i = 0; i < across; i++) {
    const x = Math.round(((i + 0.5) * inner) / across), at = Math.round((i * inner) / across);
    frame += text(x, -7, String(i + 1)) + text(x, tall + 15, String(i + 1));
    if (i) frame += line(at, -EDGE + 4, at, 0) + line(at, tall, at, tall + EDGE - 4);
  }
  for (let i = 0; i < down; i++) {
    const y = Math.round(((i + 0.5) * tall) / down) + 4, at = Math.round((i * tall) / down);
    const name = String.fromCharCode(65 + (i % 26));
    frame += text(-9, y, name) + text(inner + 9, y, name);
    if (i) frame += line(-EDGE + 4, at, 0, at) + line(inner, at, inner + EDGE - 4, at);
  }
  const w = Math.min(460, inner), x = inner - w, y = tall - BLOCK + 8;
  const room = Math.floor((w - 110) / 7.2);
  const title = c.meta.title.length > room ? `${c.meta.title.slice(0, room - 1)}…` : c.meta.title;
  frame += box(x, y, w, BLOCK - 8) + line(x, y + 27, inner, y + 27) + line(inner - 94, y, inner - 94, tall) +
    text(x + 10, y + 18, title, "start", ' class="b"') + text(inner - 47, y + 18, `REV ${c.meta.rev}`) +
    text(x + 10, y + 43, "Not bench tested.", "start") + text(inner - 47, y + 43, "SCHEMATIC");

  const names = new Set(c.parts.map((p) => escape(p.ref)));
  const body = d.svg.slice(d.svg.indexOf("</style>") + 8, -"</svg>".length)
    .replace(/<rect width="\d+" height="\d+" style="fill:#fff;stroke:none"\/>/, "")
    .replace(/(<text [^>]*)>([^<]*)<\/text>/g, (all, open: string, word: string) => (names.has(word) ? `${open} class="b">${word}</text>` : all));
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${-EDGE} ${-EDGE} ${width} ${height}" role="img" aria-label="Schematic">` +
    `<style>${STYLE}</style><rect x="${-EDGE}" y="${-EDGE}" width="${width}" height="${height}" style="fill:#fff;stroke:none"/>${frame}${body}</svg>`;
  return { ...d, svg, width, height };
}
