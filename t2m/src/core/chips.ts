// Placing for switching-regulator chips (a pin called SW, LX or FB), the way a data sheet draws them.
// Each chip gets its own block: the parts from its switch pin to the output run to the right, the feedback
// path runs back underneath, connectors stand at the far right, and parts wired only to supply and ground
// stand in a row of their own. Decided by connections and pin roles, never by part names or values.
// Only places parts; route.ts draws the wires. Returns null for any circuit it does not understand.
// The idea of one block per chip is from tscircuit/matchpack (MIT), see RESEARCH.md; no code is taken.
import { isGround, natural, pinsOf } from "./model.ts";
import type { Part } from "./model.ts";
import type { Spot } from "./stage.ts";

const SWITCH = /^(SW|LX)\d*$/i, FEEDBACK = /^V?FB$/i, OUTPUT = /^(V?OUT(PUT)?)\d*$/i;
const GROUND = /^([ADP]?GND|VSS|VEE|V-|COM)$/i, TOP = /^([AD]?V(CC|DD)|V\+|VBAT)$/i;
const STEP = 180, BAND = 470, HANG = 65, BACK = 200, FIRST = 140;

interface Link { part: Part; a: string; b: string; pa: string; pb: string }

// flip: a pot in a feedback path is turned over. The caller tries both and keeps the one that reads better.
export interface Variant { flip: boolean }
export const VARIANTS: Variant[] = [{ flip: false }, { flip: true }];

