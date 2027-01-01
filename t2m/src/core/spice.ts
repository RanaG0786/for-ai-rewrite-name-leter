// SPICE netlist, generated from the circuit only.
import { PART_TYPES, isGround, natural } from "./model.ts";
import type { Circuit } from "./model.ts";
import { toSpice } from "./units.ts";

export interface Deck {
  lines: string[];
  node: Record<string, string>; // "board/net" -> SPICE node
  name: Record<string, string>; // part ref -> SPICE element name
  blocked: string[]; // reasons it cannot be run
}

export const netKey = (board: string, net: string): string => `${board}/${net}`;

// Nets joined by mated connector pins are one electrical node.
function joinNets(c: Circuit): (key: string) => string {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    const p = parent.get(k);
    return p === undefined ? k : find(p);
  };
  const netOf = new Map(c.nets.flatMap((n) => n.pins.map((pin) => [pin, netKey(n.board, n.name)])));
  for (const j of c.parts) {
    if (!j.mate) continue;
    for (let pin = 1; pin <= (j.pinCount ?? 0); pin++) {
      const a = netOf.get(`${j.ref}.${pin}`), b = netOf.get(`${j.mate}.${pin}`);
      if (a && b && find(a) !== find(b)) parent.set(find(b), find(a));
    }
  }
  return find;
}

export function makeDeck(c: Circuit): Deck {
  const find = joinNets(c);
  const blocked: string[] = [];
  const grounds = new Set(c.nets.filter((n) => isGround(n.name)).map((n) => find(netKey(n.board, n.name))));
  if (grounds.size === 0) blocked.push('there is no ground: name one net "GND"');
  if (grounds.size > 1) blocked.push("the grounds of the boards are not joined through connectors");

  const node: Record<string, string> = {};
  const numbered = new Map<string, string>();
  let next = 1;
  for (const n of c.nets) {
    const root = find(netKey(n.board, n.name));
    if (!numbered.has(root)) numbered.set(root, grounds.has(root) ? "0" : `n${next++}`);
    node[netKey(n.board, n.name)] = numbered.get(root)!;
  }
  const pinNode = new Map(c.nets.flatMap((n) => n.pins.map((p) => [p, node[netKey(n.board, n.name)]!])));
  c.noConnect.forEach((pin, i) => pinNode.set(pin, `nc${i + 1}`));

  const lines = [`* ${c.meta.title} rev ${c.meta.rev}`];
  for (const [key, id] of Object.entries(node).sort(([a], [b]) => natural(a, b))) lines.push(`* ${id} = ${key}`);
  const name: Record<string, string> = {};
  const taken = new Set<string>();
  for (const part of c.parts) {
    if (part.type === "connector") {
      lines.push(`* ${part.ref}: connector${part.mate ? `, mates ${part.mate}` : ""}`);
      continue;
    }
    const letter = PART_TYPES[part.type].letter;
    const element = part.ref.toUpperCase().startsWith(letter) ? part.ref : `${letter}_${part.ref}`;
    if (taken.has(element.toUpperCase())) blocked.push(`two parts would both be called ${element} in SPICE`);
    taken.add(element.toUpperCase());
    name[part.ref] = element;
    const [a, b] = PART_TYPES[part.type].pins.map((p) => pinNode.get(`${part.ref}.${p}`));
    if (part.value === null) {
      lines.push(`* ${element} ${a} ${b} UNKNOWN value`);
      blocked.push(`the value of ${part.ref} is UNKNOWN`);
    } else if (part.type === "vsource" || part.type === "isource") {
      lines.push(`${element} ${a} ${b} DC ${toSpice(part.value)}${part.acV ? ` AC ${toSpice(part.acV)}` : ""}`);
    } else lines.push(`${element} ${a} ${b} ${toSpice(part.value)}`);
  }
  return { lines, node, name, blocked };
}

export const withAnalysis = (deck: Deck, analysis: string): string =>
  [...deck.lines, analysis, ".end", ""].join("\n");
