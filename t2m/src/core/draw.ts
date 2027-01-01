// Schematic drawing, by the usual rules: signal runs left to right, positive supply is up, ground is down.
// Parts to ground hang below the signal line, parts to a supply stand above it, a transistor has its
// collector (or drain) on top. A wide circuit continues on the next row; the same net name means joined.
// Every part has its own column, so nothing lies on top of anything else.
import { PART_TYPES, isGround, isSemiconductor, isTransistor, natural, pinsOf } from "./model.ts";
import type { Circuit, Part } from "./model.ts";
import { ground, icSide, symbol, transistorPins } from "./symbols.ts";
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
  if (p.device !== undefined) return p.zenerV ? `${p.device} ${toText(p.zenerV, "V")}` : p.device;
  const base = PART_TYPES[p.type].base;
  if (p.type === "ic") return p.device!;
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

// A supply is a net that a DC source holds above or below ground. It is drawn as a named bar, not a long wire.
// Only where that helps: the net is named like a supply, or it feeds two or more parts next to a transistor.
function supplies(c: Circuit): Map<string, 1 | -1> {
  const netOf = new Map(c.nets.flatMap((n) => n.pins.map((pin) => [pin, n])));
  const found = new Map<string, 1 | -1>(); // "board/net" -> above or below ground
  for (const p of c.parts) {
    if (p.type !== "vsource" || p.acV || !p.value) continue;
    const plus = netOf.get(`${p.ref}.p`), minus = netOf.get(`${p.ref}.n`);
    if (!plus || !minus || isGround(plus.name) || !isGround(minus.name)) continue;
    const named = /^([+-]\d|V(CC|DD|EE|SS|BAT))/i.test(plus.name);
    const feeds = plus.pins.length > 2 && c.parts.some((q) => q.board === p.board && isTransistor(q.type));
    if (named || feeds)
      found.set(netKey(plus.board, plus.name), p.value > 0 ? 1 : -1);
  }
  return found;
}

interface Row { ops: ((y: number) => void)[]; up: number; down: number; used: boolean }
interface Span { row: number; left: number; right: number; level: number }

