// Drawing engines from other projects (all MIT), offered so they can be compared with ours.
// They only get the parts and nets. Their drawings are not read back and checked like ours.
import { isGround, pinsOf, PART_TYPES, type Circuit, type Part } from "../core/model.ts";
import { toSpice, toText } from "../core/units.ts";

export const ENGINES = { ours: "Ours", netlistdraw: "NetlistDraw", netlistsvg: "netlistsvg", tscircuit: "tscircuit" } as const;
export type Engine = keyof typeof ENGINES;
export type OtherEngine = Exclude<Engine, "ours">;

const word = (s: string) => s.replace(/[^\w+-]/g, "_");
const valueOf = (p: Part, write: (v: number) => string): string => {
  const base = PART_TYPES[p.type].base;
  if (p.type === "zener") return p.zenerV === undefined ? "" : write(p.zenerV);
  if (base && p.value !== null) return write(p.value);
  return p.device && p.device !== "UNKNOWN" ? p.device : "";
};

// The net on a pin. Boards do not share nets, so with several boards the board is part of the name.
function netsOf(c: Circuit): (p: Part, pin: string) => string {
  const of = new Map(c.nets.flatMap((n) => n.pins.map((pin) => [`${n.board}/${pin}`, n.name] as const)));
  return (p, pin) => {
    const name = of.get(`${p.board}/${p.ref}.${pin}`) ?? `nc_${p.ref}_${pin}`;
    return isGround(name) ? "0" : c.boards.length > 1 ? `${p.board}_${name}` : name;
  };
}

// NetlistDraw reads SPICE text. A SPICE name must start with its type letter; "labels" gives the part's own name back.
export function spiceFor(c: Circuit): { text: string; labels: Map<string, string> } {
  const net = netsOf(c), lines = [`* ${word(c.meta.title)}`], models = new Set<string>(), labels = new Map<string, string>();
  const add = (letter: string, p: Part, rest: string) => {
    let name = p.ref.toUpperCase().startsWith(letter) ? p.ref : letter + p.ref;
    while (labels.has(name)) name += "_";
    labels.set(name, p.ref);
    lines.push(`${name} ${rest}`);
  };
  for (const p of c.parts) {
    const at = (...pins: string[]) => pins.map((pin) => word(net(p, pin))).join(" ");
    const value = valueOf(p, toSpice);
    if (p.type === "resistor") add("R", p, `${at("1", "2")} ${value || "1"}`);
    else if (p.type === "capacitor") add("C", p, `${at("1", "2")} ${value || "1n"}`);
    else if (p.type === "inductor") add("L", p, `${at("1", "2")} ${value || "1m"}`);
    else if (p.type === "vsource" || p.type === "isource") add(p.type === "vsource" ? "V" : "I", p, `${at("p", "n")} DC ${value || "0"}`);
    else if (p.type === "diode" || p.type === "led" || p.type === "zener") add("D", p, `${at("A", "K")} DM`), models.add(".model DM D");
    else if (p.type === "npn" || p.type === "pnp") add("Q", p, `${at("C", "B", "E")} ${p.type}m`), models.add(`.model ${p.type}m ${p.type.toUpperCase()}`);
    else if (p.type === "nmos" || p.type === "pmos") add("M", p, `${at("D", "G", "S")} ${at("S")} ${p.type}m`), models.add(`.model ${p.type}m ${p.type.toUpperCase()}`);
    else { // anything else is a box; without a .subckt the engine would drop it
      const sub = word(`${p.type}_${p.ref}`), pins = pinsOf(p);
      add("X", p, `${at(...pins)} ${sub}`);
      models.add(`.subckt ${sub} ${pins.map((pin) => word(p.pinTable?.[pin] ?? `p${pin}`)).join(" ")}\n.ends`);
    }
  }
  return { text: [...lines, ...models, ".end"].join("\n"), labels };
}

type Cell = { type: string; port_directions: Record<string, string>; connections: Record<string, number[]>; attributes: Record<string, string> };

