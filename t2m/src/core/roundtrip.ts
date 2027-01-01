// Reads the finished drawing back and works out what it connects. It uses only the SVG,
// never the router's own data, so a drawing that disagrees with the circuit is caught.
import { isGround, pinsOf } from "./model.ts";
import type { Circuit } from "./model.ts";

type Segment = { ax: number; ay: number; bx: number; by: number; id: string };
const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

// A drawing that does not say what the circuit says. Nothing is made from it.
export class DrawingError extends Error {
  readonly reasons: string[];
  constructor(reasons: string[]) {
    super(`the drawing does not match the circuit, so nothing is exported: ${reasons.join("; ")}`);
    this.name = "DrawingError";
    this.reasons = reasons;
  }
}

// Everything the SVG says about what touches what.
function read(svg: string) {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    const p = parent.get(k);
    return p === undefined ? k : find(p);
  };
  const join = (a: string, b: string) => { if (find(a) !== find(b)) parent.set(find(a), find(b)); };
  const problems: string[] = [];
  const pins: string[] = [];
  const lines: (Segment & { from: string })[] = [];
  const dotsAt: { x: number; y: number; id: string }[] = [];
  const pinsAt: { key: string; x: number; y: number }[] = [];

  svg.split("<g data-board=").slice(1).forEach((chunk, sheet) => {
    const board = unescape(/^"([^"]*)"/.exec(chunk)![1]!);
    const point = (x: number | string, y: number | string) => `${sheet}:${x},${y}`;
    const segments: Segment[] = [...chunk.matchAll(/<path class="w" d="M(\S+) (\S+?)L(\S+) (\S+?)"/g)]
      .map((m) => ({ ax: +m[1]!, ay: +m[2]!, bx: +m[3]!, by: +m[4]!, id: point(m[1]!, m[2]!) }));
    for (const s of segments) join(s.id, point(s.bx, s.by));
    for (const s of segments) lines.push({ ...s, from: s.id });
    const inside = (s: Segment, x: number, y: number) =>
      (s.ay === y && s.by === y && (s.ax - x) * (s.bx - x) < 0) || (s.ax === x && s.bx === x && (s.ay - y) * (s.by - y) < 0);
    const dotted = [...chunk.matchAll(/<circle class="dot" cx="(\S+)" cy="(\S+)"/g)].map((m) => [+m[1]!, +m[2]!] as const);
    for (const [x, y] of dotted) dotsAt.push({ x, y, id: point(x, y) });
    for (const [x, y] of dotted)
      for (const s of segments) if (inside(s, x, y)) join(point(x, y), s.id);
    for (const s of segments) {
      for (const t of segments) {
        const flat = s.ay === s.by && t.ay === t.by && s.ay === t.ay &&
          Math.min(Math.max(s.ax, s.bx), Math.max(t.ax, t.bx)) > Math.max(Math.min(s.ax, s.bx), Math.min(t.ax, t.bx));
        const upright = s.ax === s.bx && t.ax === t.bx && s.ax === t.ax &&
          Math.min(Math.max(s.ay, s.by), Math.max(t.ay, t.by)) > Math.max(Math.min(s.ay, s.by), Math.min(t.ay, t.by));
        if (flat || upright) join(s.id, t.id); // two wires on one line look joined
      }
      if (s.ax !== s.bx && s.ay !== s.by) problems.push("a wire is slanted");
    }
    // Dots. Where three or more meet (ways a wire leaves, a part's lead, a ground symbol) there must be one;
    // where two wires only pass over each other there must be none.
    const marks = [...chunk.matchAll(/data-(?:pin="[^"]*" data-at|gnd)="(\S+) (\S+)"/g)].map((m) => [+m[1]!, +m[2]!] as const);
    const spots = [...segments.flatMap((s) => [[s.ax, s.ay], [s.bx, s.by]] as const), ...marks, ...dotted];
    for (const [x, y] of new Map(spots.map((q) => [`${q[0]},${q[1]}`, q])).values()) {
      const ways = new Set<string>();
      let ends = 0;
      for (const s of segments) {
        const end = (s.ax === x && s.ay === y) || (s.bx === x && s.by === y);
        if (!end && !inside(s, x, y)) continue;
        if (end) ends++;
        for (const [qx, qy] of [[s.ax, s.ay], [s.bx, s.by]] as const) if (qx !== x || qy !== y) ways.add(`${Math.sign(qx - x)} ${Math.sign(qy - y)}`);
      }
      const leads = marks.filter(([mx, my]) => mx === x && my === y).length;
      const dot = dotted.some(([dx, dy]) => dx === x && dy === y);
      if (!dot && ways.size > 0 && ways.size + leads >= 3) problems.push(`a junction has no dot at ${x},${y}`);
      if (dot && !ends && !leads && ways.size === 4) problems.push(`a dot sits where two wires only cross at ${x},${y}`);
    }
    for (const m of chunk.matchAll(/data-gnd="(\S+) (\S+)"/g)) join(point(m[1]!, m[2]!), `ground:${board}`);
    for (const m of chunk.matchAll(/data-net="([^"]*)" data-at="(\S+) (\S+)"/g)) join(point(m[2]!, m[3]!), `label:${board}/${m[1]}`);
    for (const m of chunk.matchAll(/data-pin="([^"]*)" data-at="(\S+) (\S+)"/g)) {
      pins.push(unescape(m[1]!));
      pinsAt.push({ key: unescape(m[1]!), x: +m[2]!, y: +m[3]! });
      join(`pin:${unescape(m[1]!)}`, point(m[2]!, m[3]!));
    }
  });
  return { find, problems, pins, lines, dotsAt, pinsAt };
}

export type NetShapes = Map<string, { lines: [number, number, number, number][]; points: [number, number][] }>;

// The wires, pins and dots of each net ("board/net"), as the drawing itself connects them.
export function netShapes(c: Circuit, svg: string): NetShapes {
  const d = read(svg);
  return new Map(c.nets.map((n) => {
    const groups = new Set(n.pins.map((pin) => d.find(`pin:${pin}`)));
    return [`${n.board}/${n.name}`, {
      lines: d.lines.filter((s) => groups.has(d.find(s.from))).map((s): [number, number, number, number] => [s.ax, s.ay, s.bx, s.by]),
      points: [...d.pinsAt.filter((p) => n.pins.includes(p.key)), ...d.dotsAt.filter((q) => groups.has(d.find(q.id)))].map((p): [number, number] => [p.x, p.y]),
    }];
  }));
}

export function checkDrawing(c: Circuit, svg: string): string[] {
  const { find, problems, pins } = read(svg);

  const expected = c.parts.flatMap((p) => pinsOf(p).map((k) => `${p.ref}.${k}`));
  if ([...pins].sort().join() !== [...expected].sort().join()) problems.push("the drawing does not show every pin exactly once");
  const netOf = new Map(c.nets.flatMap((n) => n.pins.map((pin) => [pin, `${n.board}/${isGround(n.name) ? "ground" : n.name}`])));
  const drawn = new Map<string, string>(), wanted = new Map<string, string>();
  for (const pin of expected) {
    const group = find(`pin:${pin}`), net = netOf.get(pin) ?? `alone:${pin}`;
    if ((drawn.get(group) ?? net) !== net) problems.push(`the drawing joins ${pin} to net ${drawn.get(group)}`);
    if ((wanted.get(net) ?? group) !== group) problems.push(`the drawing leaves ${pin} apart from its net ${net}`);
    drawn.set(group, net);
    wanted.set(net, group);
  }
  return [...new Set(problems)];
}
