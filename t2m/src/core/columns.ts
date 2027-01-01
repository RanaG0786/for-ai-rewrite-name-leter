// A placement pattern: series strings that stand between one top net and ground, drawn as upright
// columns. With one part between the middle points of two columns this is the usual picture of a bridge.
// This only finds the shape. draw.ts draws it, and the drawing is read back and checked like any other.
import { PART_TYPES, isGround, natural, pinsOf } from "./model.ts";
import type { Part } from "./model.ts";

// near: which of the two pins is on top.
export interface Step { part: Part; near: number }
export interface Columns {
  top: string;
  sources: Step[];
  strings: Step[][];
  cross?: { part: Part; left: number }; // left: which pin goes to the left column
}

// netOf gives the net of "REF.pin"; isRail says the net is a named supply.
export function findColumns(parts: Part[], netOf: (key: string) => string | undefined, isRail: (net: string) => boolean): Columns | null {
  if (parts.some((p) => p.type === "connector" || p.type === "ic" || PART_TYPES[p.type].pins.length !== 2)) return null;
  const nets = new Map<Part, [string, string]>();
  for (const p of parts) {
    const [a, b] = pinsOf(p).map((k) => netOf(`${p.ref}.${k}`));
    if (a === undefined || b === undefined || a === b) return null;
    nets.set(p, [a, b]);
  }
  const ends = (p: Part) => nets.get(p)!;
  const other = (p: Part, net: string) => ends(p)[ends(p)[0] === net ? 1 : 0];
  const on = (net: string) => parts.filter((p) => ends(p).includes(net));
  const isSource = (p: Part) => p.type === "vsource" || p.type === "isource";
  const step = (part: Part, upper: string): Step => ({ part, near: ends(part)[0] === upper ? 0 : 1 });

  const tops = [...new Set(parts.flatMap(ends))].filter((n) => !isGround(n)).sort(natural);
  for (const top of tops) {
    const sources = on(top).filter((p) => isSource(p) && isGround(other(p, top)));
    if (!sources.length && !isRail(top)) continue;
    const used = new Set<Part>(sources);
    const strings: Step[][] = [], middles: string[][] = [];
    const crosses: Part[] = [];
    let good = true;
    for (const first of on(top).filter((p) => !used.has(p)).sort((a, b) => natural(a.ref, b.ref))) {
      const chain: Step[] = [], seen: string[] = [];
      let part = first, upper = top;
      for (;;) {
        if (used.has(part) || isSource(part) || chain.length === 3) { good = false; break; }
        used.add(part);
        chain.push(step(part, upper));
        const node = other(part, upper);
        if (isGround(node)) break;
        seen.push(node);
        const rest = on(node).filter((p) => p !== part);
        const down = rest.filter((p) => isGround(other(p, node)));
        const next = rest.length === 1 ? rest[0] : down.length === 1 ? down[0] : undefined;
        if (!next || node === top) { good = false; break; }
        crosses.push(...rest.filter((p) => p !== next));
        (part = next), (upper = node);
      }
      if (!good) break;
      strings.push(chain);
      middles.push(seen);
    }
    if (!good || !strings.length) continue;
    const between = [...new Set(crosses)];
    if (parts.some((p) => !used.has(p) && !between.includes(p))) continue;
    if (!between.length) {
      // Without a bridge part, only a string hanging from a named supply is clearer upright.
      if (isRail(top) && strings.some((s) => s.length > 1)) return { top, sources: sources.map((p) => step(p, top)), strings };
      continue;
    }
    const part = between[0]!;
    if (between.length !== 1 || used.has(part) || isSource(part) || strings.length !== 2 || strings.some((s) => s.length !== 2)) continue;
    const left = ends(part).indexOf(middles[0]![0]!);
    if (left < 0 || other(part, middles[0]![0]!) !== middles[1]![0]) continue;
    return { top, sources: sources.map((p) => step(p, top)), strings, cross: { part, left } };
  }
  return null;
}