// netlistsvg reads Yosys JSON. Its skin has its own symbol and pin names; a box shows its type as the title.
export function yosysFor(c: Circuit): { modules: { top: { ports: object; cells: Record<string, Cell> } } } {
  const net = netsOf(c), cells: Record<string, Cell> = {}, bits = new Map<string, number>();
  let bit = 2;
  const supply = (name: string) => /(^|_)(\+[\w.]*|VCC|VDD)$/i.test(name);
  const negative = (name: string) => /(^|_)(-[\w.]*|VEE|VSS)$/i.test(name);
  const rail = (name: string) => (name === "0" ? "gnd" : supply(name) ? "vcc" : negative(name) ? "vee" : "");
  // Every pin on a supply or ground gets its own small symbol instead of a long wire.
  const wire = (name: string, key: string): number => {
    const type = rail(name);
    if (!type) return bits.get(name) ?? (bits.set(name, bit), bit++);
    cells[`${type}_${key}`] = { type, port_directions: { A: type === "vcc" ? "output" : "input" }, connections: { A: [bit] }, attributes: { name: name === "0" ? "" : name } };
    return bit++;
  };
  const two: Partial<Record<Part["type"], string>> = { resistor: "r", capacitor: "c", inductor: "l", diode: "d", zener: "d", led: "d_led" };
  for (const p of c.parts) {
    const pins = pinsOf(p), upright = pins.some((pin) => rail(net(p, pin))) ? "v" : "h";
    let type: string, ids = pins.slice();
    if (two[p.type]) {
      type = `${two[p.type]}_${upright}`;
      if (p.type === "diode" || p.type === "zener" || p.type === "led") ids = pins.map((pin) => (pin === "A" ? "+" : "-"));
      else ids = ["A", "B"];
    } else if (p.type === "vsource" || p.type === "isource") { type = p.type === "vsource" ? "v" : "i"; ids = ["+", "-"]; }
    else if (p.type === "npn" || p.type === "pnp") type = `q_${p.type}`;
    else if (p.type === "opamp") { type = "op"; ids = ["+", "-", "OUT", "VCC", "VEE"]; }
    else { // a box: its title is the part, its pins carry number and name
      type = [p.ref, valueOf(p, (v) => toText(v, PART_TYPES[p.type].base!))].filter(Boolean).join(" ");
      ids = pins.map((pin) => (p.pinTable ? `${pin} ${p.pinTable[pin]}` : pin));
    }
    const connections: Cell["connections"] = {}, directions: Cell["port_directions"] = {};
    pins.forEach((pin, i) => {
      connections[ids[i]!] = [wire(net(p, pin), `${p.ref}_${pin}`)];
      const out = p.pinTable ? /^(OUT|SW|LX|FB|VO)/i.test(p.pinTable[pin]!) : pin === "out" || pin === "C" || pin === "E" || (pins.length === 2 && i === 1);
      directions[ids[i]!] = out ? "output" : "input";
    });
    cells[p.ref] = { type, port_directions: directions, connections, attributes: { value: valueOf(p, (v) => toText(v, PART_TYPES[p.type].base!)) } };
  }
  return { modules: { top: { ports: {}, cells } } };
}

type Element = [tag: string, props: Record<string, unknown>];

