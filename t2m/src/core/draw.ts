// Simple M1 drawing: parts in a row, one horizontal line per net below them.
// Every pin has its own column, so a line can only join what the circuit joins.
// A dot means joined; a crossing without a dot is not joined.
import { PART_TYPES, isGround, natural, pinsOf } from "./model.ts";
import type { Circuit, Part } from "./model.ts";
import { netKey } from "./spice.ts";
import { toText } from "./units.ts";

export interface Box { ref: string; x: number; y: number; w: number; h: number; pins: Record<string, { x: number; y: number }> }
export interface Rail { net: string; board: string; sheet: string; y: number; x1: number; x2: number; drops: number[] }
export interface Drawing { svg: string; parts: Box[]; nets: Rail[]; width: number; height: number }

const CHAR = 8; // width of one character of the 13px monospace font, rounded up
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const line = (x1: number, y1: number, x2: number, y2: number) => `M${x1} ${y1}L${x2} ${y2}`;
const path = (d: string) => `<path d="${d}"/>`;
const text = (x: number, y: number, s: string, anchor = "middle") =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}">${escape(s)}</text>`;

const valueText = (p: Part): string => {
  const base = PART_TYPES[p.type].base;
  if (base === null) return p.mate ? `to ${p.mate}` : "connector";
  const dc = p.value === null ? "UNKNOWN" : toText(p.value, base);
  return p.acV ? `${dc} + ${toText(p.acV, "V")} AC` : dc;
};

// Body centred at (cx, y), with leads from x = cx-45 and cx+45.
function symbol(p: Part, cx: number, y: number): string {
  const l = cx - 45, r = cx + 45;
  if (p.type === "resistor") return path(line(l, y, cx - 24, y) + line(cx + 24, y, r, y)) + `<rect x="${cx - 24}" y="${y - 9}" width="48" height="18"/>`;
  if (p.type === "capacitor") return path(line(l, y, cx - 5, y) + line(cx + 5, y, r, y) + line(cx - 5, y - 14, cx - 5, y + 14) + line(cx + 5, y - 14, cx + 5, y + 14));
  if (p.type === "inductor") return path(`M${l} ${y}L${cx - 24} ${y}` + "a8 8 0 0 1 16 0".repeat(3) + `L${r} ${y}`);
  const circle = `<circle cx="${cx}" cy="${y}" r="16"/>` + path(line(l, y, cx - 16, y) + line(cx + 16, y, r, y));
  if (p.type === "vsource") return circle + path(line(cx - 12, y, cx - 4, y) + line(cx - 8, y - 4, cx - 8, y + 4) + line(cx + 5, y, cx + 11, y)); // + is on pin p (left)
  return circle + path(line(cx - 9, y, cx + 9, y) + line(cx + 9, y, cx + 3, y - 5) + line(cx + 9, y, cx + 3, y + 5)); // current source arrow p to n
}

export function draw(c: Circuit): Drawing {
  const out: string[] = [];
  const boxes: Box[] = [];
  const rails: Rail[] = [];
  const netOfPin = new Map(c.nets.flatMap((n) => n.pins.map((pin) => [pin, n.name])));
  const labelWidth = Math.max(40, ...c.nets.map((n) => n.name.length * CHAR)) + 20;
  let top = 0, width = 360;

  const sheets = c.boards.flatMap((b) => [...b.sheets].sort(natural).map((sheet) => ({ board: b.id, sheet })));
  for (const { board, sheet } of sheets) {
    const isSource = (p: Part) => p.type === "vsource" || p.type === "isource";
    const parts = c.parts.filter((p) => p.board === board && p.sheet === sheet)
      .sort((a, b) => Number(isSource(b)) - Number(isSource(a))); // sources on the left
    if (parts.length === 0) continue;
    out.push(text(10, top + 20, `Board ${board}, sheet ${sheet}`, "start"));
    const bodyY = top + 72, pinY = bodyY + 30;
    const pins: { x: number; key: string }[] = [];
    let x = labelWidth;
    for (const part of parts) {
      const names = pinsOf(part);
      const labels = Math.max(part.ref.length, valueText(part).length) * CHAR + 16;
      const slot = Math.max(130, labels, names.length * 30 + 20);
      const cx = x + slot / 2;
      const box: Box = { ref: part.ref, x, y: bodyY - 44, w: slot, h: 74, pins: {} };
      let g = text(cx, bodyY - 34, part.ref) + text(cx, bodyY - 20, valueText(part));
      if (part.type === "connector") {
        const first = cx - ((names.length - 1) * 30) / 2;
        g += `<rect x="${first - 14}" y="${bodyY - 12}" width="${(names.length - 1) * 30 + 28}" height="24"/>`;
        names.forEach((name, i) => {
          const px = first + i * 30;
          box.pins[name] = { x: px, y: pinY };
          g += text(px, bodyY + 4, name) + path(line(px, bodyY + 12, px, pinY));
        });
      } else {
        g += symbol(part, cx, bodyY);
        names.forEach((name, i) => {
          const px = i === 0 ? cx - 45 : cx + 45;
          box.pins[name] = { x: px, y: pinY };
          g += path(line(px, bodyY, px, pinY));
        });
      }
      out.push(`<g data-ref="${escape(part.ref)}">${g}</g>`);
      boxes.push(box);
      for (const [name, at] of Object.entries(box.pins)) pins.push({ x: at.x, key: `${part.ref}.${name}` });
      x += slot;
    }
    width = Math.max(width, x + 10);

    const names = [...new Set(pins.map((p) => netOfPin.get(p.key)).filter((n): n is string => n !== undefined))]
      .sort((a, b) => Number(isGround(a)) - Number(isGround(b)) || natural(a, b)); // ground at the bottom
    let y = pinY + 30;
    for (const net of names) {
      const drops = pins.filter((p) => netOfPin.get(p.key) === net).map((p) => p.x);
      const x1 = labelWidth - 8, x2 = Math.max(...drops);
      let g = text(10, y + 4, net, "start") + path(line(x1, y, x2, y));
      for (const dx of drops) {
        g += path(line(dx, pinY, dx, y));
        if (dx !== x2) g += `<circle class="dot" cx="${dx}" cy="${y}" r="4"/>`;
      }
      out.push(`<g data-net="${escape(netKey(board, net))}">${g}</g>`);
      rails.push({ net, board, sheet, y, x1, x2, drops });
      y += 28;
    }
    for (const pin of pins.filter((p) => !netOfPin.has(p.key)))
      out.push(path(line(pin.x - 5, pinY - 5, pin.x + 5, pinY + 5) + line(pin.x - 5, pinY + 5, pin.x + 5, pinY - 5)));
    top = y + 10;
  }

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${top}" viewBox="0 0 ${width} ${top}" role="img" aria-label="Schematic">` +
    `<style>path,rect,circle{fill:none;stroke:#111;stroke-width:1.6}circle.dot{fill:#111}text{font:13px monospace;fill:#111}</style>` +
    `<rect width="${width}" height="${top}" style="fill:#fff;stroke:none"/>${out.join("")}</svg>`;
  return { svg, parts: boxes, nets: rails, width, height: top };
}
