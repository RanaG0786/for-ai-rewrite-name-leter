// Tidies an automatic drawing by trying moves and keeping what reads better. Decided by connections and
// positions only, never by part names. Every attempt is wired again and read back by the caller, so a move
// that would change what the drawing says is never kept.
//   1. Two upright parts joined end to end (a divider, collector and emitter resistors) stand in one column.
//      A resistor takes the place in the column; a capacitor across it stands beside.
//   2. A part on the signal line sits at the height of the transistor pin that feeds it.
import type { Drawing } from "./draw.ts";
import { isGround, isTransistor, natural, pinsOf } from "./model.ts";
import type { Circuit, Part } from "./model.ts";
import type { Spot } from "./stage.ts";

type Spots = Map<string, Spot>;
export interface Score { broken: number; crossings: number; bends: number; length: number }

// Wire counts from the finished drawing.
export function wireScore(svg: string): Omit<Score, "broken"> {
  const seg = [...svg.matchAll(/<path class="w" d="M(\S+) (\S+?)L(\S+) (\S+?)"/g)]
    .map((m) => ({ ax: +m[1]!, ay: +m[2]!, bx: +m[3]!, by: +m[4]! })).filter((s) => s.ax !== s.bx || s.ay !== s.by);
  const between = (v: number, a: number, b: number) => (v - a) * (v - b) < 0;
  const upright = seg.filter((s) => s.ax === s.bx);
  const crossings = new Set(seg.filter((s) => s.ay === s.by).flatMap((h) =>
    upright.filter((v) => between(v.ax, h.ax, h.bx) && between(h.ay, v.ay, v.by)).map((v) => `${v.ax} ${h.ay}`))).size;
  const ways = new Map<string, Set<string>>();
  for (const s of seg) for (const [x, y, ox, oy] of [[s.ax, s.ay, s.bx, s.by], [s.bx, s.by, s.ax, s.ay]] as const)
    ways.set(`${x} ${y}`, (ways.get(`${x} ${y}`) ?? new Set()).add(x === ox ? (oy > y ? "S" : "N") : ox > x ? "E" : "W"));
  const bends = [...ways.values()].filter((w) => w.size === 2 && !(w.has("E") && w.has("W")) && !(w.has("N") && w.has("S"))).length;
  return { crossings, bends, length: seg.reduce((sum, s) => sum + Math.abs(s.ax - s.bx) + Math.abs(s.ay - s.by), 0) };
}

interface Seen { part: Part; top?: string; bottom?: string; at: Record<string, { x: number; y: number }> }
// For every part: where its pins are, and which pins point up and down.
function look(c: Circuit, d: Drawing): Map<string, Seen> {
  return new Map(c.parts.map((part) => {
    const at = d.parts.find((b) => b.ref === part.ref)!.pins, spot = d.spots!.get(part.ref)!;
    const pins = pinsOf(part);
    const seen: Seen = { part, at };
    if (pins.length === 2 || isTransistor(part.type)) {
      // A transistor's column pins are the two that are not its control pin.
      const ends = isTransistor(part.type) ? pins.filter((k) => at[k]!.x !== spot.x - 30) : pins;
      const [a, b] = [...ends].sort((p, q) => at[p]!.y - at[q]!.y);
      if (a && b && at[a]!.y !== at[b]!.y && (isTransistor(part.type) || at[a]!.x === at[b]!.x)) (seen.top = a), (seen.bottom = b);
    }
    return [part.ref, seen];
  }));
}

interface Pair { net: string; above: Seen; below: Seen }
// Parts that ought to stand one under the other.
function pairs(c: Circuit, seen: Map<string, Seen>, rail: (board: string, net: string) => boolean): Pair[] {
  return c.nets.filter((n) => !isGround(n.name) && !rail(n.board, n.name)).flatMap((n) => {
    const on = (end: "top" | "bottom") => {
      const all = n.pins.flatMap((key) => {
        const [ref, pin] = [key.slice(0, key.indexOf(".")), key.slice(key.indexOf(".") + 1)];
        const s = seen.get(ref);
        return s && s[end] === pin ? [s] : [];
      });
      const direct = all.filter((s) => s.part.type !== "capacitor"); // what direct current flows through
      const chosen = direct.length ? direct : all;
      return chosen.length === 1 ? chosen[0] : undefined;
    };
    const above = on("bottom"), below = on("top");
    return above && below && above !== below ? [{ net: n.name, above, below }] : [];
  });
}
const offset = (p: Pair) => p.below.at[p.below.top!]!.x - p.above.at[p.above.bottom!]!.x;

