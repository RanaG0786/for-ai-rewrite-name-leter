// Reads a finished drawing and counts what makes it hard to follow. Uses only the SVG.
export interface Score { crossings: number; bends: number }
export function score(svg: string): Score {
  const seg = [...svg.matchAll(/<path class="w" d="M(\S+) (\S+?)L(\S+) (\S+?)"/g)]
    .map((m) => ({ ax: +m[1]!, ay: +m[2]!, bx: +m[3]!, by: +m[4]! })).filter((s) => s.ax !== s.bx || s.ay !== s.by);
  const flat = seg.filter((s) => s.ay === s.by), upright = seg.filter((s) => s.ax === s.bx);
  const between = (v: number, a: number, b: number) => (v - a) * (v - b) < 0;
  const crossings = new Set(flat.flatMap((h) => upright.filter((v) => between(v.ax, h.ax, h.bx) && between(h.ay, v.ay, v.by)).map((v) => `${v.ax} ${h.ay}`))).size;
  // A bend: a point where wires leave in exactly two directions, at a right angle.
  const ways = new Map<string, Set<string>>();
  for (const s of seg) for (const [x, y, ox, oy] of [[s.ax, s.ay, s.bx, s.by], [s.bx, s.by, s.ax, s.ay]] as const) {
    const key = `${x} ${y}`;
    ways.set(key, (ways.get(key) ?? new Set()).add(s.ax === s.bx ? (oy > y ? "S" : "N") : ox > x ? "E" : "W"));
  }
  const bends = [...ways.values()].filter((w) => w.size === 2 && !(w.has("E") && w.has("W")) && !(w.has("N") && w.has("S"))).length;
  return { crossings, bends };
}

// The areas taken by ground and supply symbols, with a supply's name.
export function symbolAreas(svg: string): { x1: number; y1: number; x2: number; y2: number; what: string }[] {
  const ground = [...svg.matchAll(/<g data-gnd="(\S+) (\S+)"/g)]
    .map((m) => ({ x1: +m[1]! - 11, y1: +m[2]! + 8, x2: +m[1]! + 11, y2: +m[2]! + 18, what: `ground at ${m[1]},${m[2]}` }));
  const bars = [...svg.matchAll(/<path d="M(\S+) (\S+?)L(\S+) \2"\/><text x="(\S+)" y="(\S+)" text-anchor="middle" data-net="([^"]*)"/g)].map((m) => {
    const half = m[6]!.length * 4, x = +m[4]!, base = +m[5]!, y = +m[2]!;
    return { x1: Math.min(+m[1]!, x - half), y1: Math.min(y, base - 10), x2: Math.max(+m[3]!, x + half), y2: Math.max(y, base + 2), what: `${m[6]} at ${x},${y}` };
  });
  return [...ground, ...bars];
}
export function overlaps(svg: string): string[] {
  const all = symbolAreas(svg);
  return all.flatMap((a, i) => all.slice(i + 1).filter((b) => a.x1 < b.x2 + 2 && b.x1 < a.x2 + 2 && a.y1 < b.y2 + 2 && b.y1 < a.y2 + 2).map((b) => `${a.what} / ${b.what}`));
}