// maxWidth: where a row is broken. A single very wide part can still be wider.
export function draw(c: Circuit, maxWidth = 900): Drawing {
  const out: string[] = [];
  const boxes: Box[] = [];
  const rails: Rail[] = [];
  const netOf = new Map(c.nets.flatMap((n) => n.pins.map((pin) => [pin, n.name])));
  const supply = supplies(c);
  let top = 0, width = 360;

  const sheets = c.boards.flatMap((b) => b.sheets.map((sheet) => ({ board: b.id, sheet })));
  for (const { board, sheet } of sheets) {
    const parts = c.parts.filter((p) => p.board === board && p.sheet === sheet);
    if (parts.length === 0) continue;
    const signal = (key: string) => {
      const n = netOf.get(key);
      return n !== undefined && !isGround(n) ? n : null;
    };
    const rail = (net: string | null) => (net === null ? undefined : supply.get(netKey(board, net)));
    const keyOf = (p: Part, pin: string) => `${p.ref}.${pin}`;
    const ends = (p: Part) => pinsOf(p).map((pin) => signal(keyOf(p, pin)));
    const isSource = (p: Part) => p.type === "vsource" || p.type === "isource";
    const twoPin = parts.filter((p) => p.type !== "connector" && p.type !== "ic" && !isTransistor(p.type));

    // For a two-pin part: the end that stays on the signal line, if the other end is ground, open or a supply.
    const leg = (p: Part): { net: string; near: number; dir: 1 | -1 } | null => {
      const [a, b] = ends(p) as [string | null, string | null];
      if ((a === null) !== (b === null)) {
        const near = a === null ? 1 : 0;
        return { net: (a ?? b)!, near, dir: 1 }; // to ground: hangs below
      }
      if (a !== null && b !== null && !rail(a) !== !rail(b)) {
        const near = rail(a) ? 1 : 0;
        return { net: (near ? b : a)!, near, dir: rail(near ? a : b) === 1 ? -1 : 1 }; // to a supply
      }
      return null;
    };

    // Transistors: which pin drives it, which pin the signal leaves by, and the third one.
    const roles = parts.filter((p) => isTransistor(p.type)).map((p) => {
      const [ctrl, first, second] = pinsOf(p) as [string, string, string]; // B C E or G D S
      const usable = (pin: string) => { const n = signal(keyOf(p, pin)); return n !== null && !rail(n); };
      const outPin = usable(first) ? first : usable(second) ? second : null;
      const tail = outPin === second ? first : second;
      return { p, ctrl, outPin, tail, from: signal(keyOf(p, ctrl)), to: outPin ? signal(keyOf(p, outPin)) : null };
    });
    type Role = (typeof roles)[number];
    const inlinable = (r: Role) => r.from !== null && r.to !== null && r.from !== r.to && !rail(r.from);

    // A tail net that only goes on to ground or supply (an emitter resistor) is drawn under or over the transistor.
    const stacks = new Map<Role, Part[]>();
    const stacked = new Set<Part>();
    for (const r of roles) {
      const net = signal(keyOf(r.p, r.tail));
      if (!inlinable(r) || net === null || rail(net)) continue;
      const pins = c.nets.find((n) => n.board === board && n.name === net)!.pins.filter((pin) => pin !== keyOf(r.p, r.tail));
      const legs = pins.map((pin) => twoPin.find((p) => pin.startsWith(`${p.ref}.`)));
      const dir = transistorPins(r.p.type)[r.tail]![1] > 0 ? 1 : -1;
      if (legs.length && legs.every((p) => p && !stacked.has(p) && leg(p)?.net === net && leg(p)!.dir === dir)) {
        stacks.set(r, legs as Part[]);
        for (const p of legs as Part[]) stacked.add(p);
      }
    }

    // The load on the pin the signal leaves by (a collector resistor, an emitter resistor) stands
    // right on that pin, as in textbooks: above a top pin, below a bottom pin.
    const heads = new Map<Role, Part>();
    for (const r of roles) {
      if (!inlinable(r)) continue;
      const dir = transistorPins(r.p.type)[r.outPin!]![1] > 0 ? 1 : -1;
      const p = twoPin.find((q) => !stacked.has(q) && leg(q)?.net === r.to && leg(q)!.dir === dir);
      if (p) {
        heads.set(r, p);
        stacked.add(p);
      }
    }

    // Net order: from the signal sources outwards. Supplies come last, at the right.
    const order: string[] = [];
    const edges: [string, string][] = [];
    for (const p of twoPin) {
      const [a, b] = ends(p);
      if (a && b && !leg(p)) edges.push([a, b]);
    }
    for (const r of roles) if (inlinable(r)) edges.push([r.from!, r.to!]);
    const visit = (start: string) => {
      const queue = [start];
      while (queue.length) {
        const net = queue.shift()!;
        if (order.includes(net)) continue;
        order.push(net);
        queue.push(...edges.flatMap(([a, b]) => (a === net ? [b] : b === net ? [a] : [])).filter((n) => !order.includes(n)).sort(natural));
      }
    };
    const onLine = twoPin.filter((p) => ![...stacks.values()].flat().includes(p));
    const netsOf = (p: Part) => { const l = leg(p); return l ? [l.net] : ends(p).filter((n): n is string => n !== null); };
    const supplyLast = (p: Part) => (netsOf(p).some((n) => rail(n)) ? 2 : isSource(p) ? 0 : 1);
    for (const p of [...onLine].sort((a, b) => supplyLast(a) - supplyLast(b))) netsOf(p).forEach(visit);
    for (const r of roles) [r.from, r.to].forEach((n) => { if (n !== null && !rail(n)) visit(n); });

    const index = (n: string) => order.indexOf(n);
    const inline = new Map<number, { part: Part } | { role: Role }>(); // element between net i and net i+1
    const cells: Role[] = [];
    for (const r of roles) {
      const i = inlinable(r) ? index(r.from!) : -1;
      if (i >= 0 && index(r.to!) === i + 1 && !inline.has(i)) inline.set(i, { role: r });
      else cells.push(r);
    }
    // A transistor that could not go inline keeps no stack: its parts go back to the signal line.
    for (const r of cells)
      for (const p of [...(stacks.get(r) ?? []), ...(heads.has(r) ? [heads.get(r)!] : [])]) {
        stacked.delete(p);
        const net = leg(p)!.net;
        if (!order.includes(net)) order.push(net);
      }

    const upper: Part[] = [], legs: Part[][] = order.map(() => []), loose: Part[] = [];
    for (const p of twoPin) {
      if (stacked.has(p)) continue;
      const l = leg(p);
      const [a, b] = ends(p) as [string | null, string | null];
      if (l) legs[index(l.net)]!.push(p);
      else if (a !== null && b !== null) {
        const low = Math.min(index(a), index(b));
        if (Math.abs(index(a) - index(b)) === 1 && !inline.has(low)) inline.set(low, { part: p });
        else upper.push(p);
      } else loose.push(p);
    }

    const g: string[] = [text(10, top + 20, `Board ${board}, sheet ${sheet}`, "start")];
    const wires = new Map<string, [Point, Point][]>();
    const join = (net: string, a: Point, b: Point) => {
      if (a.x === b.x && a.y === b.y) return;
      if (!wires.has(net)) wires.set(net, []);
      wires.get(net)!.push([a, b]);
    };
    const label = (x: number, y: number, net: string, at: Point, anchor = "start") =>
      text(x, y, net, anchor, ` data-net="${escape(net)}" data-at="${at.x} ${at.y}"`);
    // Finishes a pin that does not go on along a signal line. dir 1: downwards, -1: upwards.
    const end = (key: string, at: Point, dir: 1 | -1 = 1) => {
      const net = netOf.get(key);
      if (net === undefined) return void g.push(cross(at));
      const next = { x: at.x, y: at.y + 10 * dir };
      g.push(wire(at, next));
      if (isGround(net)) {
        const foot = dir === 1 ? next : { x: at.x + 26, y: next.y };
        if (dir === -1) g.push(wire(next, foot));
        g.push(ground(foot.x, foot.y));
        rails.push({ net, board, sheet, y: foot.y, x1: foot.x, x2: foot.x });
      } else if (rail(net) === -dir) { // supply up, or negative supply down
        g.push(`<path d="M${next.x - 11} ${next.y}L${next.x + 11} ${next.y}"/>`, label(next.x, next.y + (dir === 1 ? 15 : -6), net, next, "middle"));
      } else g.push(label(next.x + 4, next.y + (dir === 1 ? 10 : -2), net, next));
    };
    const place = (p: Part, body: string, pins: Record<string, Point>, x: number, yTop: number, w: number, h: number) => {
      g.push(`<g data-ref="${escape(p.ref)}">${body}${Object.entries(pins).map(([k, at]) => pinMark(keyOf(p, k), at)).join("")}</g>`);
      boxes.push({ ref: p.ref, x, y: yTop, w, h, pins });
    };

    // A two-pin part lying on a line. flip: pin 1 on the right.
    const lying = (p: Part, cx: number, cy: number, flip: boolean) => {
      const [k1, k2] = pinsOf(p) as [string, string];
      const pins = { [k1]: { x: cx + (flip ? 45 : -45), y: cy }, [k2]: { x: cx + (flip ? -45 : 45), y: cy } };
      place(p, symbol(p.type, cx, cy, flip ? 180 : 0) + text(cx, cy - 34, p.ref) + text(cx, cy - 20, valueText(p)), pins, cx - 45, cy - 18, 90, 36);
      return pins;
    };
    // A two-pin part standing in a column, starting at y and going down (dir 1) or up (dir -1).
    const standing = (p: Part, near: number, cx: number, y: number, dir: 1 | -1) => {
      const keys = pinsOf(p);
      const a = { x: cx, y: y + 10 * dir }, b = { x: cx, y: y + 100 * dir }, middle = y + 55 * dir;
      const turn = (dir === 1) === (near === 0) ? 90 : 270;
      place(p, symbol(p.type, cx, middle, turn) + text(cx + 22, middle - 3, p.ref, "start") + text(cx + 22, middle + 12, valueText(p), "start"),
        { [keys[near]!]: a, [keys[1 - near]!]: b }, cx - 16, middle - 24, 32, 48);
      end(keyOf(p, keys[1 - near]!), b, dir);
      return a;
    };

    // Rows. Items are placed left to right; y is only known once a row is complete.
    const rows: Row[] = [];
    let row!: Row, x = 20, current: string | null = null, start = 20, reach = 20;
    const newRow = () => { rows.push((row = { ops: [], up: 50, down: 30, used: false })); x = start = reach = 20; };
    const grow = (up: number, down: number) => { row.up = Math.max(row.up, up); row.down = Math.max(row.down, down); };
    const touch = (at: number) => { reach = Math.max(reach, at); };
    // The signal line of the current net on this row, from where it started to the last thing on it.
    const closeLine = () => {
      if (current === null) return;
      const net = current, x1 = start, x2 = reach;
      row.ops.push((y) => { join(net, { x: x1, y }, { x: x2, y }); rails.push({ net, board, sheet, y, x1, x2 }); });
    };
    const nameRoom = (net: string) => net.length * CHAR + 24;
    // from: where the line begins, when a wire from the part before comes in there.
    let busy = false, incoming = false, opening = 0; // of the current line: has items, is wired in, its label
    const openLine = (net: string, from?: number) => {
      current = net;
      start = from ?? x;
      busy = false;
      incoming = from !== undefined;
      const at = start, textAt = x + 8;
      opening = row.ops.length;
      row.ops.push((y) => g.push(label(textAt, y - 6, net, { x: at, y })));
      x += nameRoom(net);
      touch(incoming ? x - 12 : at); // a wire that comes in runs on under its name
    };
    // Starts a new row when the next item does not fit. The net name at both places means: joined.
    const room = (w: number) => {
      if (!row.used || x + w <= maxWidth - 20) return;
      const net = current;
      if (net !== null && !busy && !incoming) row.ops.splice(opening, 1); // nothing on this line yet: just move it
      else if (net !== null && busy) {
        const at = x;
        row.ops.push((y) => g.push(label(at + 4, y - 6, net, { x: at, y })));
        x += nameRoom(net);
        touch(at);
        closeLine();
      } else if (net !== null) closeLine(); // the name at its start is enough
      width = Math.max(width, x + 10);
      newRow();
      if (net !== null) openLine(net);
    };
    const column = (p: Part) => 50 + labelWidth(p);

    newRow();
    const spans: Span[] = [];
    const level = (rowAt: number, left: number, right: number) => {
      let k = 0;
      while (spans.some((s) => s.row === rowAt && s.level === k && s.left <= right + 20 && left <= s.right + 20)) k += 1;
      spans.push({ row: rowAt, left, right, level: k });
      return k;
    };
    // A part that jumps over nets: drawn on a line above. Its far end is a wire down if the other
    // net is on the same row, otherwise the name of that net.
    const open = new Map<Part, { row: number; x: number; cx: number; pin: number; labelled: boolean }>();
    let base: number[] = [];
    const arcs: ((i: number) => void)[] = [];
    const arc = (p: Part, from: { row: number; x: number; cx: number; pin: number }, farX: number | null) => {
      const keys = pinsOf(p);
      const near = signal(keyOf(p, keys[from.pin]!))!, far = signal(keyOf(p, keys[1 - from.pin]!))!;
      const home = rows[from.row]!;
      const right = farX ?? from.cx + 60;
      const k = level(from.row, from.x, farX ?? right + 4 + far.length * CHAR);
      arcs.push(() => {
        home.ops.push((y) => {
          const cy = y - base[from.row]! - 30 - 70 * k;
          const pins = lying(p, from.cx, cy, from.pin === 1);
          join(near, { x: from.x, y: cy }, pins[keys[from.pin]!]!);
          join(near, { x: from.x, y: cy }, { x: from.x, y });
          const farAt = { x: right, y: cy };
          join(far, pins[keys[1 - from.pin]!]!, farAt);
          if (farX !== null) join(far, farAt, { x: right, y });
          else g.push(label(right + 4, cy + 4, far, farAt));
        });
      });
    };

    order.forEach((net, i) => {
      if (current === null) openLine(net);
      const mine = [...legs[i]!].sort((a, b) => Number(isSource(b)) - Number(isSource(a)));
      for (const p of mine) {
        const { near, dir } = leg(p)!;
        room(column(p));
        const cx = x + 20;
        grow(dir === -1 ? 150 : 50, dir === 1 ? 140 : 30);
        row.ops.push((y) => join(net, { x: cx, y }, standing(p, near, cx, y, dir)));
        row.used = busy = true;
        touch(cx);
        x += column(p);
      }
      for (const p of upper) {
        ends(p).forEach((n, pin) => {
          if (n !== net) return;
          const first = open.get(p);
          if (first) {
            room(30);
            if (first.row === rows.length - 1 && !first.labelled) {
              const tap = x + 10;
              arc(p, first, tap);
              touch(tap);
              busy = true;
              x += 30;
              open.delete(p);
              return;
            }
            // The other end is on an earlier row: it was named there, so name it here too.
            first.labelled = true;
            return;
          }
          // Room for the body and for the far net's name, so nothing else comes under them.
          const other = signal(keyOf(p, pinsOf(p)[1 - pin]!))!;
          const body = Math.max(65, Math.floor(labelWidth(p) / 2) + 20);
          const w = Math.max(130, labelWidth(p) + 40, body + 80 + other.length * CHAR);
          room(w);
          const tap = x + 10;
          open.set(p, { row: rows.length - 1, x: tap, cx: tap + body, pin, labelled: false });
          row.used = busy = true;
          touch(tap);
          x += w;
        });
      }
      const next = inline.get(i);
      const after = order[i + 1];
      if (next && "part" in next) {
        const p = next.part;
        const w = Math.max(120, labelWidth(p) + 30);
        room(w + 30);
        const cx = x + w / 2;
        const leftPin = signal(keyOf(p, pinsOf(p)[0]!)) === net ? 0 : 1;
        const here = row;
        here.ops.push((y) => {
          const pins = lying(p, cx, y, leftPin === 1);
          const keys = pinsOf(p);
          join(net, { x: cx - 45, y }, pins[keys[leftPin]!]!);
          join(after!, pins[keys[1 - leftPin]!]!, { x: cx + 60, y });
        });
        row.used = true;
        // this net's line ends at the left pin; the next one starts at the right pin
        touch(cx - 45);
        closeLine();
        x += w;
        openLine(after!, cx + 60);
      } else if (next) {
        const r = next.role;
        const stack = stacks.get(r) ?? [];
        const tailDir = transistorPins(r.p.type)[r.tail]![1] > 0 ? 1 : -1;
        const stackWidth = stack.reduce((sum, p) => sum + column(p), 0);
        const head = heads.get(r);
        const w = Math.max(labelWidth(r.p) + 90, stackWidth + 70, head ? labelWidth(head) + 100 : 0, 130);
        room(w + nameRoom(after!));
        const cx = x + 40;
        const outDy = transistorPins(r.p.type)[r.outPin!]![1];
        const deep = stack.length ? 210 : 80;
        grow(outDy < 0 ? 70 : tailDir === -1 ? deep : 50, outDy > 0 ? 70 : tailDir === 1 ? deep : 30);
        if (tailDir === -1) grow(deep, 30);
        if (head) grow(outDy < 0 ? 190 : 50, outDy > 0 ? 180 : 30);
        const back = x + w - 10; // where the out wire comes back to the signal line
        row.ops.push((y) => {
          const pins = drawTransistor(r.p, cx, y);
          join(net, { x: cx - 40, y }, pins[r.ctrl]!);
          const out = pins[r.outPin!]!;
          join(after!, out, { x: back, y: out.y });
          join(after!, { x: back, y: out.y }, { x: back, y });
          if (head) {
            const l = leg(head)!;
            join(after!, out, standing(head, l.near, out.x, out.y, l.dir));
          }
          const tail = pins[r.tail]!;
          if (!stack.length) return end(keyOf(r.p, r.tail), tail, tailDir);
          const tailNet = signal(keyOf(r.p, r.tail))!;
          const bus = y + 60 * tailDir;
          join(tailNet, tail, { x: tail.x, y: bus });
          let column0 = tail.x;
          let last = tail.x;
          for (const p of stack) {
            const l = leg(p)!;
            last = column0;
            join(tailNet, { x: column0, y: bus }, standing(p, l.near, column0, bus, l.dir));
            column0 += column(p);
          }
          join(tailNet, { x: tail.x, y: bus }, { x: last, y: bus });
          g.push(label(tail.x - 6, bus - 4 * tailDir + (tailDir === 1 ? 0 : 8), tailNet, { x: tail.x, y: bus }, "end"));
        });
        row.used = true;
        touch(cx - 40);
        closeLine();
        x += w;
        openLine(after!, back);
      } else {
        closeLine();
        current = null;
        x += 20;
      }
    });

    // Parts whose other tap never came on the same row are drawn with the far net's name.
    for (const [p, from] of open) arc(p, from, null);
    // Room above each row for the jumping parts, then draw them.
    base = rows.map((r) => r.up);
    rows.forEach((r, i) => {
      r.up = base[i]! + 70 * Math.max(0, ...spans.filter((s) => s.row === i).map((s) => s.level + 1));
    });
    arcs.forEach((add, i) => add(i));

    // A transistor with all three pins: used inline above, or alone below.
    function drawTransistor(p: Part, cx: number, cy: number): Record<string, Point> {
      const pins = Object.fromEntries(Object.entries(transistorPins(p.type)).map(([k, [dx, dy]]) => [k, { x: cx + dx, y: cy + dy }]));
      place(p, symbol(p.type, cx, cy, 0) + text(cx + 24, cy - 2, p.ref, "start") + text(cx + 24, cy + 13, valueText(p), "start"), pins, cx - 30, cy - 40, 45, 80);
      return pins;
    }
    // Transistors that do not sit on the signal line, and parts with no signal end: named stubs.
    for (const r of cells) {
      const key = keyOf(r.p, r.ctrl);
      const net = netOf.get(key);
      const lead = (net?.length ?? 1) * CHAR + 20;
      const w = lead + labelWidth(r.p) + 60;
      room(w);
      const cx = x + lead + 30;
      grow(80, 80);
      row.ops.push((y) => {
        const pins = drawTransistor(r.p, cx, y);
        const at = pins[r.ctrl]!;
        const left = { x: at.x - 12, y };
        if (net === undefined) g.push(cross(at));
        else {
          g.push(wire(left, at));
          if (isGround(net)) g.push(ground(left.x, left.y)), rails.push({ net, board, sheet, y, x1: left.x, x2: left.x });
          else g.push(label(left.x - 4, y + 4, net, left, "end"));
        }
        for (const [pin, point] of Object.entries(pins)) if (pin !== r.ctrl) end(keyOf(r.p, pin), point, point.y < y ? -1 : 1);
      });
      row.used = true;
      x += w;
    }
    for (const p of loose) {
      const slot = Math.max(130, labelWidth(p) + 30);
      room(slot);
      const cx = x + slot / 2;
      grow(50, 30);
      row.ops.push((y) => {
        const pins = lying(p, cx, y, false);
        for (const [pin, at] of Object.entries(pins)) end(keyOf(p, pin), at);
      });
      row.used = true;
      x += slot;
    }
    width = Math.max(width, x + 20);

    let low = top + 30;
    // ICs: a box with the real pin numbers. Each pin gets a stub with its net name (same name = joined).
    let icTop = low;
    for (const p of parts.filter((q) => q.type === "ic")) {
      const table = p.pinTable!;
      const side = { left: [] as string[], right: [] as string[], top: [] as string[], bottom: [] as string[] };
      for (const n of pinsOf(p)) side[icSide(table[n]!)].push(n);
      const longest = (pins: string[], of: (n: string) => string) => Math.max(0, ...pins.map((n) => of(n).length)) * CHAR;
      const netName = (n: string) => signal(keyOf(p, n)) ?? "";
      const across = [...side.top, ...side.bottom];
      const slot = Math.max(60, longest(across, netName) + 16, longest(across, (n) => table[n]!) + 12);
      const w = Math.max(labelWidth(p) + 20, longest(side.left, (n) => table[n]!) + longest(side.right, (n) => table[n]!) + labelWidth(p) + 40, slot * Math.max(side.top.length, side.bottom.length) + 20);
      const h = Math.max(side.left.length, side.right.length, 2) * 40 + 60;
      const leftRoom = longest(side.left, netName) + 60, rightRoom = longest(side.right, netName) + 60;
      const x0 = 10 + leftRoom, y0 = icTop + 60;
      const pins: Record<string, Point> = {};
      // The part name sits inside the box, between the top and bottom pin names.
      const mid = y0 + h / 2;
      let body = `<rect x="${x0}" y="${y0}" width="${w}" height="${h}"/>`;
      const stub = (n: string, at: Point, dx: number, dy: number) => {
        pins[n] = at;
        const out = { x: at.x + 24 * dx, y: at.y + 24 * dy };
        const net = netOf.get(keyOf(p, n));
        if (net === undefined) return void (body += cross(at));
        body += wire(at, out);
        if (isGround(net)) {
          body += ground(out.x, out.y);
          rails.push({ net, board, sheet, y: out.y, x1: out.x, x2: out.x });
        } else if (dy) body += label(out.x, out.y + (dy < 0 ? -6 : 14), net, out, "middle");
        else body += label(out.x + 4 * dx, out.y + 4, net, out, dx < 0 ? "end" : "start");
      };
      (["left", "right"] as const).forEach((where) => side[where].forEach((n, i) => {
        const dx = where === "left" ? -1 : 1;
        const at = { x: where === "left" ? x0 : x0 + w, y: y0 + 50 + i * 40 };
        body += text(at.x - 6 * dx, at.y + 4, table[n]!, where === "left" ? "start" : "end") + text(at.x + 8 * dx, at.y - 5, n);
        stub(n, at, dx, 0);
      }));
      (["top", "bottom"] as const).forEach((where) => side[where].forEach((n, i) => {
        const dy = where === "top" ? -1 : 1;
        const at = { x: x0 + w / 2 + (i - (side[where].length - 1) / 2) * slot, y: where === "top" ? y0 : y0 + h };
        body += text(at.x, at.y - 16 * dy + (where === "top" ? 4 : 0), table[n]!) + text(at.x + 5, at.y + 14 * dy + (where === "top" ? 4 : 0), n, "start");
        stub(n, at, 0, dy);
      }));
      body += text(x0 + w / 2, mid - 3, p.ref) + text(x0 + w / 2, mid + 13, valueText(p));
      place(p, body, pins, x0, y0, w, h);
      width = Math.max(width, x0 + w + rightRoom + 10);
      icTop = y0 + h + 70;
      low = icTop;
    }

    for (const r of rows) {
      if (!r.ops.length) continue;
      const y = low + r.up;
      for (const op of r.ops) op(y);
      low = y + r.down + 10;
    }

    // Connectors: each pin gets a stub with the net name (same name = joined) or a ground symbol.
    let cy = low + 40, cx = 20, bottom = low;
    for (const p of parts.filter((q) => q.type === "connector")) {
      const names = pinsOf(p);
      const nameWidth = Math.max(0, ...names.map((k) => signal(keyOf(p, k))?.length ?? 0)) * CHAR;
      const w = Math.max(labelWidth(p), 60), h = names.length * 40;
      if (cx > 20 && cx + w + nameWidth + 40 > maxWidth) (cx = 20), (cy = bottom + 50);
      const pins: Record<string, Point> = {};
      let body = text(cx + w / 2, cy - 22, p.ref) + text(cx + w / 2, cy - 8, valueText(p)) + `<rect x="${cx}" y="${cy}" width="${w}" height="${h}"/>`;
      names.forEach((name, i) => {
        const key = keyOf(p, name), at = { x: cx + w, y: cy + 14 + i * 40 }, outAt = { x: cx + w + 24, y: cy + 14 + i * 40 };
        pins[name] = at;
        body += text(cx + w - 8, at.y + 4, name, "end");
        const net = signal(key);
        if (net !== null) body += wire(at, outAt) + label(outAt.x + 6, outAt.y + 4, net, outAt);
        else if (netOf.has(key)) body += wire(at, outAt) + ground(outAt.x, outAt.y);
        else body += cross(at);
      });
      place(p, body, pins, cx, cy, w, h);
      cx += w + nameWidth + 90;
      width = Math.max(width, cx - 40);
      bottom = Math.max(bottom, cy + h + 20);
    }

    for (const segments of wires.values()) g.push(segments.map(([a, b]) => wire(a, b)).join("") + dots(segments));
    out.push(`<g data-board="${escape(board)}">${g.join("")}</g>`);
    top = bottom + 20;
  }

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${top}" viewBox="0 0 ${width} ${top}" role="img" aria-label="Schematic">` +
    `<style>path,rect,circle{fill:none;stroke:#111;stroke-width:1.6}circle.dot,path.f{fill:#111}text{font:13px monospace;fill:#111}</style>` +
    `<rect width="${width}" height="${top}" style="fill:#fff;stroke:none"/>${out.join("")}</svg>`;
  const known = new Set(c.nets.map((n) => netKey(n.board, n.name)));
  return { svg, parts: boxes, nets: rails.filter((r) => known.has(netKey(r.board, r.net))), width, height: top };
}
