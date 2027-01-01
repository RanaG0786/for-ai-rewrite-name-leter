// Schematic: signal runs left to right on one line, parts to ground hang below it, ground is a symbol.
// Parts that jump over nets get their own line above. Every part and every tap has its own column.
import { PART_TYPES, isGround, natural, pinsOf } from "./model.ts";
import type { Circuit, Part } from "./model.ts";
import { ground, symbol } from "./symbols.ts";
import { netKey } from "./spice.ts";
import { toText } from "./units.ts";

type Point = { x: number; y: number };
export interface Box { ref: string; x: number; y: number; w: number; h: number; pins: Record<string, Point> }
export interface Rail { net: string; board: string; sheet: string; y: number; x1: number; x2: number }
export interface Drawing { svg: string; parts: Box[]; nets: Rail[]; width: number; height: number }

const CHAR = 8; // width of one character of the 13px monospace font, rounded up
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const text = (x: number, y: number, s: string, anchor = "middle", extra = "") =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}"${extra}>${escape(s)}</text>`;
const wire = (a: Point, b: Point) => `<path class="w" d="M${a.x} ${a.y}L${b.x} ${b.y}"/>`;
const pinMark = (key: string, at: Point) => `<g data-pin="${escape(key)}" data-at="${at.x} ${at.y}"></g>`;
const cross = (p: Point) => `<path d="M${p.x - 5} ${p.y - 5}L${p.x + 5} ${p.y + 5}M${p.x - 5} ${p.y + 5}L${p.x + 5} ${p.y - 5}"/>`;

const valueText = (p: Part): string => {
  const base = PART_TYPES[p.type].base;
  if (base === null) return p.mate ? `to ${p.mate}` : "connector";
  const dc = p.value === null ? "UNKNOWN" : toText(p.value, base);
  return p.acV ? `${dc} + ${toText(p.acV, "V")} AC` : dc;
};
const labelWidth = (p: Part) => Math.max(p.ref.length, valueText(p).length) * CHAR;

// A dot wherever three or more wire ends (a passing wire counts twice) meet.
function dots(segments: [Point, Point][]): string {
  const points = new Map(segments.flat().map((p) => [`${p.x} ${p.y}`, p]));
  return [...points.values()].filter((p) => {
    let n = 0;
    for (const [a, b] of segments) {
      if ((a.x === p.x && a.y === p.y) || (b.x === p.x && b.y === p.y)) n += 1;
      else if (a.y === p.y && b.y === p.y && (a.x - p.x) * (b.x - p.x) < 0) n += 2;
      else if (a.x === p.x && b.x === p.x && (a.y - p.y) * (b.y - p.y) < 0) n += 2;
    }
    return n >= 3;
  }).map((p) => `<circle class="dot" cx="${p.x}" cy="${p.y}" r="4"/>`).join("");
}