// The ways to line up one broken pair: move the lower column to the upper, or the upper to the lower.
function columnMoves(c: Circuit, seen: Map<string, Seen>, all: Pair[], pair: Pair, spots: Spots): Spots[] {
  const column = (from: Seen) => {
    const found = new Set([from]);
    for (const s of found) for (const p of all) if (offset(p) === 0) {
      if (p.above === s) found.add(p.below);
      if (p.below === s) found.add(p.above);
    }
    return [...found].map((s) => s.part.ref);
  };
  const dx = offset(pair);
  return [[pair.below, -dx], [pair.above, dx]].flatMap(([from, by]) => {
    const moved = new Map([...spots].map(([ref, s]) => [ref, { ...s }]));
    const refs = column(from as Seen);
    for (const ref of refs) moved.get(ref)!.x += by as number;
    // Whatever else stands upright on the joined net, where the column now is, steps to one side.
    const x = pair.above.at[pair.above.bottom!]!.x + ((from as Seen) === pair.above ? dx : 0);
    const beside = c.nets.find((n) => n.name === pair.net)!.pins.map((key) => seen.get(key.slice(0, key.indexOf(".")))!)
      .filter((s) => s && s !== pair.above && s !== pair.below && s.top && !refs.includes(s.part.ref) && !isTransistor(s.part.type))
      .filter((s) => Math.abs(s.at[s.top!]!.x - x) < 60)
      .sort((a, b) => natural(a.part.ref, b.part.ref));
    if (!beside.length) return [moved];
    return [80, -80].map((step) => {
      const aside = new Map([...moved].map(([ref, s]) => [ref, { ...s }]));
      beside.forEach((s, i) => (aside.get(s.part.ref)!.x += x + step * (i + 1) - s.at[s.top!]!.x));
      return aside;
    });
  });
}

// A flat part takes the height of a transistor pin on one of its nets.
function heightMoves(c: Circuit, seen: Map<string, Seen>, spots: Spots): Spots[] {
  return [...seen.values()].flatMap((s) => {
    const pins = pinsOf(s.part);
    if (pins.length !== 2 || s.at[pins[0]!]!.y !== s.at[pins[1]!]!.y) return [];
    const heights = new Set(pins.flatMap((k) => c.nets.find((n) => n.pins.includes(`${s.part.ref}.${k}`))?.pins ?? [])
      .flatMap((key) => {
        const other = seen.get(key.slice(0, key.indexOf(".")));
        const pin = key.slice(key.indexOf(".") + 1);
        return other && isTransistor(other.part.type) && (pin === other.top || pin === other.bottom) ? [other.at[pin]!.y] : [];
      }));
    return [...heights].filter((y) => y !== s.at[pins[0]!]!.y).map((y) => {
      const moved = new Map([...spots].map(([ref, q]) => [ref, { ...q }]));
      moved.get(s.part.ref)!.y += y - s.at[pins[0]!]!.y;
      return moved;
    });
  });
}

const better = (a: Score, b: Score) => {
  for (const k of ["broken", "crossings", "bends", "length"] as const) if (a[k] !== b[k]) return a[k] < b[k];
  return false;
};

// start: a drawing with spots. wire: draws with parts at these spots, or null if that does not work.
// The result never has more crossings or bends than the start.
export async function tidy(
  c: Circuit, start: Drawing, wire: (spots: Spots) => Promise<Drawing | null>, rail: (board: string, net: string) => boolean,
): Promise<Drawing> {
  const measure = (d: Drawing) => {
    const seen = look(c, d), all = pairs(c, seen, rail);
    return { seen, all, score: { broken: all.filter((p) => offset(p) !== 0).length, ...wireScore(d.svg) } };
  };
  let d = start, now = measure(d), best = start, bestScore = now.score;
  const limit = now.score;
  for (let round = 0; round < 12; round++) {
    const tries = [
      ...now.all.filter((p) => offset(p) !== 0).flatMap((p) => columnMoves(c, now.seen, now.all, p, d.spots!)),
      ...heightMoves(c, now.seen, d.spots!),
    ];
    let next: { d: Drawing; m: ReturnType<typeof measure> } | undefined;
    for (const spots of tries) {
      const attempt = await wire(spots);
      if (!attempt) continue;
      const m = measure(attempt);
      // A column may cost a bend or two for a moment; the next move usually wins it back.
      if (m.score.crossings > limit.crossings || m.score.bends > limit.bends + 2) continue;
      if (better(m.score, next?.m.score ?? now.score)) next = { d: attempt, m };
      // A move that joins a column and costs nothing is taken at once: trying the rest only takes time.
      if (m.score.broken < now.score.broken && m.score.crossings <= now.score.crossings && m.score.bends <= now.score.bends) break;
    }
    if (!next) break;
    (d = next.d), (now = next.m);
    if (now.score.bends <= limit.bends && better(now.score, bestScore)) (best = d), (bestScore = now.score);
  }
  return best;
}
