// Placing for op-amp circuits, the way they are drawn by hand: the signal runs straight from the input into
// the op-amp, feedback sits next to it, and every other path from one point to another gets its own straight
// row above or below. Only places parts; route.ts draws the wires. Returns null for other kinds of circuit.
import { isGround, natural, pinsOf } from "./model.ts";
import type { Part } from "./model.ts";

// How a part is to be turned. left/top name the pin on that side.
export interface Hint {
  plusTop?: boolean; left?: string; top?: string; wiperUp?: boolean;
  turn?: 90 | 180 | 270; // turned by the user
  pins?: Record<string, { x: number; y: number; side: "WEST" | "EAST" | "NORTH" | "SOUTH" }>; // a chip's pins, from its centre
}
export interface Spot extends Hint { x: number; y: number }

const SLOT = 130, ROW = 110;
const TWO = new Set(["resistor", "capacitor", "inductor", "diode", "led", "zener", "switch", "fuse", "vsource", "isource"]);

interface Link { part: Part; a: string; b: string; pa: string; pb: string } // a series part between two nets

export function stage(parts: Part[], net: (p: Part, pin: string) => string | undefined, flag: (n: string | undefined) => boolean): Map<string, Spot> | null {
  const amps = parts.filter((p) => p.type === "opamp").sort((a, b) => natural(a.ref, b.ref));
  if (!amps.length || parts.some((p) => p.type !== "opamp" && p.type !== "potentiometer" && !TWO.has(p.type))) return null;

  const spots = new Map<string, Spot>(), corner: Part[] = [], shunts: { part: Part; net: string }[] = [], links: Link[] = [];
  const source = (p: Part) => p.type === "vsource" || p.type === "isource";
  for (const p of parts) {
    if (p.type === "opamp") continue;
    if (p.type === "potentiometer") {
      const ends = ["1", "3"].filter((k) => !flag(net(p, k)));
      if (ends.length === 2) links.push({ part: p, a: net(p, "1")!, b: net(p, "3")!, pa: "1", pb: "3" });
      else if (ends.length === 1 && !flag(net(p, "2"))) links.push({ part: p, a: net(p, ends[0]!)!, b: net(p, "2")!, pa: ends[0]!, pb: "2" });
      else return null;
      continue;
    }
    const [k, l] = pinsOf(p) as [string, string], a = net(p, k), b = net(p, l);
    if (flag(a) && flag(b)) corner.push(p);
    else if (flag(a) || flag(b)) shunts.push({ part: p, net: (flag(a) ? b : a)! });
    else if (source(p) || a === b) return null;
    else links.push({ part: p, a: a!, b: b!, pa: k, pb: l });
  }

  // The main row: from the input, through each op-amp in turn.
  const used = new Set<Link>(), xOf = new Map<string, number>(), rowOf = new Map<string, number>();
  const placed: Spot[] = [], seats = new Map<string, Spot>(); // op-amp ref -> spot
  const put = (ref: string, spot: Spot) => (spots.set(ref, spot), placed.push(spot), spot);
  const inputs = shunts.filter((s) => source(s.part)).sort((a, b) => natural(a.part.ref, b.part.ref));
  const signalPin = new Map<string, "in+" | "in-">();
  let from = inputs[0]?.net, cursor = 0, row = 0;
  const waiting = new Set(amps);
  while (waiting.size) {
    // Shortest chain of series parts from here to an input of an op-amp not yet placed.
    const back = new Map<string, Link | null>();
    const start = from ?? net([...waiting][0]!, "in-") ?? "";
    const queue = [start];
    back.set(start, null);
    let goal: { amp: Part; pin: "in+" | "in-"; at: string } | undefined;
    while (queue.length && !goal) {
      const here = queue.shift()!;
      for (const amp of waiting) for (const pin of ["in-", "in+"] as const) if (!goal && net(amp, pin) === here && !flag(here) && here !== net(amp, "out")) goal = { amp, pin, at: here };
      for (const l of links) {
        const next = l.a === here ? l.b : l.b === here && l.part.type !== "potentiometer" ? l.a : undefined;
        if (next !== undefined && !back.has(next) && !used.has(l)) back.set(next, l), queue.push(next);
      }
    }
    if (!goal) { // not fed by the signal so far: start again at one of its own inputs
      const amp = [...waiting][0]!, pin = (["in-", "in+"] as const).find((k) => !flag(net(amp, k)) && net(amp, k) !== net(amp, "out"));
      if (!pin) return null;
      goal = { amp, pin, at: net(amp, pin)! };
      back.clear();
    }
    const path: { link: Link; into: string }[] = [];
    for (let at = goal.at, l = back.get(at); l; l = back.get(at)) {
      path.unshift({ link: l, into: at });
      at = l.a === at ? l.b : l.a;
    }
    let here = path.length ? (path[0]!.link.a === path[0]!.into ? path[0]!.link.b : path[0]!.link.a) : goal.at;
    xOf.set(here, cursor + (path.length ? 20 : 0)), rowOf.set(here, row);
    for (const { link, into } of path) {
      const standing = link.part.type === "potentiometer" && link.pb === "2";
      cursor += SLOT;
      const leftPin = link.a === into ? link.pb : link.pa;
      put(link.part.ref, standing ? { x: cursor - 20, y: row } : { x: cursor, y: row, left: leftPin });
      used.add(link);
      xOf.set(into, cursor + SLOT / 2), rowOf.set(into, row);
      here = into;
    }
    cursor += SLOT + (path.length ? 20 : 0);
    const plusTop = goal.pin === "in+";
    seats.set(goal.amp.ref, put(goal.amp.ref, { x: cursor, y: row + 15, plusTop }));
    signalPin.set(goal.amp.ref, goal.pin);
    row += 15;
    const out = net(goal.amp, "out");
    if (out !== undefined && !flag(out) && !xOf.has(out)) xOf.set(out, cursor + 80), rowOf.set(out, row);
    from = out;
    cursor += 100;
    waiting.delete(goal.amp);
  }

  // The other input of each op-amp, if it is not on the main row, hangs just left of the op-amp.
  for (const amp of amps) {
    const other = signalPin.get(amp.ref) === "in+" ? "in-" : "in+", n = net(amp, other), seat = seats.get(amp.ref)!;
    if (n !== undefined && !flag(n) && !xOf.has(n)) xOf.set(n, seat.x - 105), rowOf.set(n, seat.y + 15);
  }

  // Parts in parallel count as one step; pick the potentiometer to sit in the row.
  const pair = (l: Link) => [l.a, l.b].sort().join("\n");
  const groups = new Map<string, Link[]>();
  for (const l of links) if (!used.has(l)) groups.set(pair(l), [...(groups.get(pair(l)) ?? []), l]);
  for (const g of groups.values()) g.sort((a, b) => Number(b.part.type === "potentiometer") - Number(a.part.type === "potentiometer") || natural(a.part.ref, b.part.ref));

  // Follow the remaining steps from one known net to another: each such walk is a row.
  const chains: { steps: Link[][]; nets: string[] }[] = [];
  const open = [...groups.values()];
  // Further inputs start at the left edge too; their row is chosen with the walk that reaches them.
  const further = new Set(inputs.map((s) => s.net).filter((n) => !xOf.has(n)));
  for (const n of further) xOf.set(n, xOf.get(inputs[0]!.net) ?? 0);
  const reached = new Set(xOf.keys());
  while (open.length) {
    // Prefer the walk that joins two known nets; the shortest one first.
    let best: { steps: Link[][]; nets: string[] } | undefined;
    for (const start of reached) {
      const queue = [{ nets: [start], steps: [] as Link[][] }];
      const seen = new Set([start]);
      while (queue.length) {
        const walk = queue.shift()!, here = walk.nets[walk.nets.length - 1]!;
        for (const g of open) {
          const l = g[0]!, next = l.a === here ? l.b : l.b === here ? l.a : undefined;
          if (next === undefined || walk.steps.includes(g)) continue;
          const longer = { nets: [...walk.nets, next], steps: [...walk.steps, g] };
          if (reached.has(next)) {
            if (next !== start && (!best || longer.steps.length < best.steps.length)) best = longer;
          } else if (!seen.has(next)) seen.add(next), queue.push(longer);
        }
      }
    }
    if (!best) { // a dead end: walk out from a known net as far as it goes
      const g = open.find((g) => reached.has(g[0]!.a) || reached.has(g[0]!.b)) ?? open[0]!;
      const first = reached.has(g[0]!.b) ? g[0]!.b : g[0]!.a;
      best = { nets: [first, first === g[0]!.a ? g[0]!.b : g[0]!.a], steps: [g] };
      for (let more = true; more;) {
        const here = best.nets[best.nets.length - 1]!;
        const n = open.find((h) => !best!.steps.includes(h) && (h[0]!.a === here || h[0]!.b === here));
        more = !!n;
        if (n) best.steps.push(n), best.nets.push(n[0]!.a === here ? n[0]!.b : n[0]!.a);
      }
    }
    chains.push(best);
    for (const g of best.steps) open.splice(open.indexOf(g), 1);
    for (const n of best.nets) reached.add(n);
  }

  // Rows: feedback next to its op-amp, on the side of the inverting input; other rows alternately above and below.
  const lowest = Math.max(0, ...shunts.filter((s) => !source(s.part)).map((s) => (rowOf.get(s.net) ?? 0) + 130));
  let above = Math.min(...placed.map((s) => s.y)) - ROW, below = Math.max(lowest + 60, row + ROW), upNext = true;
  chains.sort((a, b) => a.steps.length - b.steps.length || natural(a.steps[0]![0]!.part.ref, b.steps[0]![0]!.part.ref));
  const close = new Map<string, number>(); // next free feedback row of each op-amp side
  const feedback = (ends: string[]) => amps.find((p) => ends.includes(net(p, "out")!) && (ends.includes(net(p, "in-")!) || ends.includes(net(p, "in+")!)));
  chains.sort((a, b) => Number(!feedback([a.nets[0]!, a.nets[a.nets.length - 1]!])) - Number(!feedback([b.nets[0]!, b.nets[b.nets.length - 1]!])));
  for (const chain of chains) {
    let { steps, nets } = chain;
    const first = nets[0]!, last = nets[nets.length - 1]!;
    if (!xOf.has(first)) xOf.set(first, cursor), rowOf.set(first, row);
    if (xOf.has(last) && xOf.get(last)! < xOf.get(first)!) (steps = [...steps].reverse()), (nets = [...nets].reverse());
    const a = nets[0]!, b = nets[nets.length - 1]!, n = steps.length;
    const known = xOf.has(b);
    // Make room: push everything from the far end to the right until the row fits.
    const short = known ? n * SLOT - (xOf.get(b)! - xOf.get(a)!) : 0;
    if (short > 0) {
      const edge = (xOf.get(a)! + xOf.get(b)!) / 2;
      for (const s of placed) if (s.x > edge) s.x += short;
      for (const [k, x] of xOf) if (x > edge) xOf.set(k, x + short);
      cursor += short;
    }
    const xa = xOf.get(a)!, xb = known ? xOf.get(b)! : xa + n * SLOT;
    const amp = feedback([a, b]);
    const up = amp ? signalPin.get(amp.ref) === "in-" : upNext;
    if (!amp) upNext = !upNext;
    // Feedback stays close to its own op-amp; other rows go outside everything placed so far.
    const near = amp ? `${amp.ref} ${up}` : "";
    const y = amp ? close.get(near) ?? seats.get(amp.ref)!.y + (up ? -ROW : Math.max(ROW, lowest + 60 - row)) : up ? above : below;
    for (const n of [a, b]) if (further.has(n)) rowOf.set(n, y);
    let stacked = 0;
    steps.forEach((group, i) => {
      const x = Math.round((xa + ((i + 0.5) * (xb - xa)) / n) / 5) * 5;
      group.forEach((l, k) => {
        const leftPin = l.a === nets[i] ? l.pa : l.pb;
        if (l.part.type === "potentiometer" && l.pb === "2") put(l.part.ref, { x: x - 20, y: y + k * (up ? -80 : 80) });
        else put(l.part.ref, { x, y: y + k * (up ? -80 : 80), left: leftPin, wiperUp: !up });
        stacked = Math.max(stacked, k);
      });
      if (!xOf.has(nets[i + 1]!)) xOf.set(nets[i + 1]!, Math.round((x + (xb - xa) / n / 2) / 5) * 5), rowOf.set(nets[i + 1]!, y);
    });
    const next = y + (up ? -1 : 1) * (ROW + stacked * 80);
    if (amp) close.set(near, next);
    if (up) above = Math.min(above, next);
    else below = Math.max(below, next);
    cursor = Math.max(cursor, xb);
  }

  // The rows may have moved an op-amp; its other input stays right beside it.
  for (const amp of amps) {
    const other = signalPin.get(amp.ref) === "in+" ? "in-" : "in+", n = net(amp, other), seat = seats.get(amp.ref)!;
    if (n !== undefined && rowOf.get(n) === seat.y + 15) xOf.set(n, seat.x - 75);
  }

  // Parts to ground or supply hang from their net; sources that feed the input stand at the far left.
  const hung = new Map<string, number>();
  for (const { part, net: n } of shunts) {
    const k = hung.get(n) ?? 0;
    hung.set(n, k + 1);
    const up = !source(part) && pinsOf(part).some((p) => { const other = net(part, p); return other !== undefined && other !== n && !isGround(other) && !other.startsWith("-"); });
    
    const y = rowOf.get(n) ?? row;
    const potFirst = source(part) && links.some((l) => used.has(l) && l.part.type === "potentiometer" && l.pb === "2" && l.a === n);
    const x = source(part) ? (xOf.get(n) ?? 0) - (potFirst ? 190 : 140) - k * 160 : (xOf.get(n) ?? cursor) + k * 100;
    put(part.ref, { x, y: potFirst ? y : up ? y - 55 : y + 55 });
  }

  // Supply sources and other parts with no signal pin go in the top left corner.
  const top = Math.min(...placed.map((s) => s.y)) - 40, left = Math.min(...placed.map((s) => s.x));
  corner.sort((a, b) => natural(a.ref, b.ref)).forEach((p, i) => put(p.ref, { x: left + i * 130, y: top - 100 }));
  return spots;
}