export function draw(c: Circuit): Drawing {
  const out: string[] = [];
  const boxes: Box[] = [];
  const rails: Rail[] = [];
  const netOf = new Map(c.nets.flatMap((n) => n.pins.map((pin) => [pin, n.name])));
  let top = 0, width = 360;

  const sheets = c.boards.flatMap((b) => b.sheets.map((sheet) => ({ board: b.id, sheet })));
  for (const { board, sheet } of sheets) {
    const parts = c.parts.filter((p) => p.board === board && p.sheet === sheet);
    if (parts.length === 0) continue;
    const signal = (key: string) => {
      const n = netOf.get(key);
      return n !== undefined && !isGround(n) ? n : null;
    };
    const ends = (p: Part) => pinsOf(p).map((pin) => signal(`${p.ref}.${pin}`));
    const isSource = (p: Part) => p.type === "vsource" || p.type === "isource";
    const twoPin = parts.filter((p) => p.type !== "connector");

    // Net order: from the sources outwards, through the parts between two nets.
    const order: string[] = [];
    const visit = (start: string) => {
      const queue = [start];
      while (queue.length) {
        const net = queue.shift()!;
        if (order.includes(net)) continue;
        order.push(net);
        for (const p of twoPin) {
          const e = ends(p);
          if (e.includes(net)) queue.push(...e.filter((n): n is string => n !== null && !order.includes(n)).sort(natural));
        }
      }
    };
    for (const p of [...twoPin].sort((a, b) => Number(isSource(b)) - Number(isSource(a))))
      for (const n of ends(p)) if (n !== null) visit(n);

    const index = (n: string) => order.indexOf(n);
    const inline = new Map<number, Part>(); // series part between net i and net i+1
    const upper: Part[] = [], hanging: Part[][] = order.map(() => []), loose: Part[] = [];
    for (const p of twoPin) {
      const e = ends(p);
      const [a, b] = e as [string | null, string | null];
      if (a !== null && b !== null) {
        const low = Math.min(index(a), index(b));
        if (Math.abs(index(a) - index(b)) === 1 && !inline.has(low)) inline.set(low, p);
        else upper.push(p);
      } else if (a !== null || b !== null) hanging[index((a ?? b)!)]!.push(p);
      else loose.push(p);
    }

    const y = top + 80 + 80 * upper.length; // the signal line
    const g: string[] = [text(10, top + 20, `Board ${board}, sheet ${sheet}`, "start")];
    const wires = new Map<string, [Point, Point][]>();
    const join = (net: string, a: Point, b: Point) => {
      if (a.x === b.x && a.y === b.y) return;
      if (!wires.has(net)) wires.set(net, []);
      wires.get(net)!.push([a, b]);
    };
    const end = (key: string, at: Point) => { // a pin that is not on a signal line: ground or nothing
      if (netOf.has(key)) {
        const low = { x: at.x, y: at.y + 10 };
        g.push(wire(at, low), ground(low.x, low.y));
        rails.push({ net: netOf.get(key)!, board, sheet, y: low.y, x1: at.x, x2: at.x });
      } else g.push(cross(at));
    };
    const place = (p: Part, body: string, pins: Record<string, Point>, x: number, yTop: number, w: number, h: number) => {
      g.push(`<g data-ref="${escape(p.ref)}">${body}${Object.entries(pins).map(([k, at]) => pinMark(`${p.ref}.${k}`, at)).join("")}</g>`);
      boxes.push({ ref: p.ref, x, y: yTop, w, h, pins });
    };

    // A part lying on a line: pin 1/p on the left unless it belongs to the later net.
    const lying = (p: Part, cx: number, cy: number) => {
      const [k1, k2] = pinsOf(p) as [string, string];
      const [a, b] = ends(p) as [string | null, string | null];
      const flip = a !== null && b !== null && index(a) > index(b);
      const pins = { [k1]: { x: cx + (flip ? 45 : -45), y: cy }, [k2]: { x: cx + (flip ? -45 : 45), y: cy } };
      place(p, symbol(p.type, cx, cy, flip ? 180 : 0) + text(cx, cy - 34, p.ref) + text(cx, cy - 20, valueText(p)), pins, cx - 45, cy - 18, 90, 36);
      return pins;
    };

    let x = 20;
    const taps = new Map<Part, number[]>(); // upper part -> column of each end
    order.forEach((net, i) => {
      const start = x;
      const points: number[] = [];
      const before = inline.get(i - 1);
      if (before) points.push(start);
      x += net.length * CHAR + 24; // room for the net name
      g.push(text(start + 8, y - 6, net, "start", ` data-net="${escape(net)}" data-at="${start} ${y}"`));
      points.push(start);
      for (const p of [...hanging[i]!].sort((a, b) => Number(isSource(b)) - Number(isSource(a)))) {
        const keys = pinsOf(p);
        const onTop = signal(`${p.ref}.${keys[0]}`) === net ? 0 : 1;
        const cx = x + 20;
        const pins = { [keys[onTop]!]: { x: cx, y: y + 10 }, [keys[1 - onTop]!]: { x: cx, y: y + 100 } };
        place(p, symbol(p.type, cx, y + 55, onTop === 0 ? 90 : 270) + text(cx + 22, y + 52, p.ref, "start") + text(cx + 22, y + 67, valueText(p), "start"),
          pins, cx - 16, y + 31, 32, 48);
        join(net, { x: cx, y }, { x: cx, y: y + 10 });
        end(`${p.ref}.${keys[1 - onTop]}`, { x: cx, y: y + 100 });
        points.push(cx);
        x += 50 + labelWidth(p);
      }
      upper.forEach((p, k) => {
        const e = ends(p);
        e.forEach((n, pinIndex) => {
          if (n !== net) return;
          const columns = taps.get(p) ?? [];
          const first = columns.length === 0;
          const tap = x + 10;
          columns[pinIndex] = tap;
          taps.set(p, columns);
          points.push(tap);
          join(net, { x: tap, y: y - 80 * (k + 1) }, { x: tap, y });
          x += first ? Math.max(130, labelWidth(p) + 40) : 30; // the body sits right of the first tap
        });
      });
      const series = inline.get(i);
      if (series) {
        const width = Math.max(120, labelWidth(series) + 30);
        const pins = lying(series, x + width / 2, y);
        for (const [key, at] of Object.entries(pins))
          if (signal(`${series.ref}.${key}`) === net) points.push(at.x);
        const next = order[i + 1]!;
        const far = Object.entries(pins).find(([key]) => signal(`${series.ref}.${key}`) === next)![1];
        x += width;
        join(next, far, { x, y });
      }
      const x2 = Math.max(...points);
      join(net, { x: start, y }, { x: x2, y });
      rails.push({ net, board, sheet, y, x1: start, x2 });
      if (!series) x += 20;
    });

    upper.forEach((p, k) => {
      const columns = taps.get(p)!;
      const cy = y - 80 * (k + 1);
      const left = Math.min(columns[0]!, columns[1]!), right = Math.max(columns[0]!, columns[1]!);
      const cx = left + Math.max(65, Math.floor(labelWidth(p) / 2) + 20);
      const [k1, k2] = pinsOf(p) as [string, string];
      const flip = columns[0]! > columns[1]!;
      const pins = { [k1]: { x: cx + (flip ? 45 : -45), y: cy }, [k2]: { x: cx + (flip ? -45 : 45), y: cy } };
      place(p, symbol(p.type, cx, cy, flip ? 180 : 0) + text(cx, cy - 34, p.ref) + text(cx, cy - 20, valueText(p)), pins, cx - 45, cy - 18, 90, 36);
      const [n0, n1] = ends(p) as [string, string];
      const [leftNet, rightNet] = flip ? [n1, n0] : [n0, n1];
      join(leftNet, { x: left, y: cy }, { x: cx - 45, y: cy });
      join(rightNet, { x: cx + 45, y: cy }, { x: right, y: cy });
    });

    for (const p of loose) { // no end on a signal line
      const slot = Math.max(130, labelWidth(p) + 30);
      const pins = lying(p, x + slot / 2, y);
      for (const [key, at] of Object.entries(pins)) end(`${p.ref}.${key}`, at);
      x += slot;
    }

    // Connectors: each pin gets a stub with the net name (same name = joined) or a ground symbol.
    let cy = y + (hanging.some((h) => h.length) ? 160 : 60);
    let cx = 20, low = y + 130;
    for (const p of parts.filter((q) => q.type === "connector")) {
      const names = pinsOf(p);
      const nameWidth = Math.max(0, ...names.map((k) => signal(`${p.ref}.${k}`)?.length ?? 0)) * CHAR;
      const w = Math.max(labelWidth(p), 60), h = names.length * 40;
      const pins: Record<string, Point> = {};
      let body = text(cx + w / 2, cy - 22, p.ref) + text(cx + w / 2, cy - 8, valueText(p)) + `<rect x="${cx}" y="${cy}" width="${w}" height="${h}"/>`;
      names.forEach((name, i) => {
        const key = `${p.ref}.${name}`, at = { x: cx + w, y: cy + 14 + i * 40 }, out = { x: cx + w + 24, y: cy + 14 + i * 40 };
        pins[name] = at;
        body += text(cx + w - 8, at.y + 4, name, "end");
        const net = signal(key);
        if (net !== null) body += wire(at, out) + text(out.x + 6, out.y + 4, net, "start", ` data-net="${escape(net)}" data-at="${out.x} ${out.y}"`);
        else if (netOf.has(key)) body += wire(at, out) + ground(out.x, out.y);
        else body += cross(at);
      });
      place(p, body, pins, cx, cy, w, h);
      cx += w + nameWidth + 90;
      low = Math.max(low, cy + h + 10);
    }

    for (const segments of wires.values()) g.push(segments.map(([a, b]) => wire(a, b)).join("") + dots(segments));
    out.push(`<g data-board="${escape(board)}">${g.join("")}</g>`);
    width = Math.max(width, x + 20, cx);
    top = low + 20;
  }

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${top}" viewBox="0 0 ${width} ${top}" role="img" aria-label="Schematic">` +
    `<style>path,rect,circle{fill:none;stroke:#111;stroke-width:1.6}circle.dot{fill:#111}text{font:13px monospace;fill:#111}</style>` +
    `<rect width="${width}" height="${top}" style="fill:#fff;stroke:none"/>${out.join("")}</svg>`;
  const known = new Set(c.nets.map((n) => netKey(n.board, n.name)));
  return { svg, parts: boxes, nets: rails.filter((r) => known.has(netKey(r.board, r.net))), width, height: top };
}