// tscircuit takes parts and traces. Its net names allow only letters, digits and _, so "names" maps them back.
export function tscircuitFor(c: Circuit): { elements: Element[]; names: Map<string, string> } {
  const net = netsOf(c), ids = new Map<string, string>(), names = new Map<string, string>();
  const idOf = (name: string) => {
    let id = ids.get(name);
    if (!id) {
      id = name === "0" ? "GND" : word(name.replace(/^\+/, "P").replace(/^-/, "M")).replace(/[+-]/g, "_");
      if (!/^[A-Za-z]/.test(id)) id = `N_${id}`;
      while (names.has(id)) id += "_";
      ids.set(name, id);
      names.set(id, name === "0" ? "GND" : name);
    }
    return id;
  };
  const elements: Element[] = [], wired = new Set(c.nets.flatMap((n) => n.pins.map((pin) => `${n.board}/${pin}`)));
  for (const p of c.parts) {
    const pins = pinsOf(p), value = p.value ?? 1;
    let tag = "chip", props: Record<string, unknown> = {}, port = (pin: string) => `pin${pins.indexOf(pin) + 1}`;
    if (p.type === "resistor") (tag = "resistor"), (props = { resistance: value });
    else if (p.type === "capacitor") (tag = "capacitor"), (props = { capacitance: value });
    else if (p.type === "inductor") (tag = "inductor"), (props = { inductance: value });
    else if (p.type === "diode" || p.type === "zener" || p.type === "led") (tag = p.type === "led" ? "led" : "diode"), (port = (pin) => (pin === "A" ? "anode" : "cathode"));
    else if (p.type === "npn" || p.type === "pnp") (tag = "transistor"), (props = { type: p.type }), (port = (pin) => ({ B: "base", C: "collector", E: "emitter" })[pin]!);
    else if (p.type === "nmos" || p.type === "pmos") (tag = "mosfet"), (props = { channelType: p.type[0], mosfetMode: "enhancement" }), (port = (pin) => ({ G: "gate", D: "drain", S: "source" })[pin]!);
    else if (p.type === "vsource") (tag = "voltagesource"), (props = { voltage: value });
    else { // a box with named pins
      const taken = new Set<string>();
      const label = (pin: string) => {
        let l = (p.pinTable?.[pin] ?? (p.type === "opamp" ? pin.replace("+", "P").replace("-", "N").toUpperCase() : `P${pin}`)).replace(/\W/g, "_");
        while (taken.has(l)) l += "_";
        taken.add(l);
        return l;
      };
      props = { pinLabels: Object.fromEntries(pins.map((pin, i) => [`pin${i + 1}`, label(pin)])), manufacturerPartNumber: valueOf(p, (v) => toText(v, PART_TYPES[p.type].base!)) || undefined };
    }
    elements.push([tag, { name: p.ref, ...props }]);
    for (const pin of pins) if (wired.has(`${p.board}/${p.ref}.${pin}`)) elements.push(["trace", { from: `.${p.ref} > .${port(pin)}`, to: `net.${idOf(net(p, pin))}` }]);
  }
  return { elements: [...[...ids.values()].map((id): Element => ["net", { name: id }]), ...elements], names };
}

// netlistsvg sizes its page without the labels, which cuts off the ones at the right edge. It also has no background.
const roomy = (svg: string): string => svg.replace(/<svg([^>]*?)\swidth="([\d.]+)"([^>]*?)\sheight="([\d.]+)"([^>]*)>/, (_, a, w, b, h, d) => {
  const width = Number(w) + 80, height = Number(h) + 20;
  return `<svg${a} width="${width}"${b} height="${height}"${d} viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" style="fill:#fff;stroke:none"/>`;
});

// "skin" is netlistsvg's analog.svg; the caller loads it (the page and the tests do that differently).
export async function drawWith(engine: OtherEngine, c: Circuit, skin: string): Promise<{ svg: string; missing: string[] }> {
  let svg: string;
  if (engine === "netlistdraw") {
    const { generateSchematic } = await import("netlistdraw");
    const { text, labels } = spiceFor(c);
    const result = await generateSchematic(text, { layout: { engine: "auto", rails: "auto" }, output: { format: "svg" } });
    svg = result.svg!.replace(/>([^<>]+)<\/text>/g, (all, said: string) => (labels.has(said) ? `>${labels.get(said)}</text>` : all));
  } else if (engine === "tscircuit") {
    const { draw } = await import("tscircuit-bundle");
    const { elements, names } = tscircuitFor(c);
    svg = (await draw(elements)).replace(/>([^<>]+)<\/text>/g, (all, said: string) => (names.has(said.trim()) ? `>${names.get(said.trim())}</text>` : all));
  } else {
    const netlistsvg = (await import("netlistsvg/built/index.js")).default;
    svg = roomy(await netlistsvg.render(skin, yosysFor(c)));
  }
  const said = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]!.trim());
  const missing = c.parts.map((p) => p.ref).filter((ref) => !said.some((s) => s === ref || s.startsWith(`${ref} `)));
  return { svg, missing };
}
