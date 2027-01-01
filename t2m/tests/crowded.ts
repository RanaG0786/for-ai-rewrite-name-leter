// Text on text, wire through text, and net names that sit on no wire.
export type Rect = { x1: number; y1: number; x2: number; y2: number };
export const overlap = (a: Rect, b: Rect) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

// Estimated from the monospace font size, not measured in a browser.
export function crowded(svg: string): string[] {
  const texts = [...svg.matchAll(/<text x="(\S+)" y="(\S+)" text-anchor="(\w+)"[^>]*>([^<]*)</g)].map((m) => {
    const w = m[4]!.length * 7.8, x = +m[1]! - (m[3] === "middle" ? w / 2 : m[3] === "end" ? w : 0);
    return { s: m[4]!, x1: x, x2: x + w, y1: +m[2]! - 10, y2: +m[2]! + 2 };
  });
  const wires = [...svg.matchAll(/<path class="w" d="M(\S+) (\S+?)L(\S+) (\S+?)"/g)].map((m) => ({
    x1: Math.min(+m[1]!, +m[3]!) - 0.5, x2: Math.max(+m[1]!, +m[3]!) + 0.5,
    y1: Math.min(+m[2]!, +m[4]!) - 0.5, y2: Math.max(+m[2]!, +m[4]!) + 0.5,
  }));
  const bad: string[] = [];
  // A net name must sit on a wire: a name at a point where nothing is drawn says nothing.
  for (const m of svg.matchAll(/data-net="([^"]*)" data-at="(\S+) (\S+)"/g)) {
    const x = +m[2]!, y = +m[3]!;
    if (!wires.some((w) => x >= w.x1 && x <= w.x2 && y >= w.y1 && y <= w.y2)) bad.push(`loose net name: ${m[1]}`);
  }
  texts.forEach((t, i) => {
    const u = texts.slice(i + 1).find((u) => overlap(t, u)); if (u) bad.push(`text on text: ${t.s} ${t.x1},${t.y2} and ${u.s} ${u.x1},${u.y2}`);
    if (wires.some((w) => overlap(t, w))) bad.push(`wire through text: ${t.s}`);
  });
  return bad;
}