export function chips(parts: Part[], net: (p: Part, pin: string) => string | undefined, flag: (n: string | undefined) => boolean, how: Variant): Map<string, Spot> | null {
  const named = (p: Part, re: RegExp) => pinsOf(p).filter((k) => re.test(p.pinTable![k]!));
  const main = parts.filter((p) => p.type === "ic").sort((a, b) => natural(a.ref, b.ref));
  if (!main.length || !main.every((p) => named(p, SWITCH).length || named(p, FEEDBACK).length)) return null;

  const spots = new Map<string, Spot>(), corner: Part[] = [], shunts: { part: Part; net: string }[] = [], links: Link[] = [], connectors: Part[] = [];
  for (const p of parts) {
    if (p.type === "ic") continue;
    if (p.type === "connector") { connectors.push(p); continue; }
    if (p.type === "potentiometer") {
      // A pot is a step between the two signal nets it joins, or hangs from its one signal net.
      const signals = [...new Set(pinsOf(p).map((k) => net(p, k)).filter((n) => !flag(n)))] as string[];
      const pin = (n: string) => pinsOf(p).find((k) => net(p, k) === n)!;
      if (signals.length === 1) shunts.push({ part: p, net: signals[0]! });
      else if (signals.length === 2) links.push({ part: p, a: signals[0]!, b: signals[1]!, pa: pin(signals[0]!), pb: pin(signals[1]!) });
      else return null;
      continue;
    }
    if (pinsOf(p).length !== 2) return null;
    const [k, l] = pinsOf(p) as [string, string], a = net(p, k), b = net(p, l);
    if (flag(a) && flag(b)) corner.push(p);
    else if (flag(a) || flag(b)) shunts.push({ part: p, net: (flag(a) ? b : a)! });
    else if (a === b) return null;
    else links.push({ part: p, a: a!, b: b!, pa: k, pb: l });
  }

  const used = new Set<Link>(), far = (l: Link, n: string) => (l.a === n ? l.b : l.a);
  // The shortest chain of series parts from one net to a net that will do.
  const path = (from: string, done: (n: string) => boolean, avoid: Set<string>): Link[] | undefined => {
    const queue = [{ at: from, way: [] as Link[] }], seen = new Set([from]);
    while (queue.length) {
      const { at, way } = queue.shift()!;
      if (way.length && done(at)) return way;
      for (const l of links) {
        if (used.has(l) || (l.a !== at && l.b !== at)) continue;
        const next = far(l, at);
        if (seen.has(next) || avoid.has(next)) continue;
        seen.add(next), queue.push({ at: next, way: [...way, l] });
      }
    }
    return undefined;
  };
  const outlets = new Set(connectors.flatMap((p) => pinsOf(p).map((k) => net(p, k))).filter((n): n is string => !flag(n)));
  let widest = 0;
  main.forEach((chip, band) => {
    const y = band * BAND;
    const ground = named(chip, GROUND), top = named(chip, TOP), sw = named(chip, SWITCH), fb = named(chip, FEEDBACK);
    // The switching pin goes on top. A chip without one (some bucks) switches from the pin it calls OUT.
    const out = named(chip, OUTPUT), right = sw.length ? [...sw, ...fb, ...out] : [...out, ...fb];
    const left = pinsOf(chip).filter((k) => ![...ground, ...top, ...right].includes(k));
    const pins: NonNullable<Spot["pins"]> = {};
    const half = 60, rows = Math.max(left.length, right.length);
    const height = (i: number) => (i === 0 ? -30 : -30 + 70 * i);
    right.forEach((k, i) => (pins[k] = { x: half + 15, y: height(i), side: "EAST" }));
    left.forEach((k, i) => (pins[k] = { x: -half - 15, y: -30 + 40 * i, side: "WEST" }));
    top.forEach((k, i) => (pins[k] = { x: -30 + 60 * i, y: -75, side: "NORTH" }));
    ground.forEach((k, i) => (pins[k] = { x: -30 + 60 * i, y: Math.max(0, height(rows - 1), -30 + 40 * (left.length - 1)) + 45, side: "SOUTH" }));
    spots.set(chip.ref, { x: 0, y, pins });

    const feedback = new Set(fb.map((k) => net(chip, k)).filter((n): n is string => !flag(n)));
    const start = [...sw, ...out].map((k) => net(chip, k)).find((n) => !flag(n));
    // Forward: from the switch pin to where the output leaves, not through the feedback pin's net.
    const ends = (n: string) => outlets.has(n) || links.some((l) => !used.has(l) && (l.a === n || l.b === n) && feedback.has(far(l, n)));
    const forward = start === undefined ? [] : path(start, ends, feedback) ?? [];
    const row: string[] = start === undefined ? [] : [start];
    forward.forEach((l, i) => {
      const from = row[i]!;
      used.add(l), row.push(far(l, from));
      spots.set(l.part.ref, { x: FIRST + STEP / 2 + i * STEP, y: y - 30, left: l.a === from ? l.pa : l.pb });
    });
    const end = FIRST + forward.length * STEP;
    // Back: from the output (or any net of the row) to the feedback pin, underneath.
    const backward: { l: Link; from: string }[] = [];
    for (const n of feedback) {
      for (let i = row.length - 1; i >= 0; i--) {
        const way = path(row[i]!, (m) => m === n, new Set(row));
        if (!way) continue;
        let at = row[i]!;
        for (const l of way) used.add(l), backward.push({ l, from: at }), (at = far(l, at));
        break;
      }
    }
    const span = Math.max(end, FIRST + backward.length * STEP) - FIRST;
    const under = new Map<string, number>(); // net -> x on the feedback row
    backward.forEach(({ l, from }, i) => {
      const x = FIRST + Math.round((span * (backward.length - i - 0.5)) / backward.length / 5) * 5;
      // from is the side nearer the output: it goes on the right.
      const turn = how.flip && l.part.type === "potentiometer" ? { turn: 180 as const } : {};
      spots.set(l.part.ref, { x, y: y + BACK, left: l.a === from ? l.pb : l.pa, ...turn });
      under.set(far(l, from), x - Math.round(span / backward.length / 10) * 5);
    });
    // Parts to supply or ground hang where their net runs.
    const hung = new Map<string, number>();
    for (const s of shunts) {
      if (spots.has(s.part.ref)) continue;
      const i = row.indexOf(s.net), low = under.get(s.net);
      if (i < 0 && low === undefined) continue;
      const k = hung.get(s.net) ?? 0;
      hung.set(s.net, k + 1);
      // A pot has its own words on the left, so it stands a little further along.
      const pot = s.part.type === "potentiometer" ? 30 : 0;
      const up = pinsOf(s.part).some((p) => { const other = net(s.part, p); return other !== s.net && other !== undefined && !isGround(other) && !other.startsWith("-"); });
      if (i >= 0) spots.set(s.part.ref, { x: FIRST + i * STEP + k * 90 + pot, y: y - 30 + (up ? -HANG : HANG) });
      else spots.set(s.part.ref, { x: low! + k * 100 + pot, y: y + BACK + HANG });
    }
    widest = Math.max(widest, FIRST + span);
  });

  // Supply sources and the capacitors across them: a row at the top left.
  const source = (p: Part) => Number(p.type !== "vsource" && p.type !== "isource");
  corner.sort((a, b) => source(a) - source(b) || natural(a.ref, b.ref)).forEach((p, i) => spots.set(p.ref, { x: -200 - (corner.length - 1 - i) * 100, y: -30 }));
  connectors.sort((a, b) => natural(a.ref, b.ref)).forEach((p, i) =>
    spots.set(p.ref, { x: widest + 220, y: Math.round(((main.length - 1) * BAND) / 2) + i * 200, pins: {} }));
  return parts.every((p) => spots.has(p.ref)) ? spots : null;
}
