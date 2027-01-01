// Wire router on a 5 px grid: shortest path with few bends. It never runs along another net or turns on it;
// it may only cross it at right angles. Parts and texts are solid.
export type Point = { x: number; y: number };
export type Rect = { x1: number; y1: number; x2: number; y2: number };
export interface Terminal { at: Point; out: Point; lead?: number } // out: unit step away from the part

const STEP = 5;
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;

// wires: pieces already drawn (ground and supply stubs). Returns the pieces per net, or null if a net
// cannot be routed.
export function route(nets: [string, Terminal[]][], solid: Rect[], wires: [string, Point, Point][], unrouted: string[] = []): Map<string, [Point, Point][]> | null {
  const span = ([, t]: [string, Terminal[]]) => {
    const xs = t.map((p) => p.at.x), ys = t.map((p) => p.at.y);
    return Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys);
  };
  const order = [...nets].sort((a, b) => span(a) - span(b) || (a[0] < b[0] ? -1 : 1));
  const all = [...solid.flatMap((r) => [{ x: r.x1, y: r.y1 }, { x: r.x2, y: r.y2 }]), ...nets.flatMap(([, t]) => t.map((p) => p.at)), ...wires.flatMap(([, a, b]) => [a, b])];
  const snap = (v: number) => Math.floor(v / STEP) * STEP; // pins are on this grid
  const x0 = snap(Math.min(...all.map((p) => p.x)) - 100), y0 = snap(Math.min(...all.map((p) => p.y)) - 100);
  const W = Math.ceil((Math.max(...all.map((p) => p.x)) + 100 - x0) / STEP), H = Math.ceil((Math.max(...all.map((p) => p.y)) + 100 - y0) / STEP);
  const cell = (p: Point) => Math.round((p.y - y0) / STEP) * W + Math.round((p.x - x0) / STEP);
  const point = (c: number): Point => ({ x: x0 + (c % W) * STEP, y: y0 + Math.floor(c / W) * STEP });

  // Cells within 15 px of a pin: a crossing there can be read as a connection.
  const byPin = new Uint8Array(W * H);
  for (const p of [...nets.flatMap(([, t]) => t.map((q) => q.at)), ...wires.flatMap(([, a, b]) => [a, b])])
    for (let dy = -3; dy <= 3; dy++) for (let dx = Math.abs(dy) - 3; dx <= 3 - Math.abs(dy); dx++) byPin[cell(p) + dy * W + dx] = 1;

  for (let attempt = 0; attempt < 6; attempt++) {
    const hard = new Uint8Array(W * H);
    for (const r of solid)
      for (let y = Math.floor((r.y1 - y0) / STEP) + 1; y * STEP + y0 < r.y2; y++)
        for (let x = Math.floor((r.x1 - x0) / STEP) + 1; x * STEP + x0 < r.x2; x++) hard[y * W + x] = 1;
    // Who is on each cell: a net, and whether it runs flat (1), upright (2) or ends, turns or joins there (3).
    const owner: (string | undefined)[] = new Array(W * H), shape = new Uint8Array(W * H);
    const mark = (net: string, c: number, bits: number) => {
      if (owner[c] !== undefined && owner[c] !== net) return; // a crossing keeps the first net
      owner[c] = net;
      shape[c]! |= bits;
    };
    const lay = (net: string, a: Point, b: Point) => {
      const from = cell(a), to = cell(b), flat = a.y === b.y;
      const step = (flat ? 1 : W) * Math.sign(to - from);
      for (let c = from; ; c += step) {
        mark(net, c, c === from || c === to ? 3 : flat ? 1 : 2);
        if (c === to) break;
      }
    };
    for (const [net, a, b] of wires) lay(net, a, b);
    const result = new Map<string, [Point, Point][]>(wires.map(([net]) => [net, []]));
    for (const [net, a, b] of wires) result.get(net)!.push([a, b]);
    const stub = (t: Terminal) => ({ x: t.at.x + t.lead! * t.out.x, y: t.at.y + t.lead! * t.out.y });
    const add = (net: string, a: Point, b: Point) => {
      lay(net, a, b);
      if (!result.has(net)) result.set(net, []);
      result.get(net)!.push([a, b]);
    };
    // Each pin gets a short lead out of the part. Where two nets' leads would touch, both are made shorter;
    // if they still touch, the parts are too close to be wired.
    for (const [net, terminals] of order) for (const t of terminals) mark(net, cell(t.at), 3);
    const pins = order.flatMap(([net, terminals]) => terminals.map((t) => ({ net, t })));
    const reach = (t: Terminal, n: number) => [0, 5, 10].filter((d) => d <= n).map((d) => cell({ x: t.at.x + d * t.out.x, y: t.at.y + d * t.out.y }));
    const claimed = pins.map(({ t }) => new Set(reach(t, 10)));
    for (const [i, { net, t }] of pins.entries()) {
      const near = pins.some((o, j) => o.net !== net && [...claimed[i]!].some((c) => claimed[j]!.has(c)));
      t.lead = near ? 5 : 10;
      if (reach(t, t.lead).some((c) => owner[c] !== undefined && owner[c] !== net)) {
        unrouted.push(net);
        return null;
      }
      add(net, t.at, stub(t));
    }

    let failed: string | undefined;
    for (const [net, terminals] of order) {
      const cellsOf = (t: Terminal) => [cell(t.at), cell({ x: t.at.x + 5 * t.out.x, y: t.at.y + 5 * t.out.y }), cell(stub(t))];
      const tree = new Set(wires.some(([name]) => name === net) ? [] : cellsOf(terminals[0]!));
      for (const [name, a, b] of wires) // a supply or ground line laid beforehand belongs to the tree
        if (name === net) for (let c = cell(a), step = (a.y === b.y ? 1 : W) * Math.sign(cell(b) - c); ; c += step) { tree.add(c); if (c === cell(b) || !step) break; }
      let open = wires.some(([name]) => name === net) ? [...terminals] : terminals.slice(1);
      // Pins along a row are joined first, so taps from above and below then drop straight onto the row.
      while (open.length && failed === undefined) {
        const along = open.filter((t) => t.out.y === 0);
        const targets = new Map((along.length ? along : open).map((t) => [cell(stub(t)), t]));
        // Dijkstra over (cell, direction). Costs are small integers, so buckets do as the queue.
        const cost = new Map<number, number>(), prev = new Map<number, number>();
        const buckets: number[][] = [[]];
        const push = (s: number, c: number, from: number) => {
          if (c >= (cost.get(s) ?? Infinity)) return;
          cost.set(s, c);
          prev.set(s, from);
          (buckets[c] ??= []).push(s);
        };
        for (const c of tree) for (let d = 0; d < 4; d++) push(c * 4 + d, 0, -1);
        let found = -1;
        search: for (let now = 0; now < buckets.length; now++)
          for (const s of buckets[now] ?? []) {
            if (cost.get(s) !== now) continue;
            const c = Math.floor(s / 4), d = s % 4, crossing = owner[c] !== undefined && owner[c] !== net;
            if (targets.has(c) && !crossing) { found = s; break search; }
            for (let e = 0; e < 4; e++) {
              if (e === (d + 2) % 4 || (e !== d && (crossing || (prev.get(s) === -1 && owner[c] !== net)))) continue;
              const [dx, dy] = DIRS[e]!, x = (c % W) + dx, y = Math.floor(c / W) + dy;
              if (x < 0 || y < 0 || x >= W || y >= H) continue;
              const next = y * W + x, other = owner[next] !== undefined && owner[next] !== net;
              if (hard[next] || (other && shape[next] !== (dx ? 2 : 1))) continue;
              let near = 0; // keep away from another net running the same way
              for (const side of [-2, -1, 1, 2]) {
                const n = dx ? next + side * W : next + side;
                if (owner[n] !== undefined && owner[n] !== net && shape[n]! & (dx ? 1 : 2)) near = 4;
              }
              push(next * 4 + e, now + 2 + (e !== d && prev.get(s) !== -1 ? 25 : 0) + (other ? 30 + (byPin[next] ? 300 : 0) : 0) + near, s);
            }
          }
        if (found < 0) { failed = net; break; }
        const path = [found];
        while (prev.get(path[0]!) !== -1) path.unshift(prev.get(path[0]!)!);
        const cells = path.map((s) => Math.floor(s / 4));
        let start = 0;
        for (let i = 1; i < cells.length; i++)
          if (i === cells.length - 1 || path[i + 1]! % 4 !== path[i]! % 4) {
            add(net, point(cells[start]!), point(cells[i]!));
            start = i;
          }
        const reached = targets.get(cells[cells.length - 1]!)!;
        // With a supply or ground line every pin goes straight to the line, not to its neighbour's wire.
        if (!wires.some(([name]) => name === net)) for (const c of [...cells, ...cellsOf(reached)]) tree.add(c);
        open = open.filter((t) => t !== reached);
      }
      if (failed !== undefined) break;
    }
    if (failed === undefined) return result;
    order.sort((a, b) => Number(b[0] === failed) - Number(a[0] === failed));
  }
  if (order[0]) unrouted.push(order[0][0]); // the net that failed last is first in line
  return null;
}
