// SPICE netlist, generated from the circuit only.
import { PART_TYPES, isGround, isSemiconductor, isTransistor, natural, pinsOf } from "./model.ts";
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

// Textbook models. They are not any real part, and results made with them say so.
const GENERIC: Record<string, string> = {
  diode: "D(IS=2.52n N=1.752 RS=0.568)",
  led: "D(IS=1e-18 N=2 RS=2)",
  npn: "NPN(IS=1e-14 BF=100 VAF=100)",
  pnp: "PNP(IS=1e-14 BF=100 VAF=100)",
  nmos: "NMOS(LEVEL=1 VTO=2 KP=0.2)",
  pmos: "PMOS(LEVEL=1 VTO=-2 KP=0.1)",
};
// SPICE wants collector base emitter, and drain gate source bulk.
const ORDER: Record<string, string[]> = { npn: ["C", "B", "E"], pnp: ["C", "B", "E"], nmos: ["D", "G", "S", "S"], pmos: ["D", "G", "S", "S"] };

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
    const at = (pin: string) => pinNode.get(`${part.ref}.${pin}`)!;
    if (part.type === "opamp") {
      // Textbook op-amp: very high gain, output stays between the supply pins, no current into the inputs.
      const mid = `(v(${at("v+")})+v(${at("v-")}))/2`, half = `(v(${at("v+")})-v(${at("v-")}))/2`;
      const line = `${element} ${at("out")} 0 V=max(v(${at("v-")}),min(v(${at("v+")}),${mid}+1e5*(v(${at("in+")})-v(${at("in-")}))))`;
      if (part.generic) lines.push(line);
      else blocked.push(`no model for ${part.ref} (${part.device}): add "model": "generic" to try a textbook op-amp`);
    } else if (part.type === "switch") {
      lines.push(`${element} ${a} ${b} ${part.state === "closed" ? "10m" : "1G"}`);
    } else if (part.type === "fuse") {
      lines.push(`${element} ${a} ${b} 10m`); // an intact fuse; it does not blow in the simulator
    } else if (part.type === "potentiometer" && part.value !== null) {
      const ohms = (share: number) => toSpice(Math.max(1e-3, part.value! * share));
      lines.push(`${element}_a ${at("1")} ${at("2")} ${ohms(part.position!)}`, `${element}_b ${at("2")} ${at("3")} ${ohms(1 - part.position!)}`);
    } else if (part.type === "ic") {
      lines.push(`* ${element} ${pinsOf(part).map((p) => pinNode.get(`${part.ref}.${p}`)).join(" ")} ${part.device} (no model)`);
      blocked.push(`no model for ${part.ref} (${part.device}): ICs cannot be simulated yet`);
    } else if (isSemiconductor(part.type)) {
      const nodes = (ORDER[part.type] ?? ["A", "K"]).map((p) => pinNode.get(`${part.ref}.${p}`)).join(" ");
      const missing = !part.generic ? `no model for ${part.ref} (${part.device}): add "model": "generic" to try a textbook ${part.type}`
        : part.type === "zener" && part.zenerV === undefined ? `${part.ref} needs zener_V, its breakdown voltage` : null;
      if (missing) {
        lines.push(`* ${element} ${nodes} ${part.device} (no model)`);
        blocked.push(missing);
      } else {
        const model = part.type === "zener" ? `D(IS=1n BV=${toSpice(part.zenerV!)} IBV=5m)` : GENERIC[part.type]!;
        lines.push(`.model GEN_${element} ${model}`, `${element} ${nodes} GEN_${element}`);
      }
    } else if (part.value === null) {
      lines.push(`* ${element} ${a} ${b} UNKNOWN value`);
      blocked.push(`the value of ${part.ref} is UNKNOWN`);
    } else if (part.type === "vsource" || part.type === "isource") {
      lines.push(`${element} ${a} ${b} DC ${toSpice(part.value)}${part.acV ? ` AC ${toSpice(part.acV)}` : ""}`);
    } else lines.push(`${element} ${a} ${b} ${toSpice(part.value)}`);
  }
  // An IC has unknown paths inside, so loop and DC-path checks would only guess.
  if (!c.parts.some((p) => p.type === "ic")) blocked.push(...circuitProblems(c, pinNode, new Set(Object.values(node))));
  return { lines, node, name, blocked };
}

// Circuits that have no single DC answer. The simulator may print a number for them anyway.
function circuitProblems(c: Circuit, pinNode: Map<string, string>, netNodes: Set<string>): string[] {
  const groups = () => {
    const parent = new Map<string, string>();
    const find = (k: string): string => {
      const p = parent.get(k);
      return p === undefined ? k : find(p);
    };
    // false when a and b were already joined
    const join = (a: string, b: string) => find(a) !== find(b) && !!parent.set(find(a), find(b));
    return { find, join };
  };
  const paths = groups(), fixed = groups();
  const problems: string[] = [];
  for (const part of c.parts) {
    if (part.type === "connector" || part.type === "capacitor" || part.type === "isource") continue;
    const node = (p: string) => pinNode.get(`${part.ref}.${p}`)!;
    if (part.type === "opamp") { // the output is a voltage source; the inputs pass no DC
      paths.join(node("out"), "0");
      continue;
    }
    if (part.type === "switch" && part.state === "open") continue;
    if (part.type === "potentiometer") paths.join(node("2"), node("3"));
    if (isTransistor(part.type)) { // a MOSFET gate passes no DC
      if (part.type === "npn" || part.type === "pnp") { paths.join(node("C"), node("E")); paths.join(node("B"), node("E")); }
      else paths.join(node("D"), node("S"));
      continue;
    }
    const [a, b] = PART_TYPES[part.type].pins.map(node);
    paths.join(a!, b!);
    if ((part.type === "vsource" || part.type === "inductor") && !fixed.join(a!, b!))
      problems.push(`${part.ref} closes a loop with no resistance: it is shorted, or fights another source or coil`);
  }
  for (const id of netNodes)
    if (netNodes.has("0") && paths.find(id) !== paths.find("0")) {
      const net = c.nets.find((n) => n.pins.some((p) => pinNode.get(p) === id))!;
      problems.push(`net "${net.name}" has no DC path to ground (capacitors and current sources do not give one)`);
    }
  return problems;
}

export const withAnalysis = (deck: Deck, analysis: string): string =>
  [...deck.lines, analysis, ".end", ""].join("\n");
