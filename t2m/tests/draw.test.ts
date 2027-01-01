import { describe, expect, test } from "vitest";
import { draw } from "../src/core/draw.ts";
import { checkDrawing } from "../src/core/roundtrip.ts";
import { PART_TYPES, type Circuit, type PartType } from "../src/core/model.ts";
import { makeDeck } from "../src/core/spice.ts";
import { validate } from "../src/core/validate.ts";
import { example } from "./helpers.ts";

const load = (name: string) => validate(example(name)).circuit!;

// Repeatable random numbers.
let seed = 1;
const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;

function randomCircuit() {
  const types = ["resistor", "capacitor", "inductor", "vsource", "isource", "connector", "diode", "led", "zener", "npn", "pnp", "nmos", "pmos"];
  const parts = Array.from({ length: 1 + random(9) }, (_, i) => {
    const type = types[random(types.length)]!;
    const base = { ref: `X${i + 1}`, board: "b", sheet: "s", type, evidence: "USER" };
    if (type === "connector") return { ...base, pin_count: 1 + random(4) };
    const value: Record<string, string> = { vsource: "5 V", isource: "1 mA", resistor: "1k", capacitor: "1u", inductor: "1m" };
    return { ...base, value: value[type] ?? "PART123" };
  });
  const names = ["GND", "A", "B", "C", "LONG_NET_NAME", "+12V", "F"].slice(0, 2 + random(6));
  const nets = names.map((name) => ({ name, board: "b", pins: [] as string[], evidence: "USER" }));
  const no_connect: string[] = [];
  for (const p of parts) {
    const count = "pin_count" in p ? p.pin_count : 2;
    const keys = "pin_count" in p ? Array.from({ length: count }, (_, i) => String(i + 1)) : [...PART_TYPES[p.type as PartType].pins];
    for (const k of keys) (random(12) === 0 ? no_connect : nets[random(nets.length)]!.pins).push(`${p.ref}.${k}`);
  }
  return { meta: { title: "random", rev: "A" }, boards: [{ id: "b", sheets: ["s"] }], parts, nets: nets.filter((n) => n.pins.length), no_connect };
}

type Rect = { x1: number; y1: number; x2: number; y2: number };
const overlap = (a: Rect, b: Rect) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

// Estimated from the monospace font size, not measured in a browser.
function crowded(svg: string): string[] {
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

// One or two chips with random pin tables, and mostly two-pin parts around them, so many get wired.
function randomChipCircuit() {
  const pinNames = ["IN", "OUT", "OUT2", "VCC", "GND", "EN", "A_LONG_PIN_NAME", "FB", "Q1", "V+"];
  const types = ["resistor", "resistor", "resistor", "capacitor", "capacitor", "diode", "led", "vsource", "npn", "connector"];
  const parts: Record<string, unknown>[] = [];
  const pins: string[] = [];
  const add = (ref: string, type: string, extra: object, keys: string[]) => {
    parts.push({ ref, board: "b", sheet: "s", type, evidence: "USER", ...extra });
    pins.push(...keys.map((k) => `${ref}.${k}`));
  };
  for (let i = 1 + (random(5) === 0 ? 1 : 0); i > 0; i--) {
    const keys = Array.from({ length: 2 + random(9) }, (_, k) => String(k + 1));
    add(`U${i}`, "ic", { value: "CHIP", pin_table: Object.fromEntries(keys.map((k) => [k, pinNames[random(pinNames.length)]!])) }, keys);
  }
  for (let i = random(11); i > 0; i--) {
    const type = types[random(types.length)]!, ref = `X${i}`;
    if (type === "connector") add(ref, type, { pin_count: 2 }, ["1", "2"]);
    else add(ref, type, { value: ({ resistor: "4k7", capacitor: "100n", vsource: "5 V" } as Record<string, string>)[type] ?? "PART123" },
      [...PART_TYPES[type as PartType].pins]);
  }
  const names = ["GND", "+5V", "N1", "N2", "N3", "N4", "A_LONG_NET_NAME", "N5", "N6", "N7"].slice(0, 3 + random(8));
  const nets = names.map((name) => ({ name, board: "b", pins: [] as string[], evidence: "USER" }));
  const no_connect: string[] = [];
  for (const pin of pins) (random(15) === 0 ? no_connect : nets[random(nets.length)]!.pins).push(pin);
  const goals = random(3) === 0 && nets[2]!.pins.length ? [{ net: nets[2]!.name, dc_V: 1, tol_pct: 1 }] : [];
  return { meta: { title: "random", rev: "A" }, boards: [{ id: "b", sheets: ["s"] }], parts, nets: nets.filter((n) => n.pins.length), no_connect, goals };
}

// The drawing reads back as the circuit, and nothing lies on anything else.
function sound(c: Circuit, width: number) {
  const d = draw(c, width), where = `${width} ${JSON.stringify(c)}`;
    expect(checkDrawing(c, d.svg), where).toEqual([]);
    expect(crowded(d.svg), where).toEqual([]);
    const bodies = d.parts.map((p) => ({ ref: p.ref, x1: p.x + 1, x2: p.x + p.w - 1, y1: p.y + 1, y2: p.y + p.h - 1 }));
    bodies.forEach((a, i) => {
      for (const b of bodies.slice(i + 1)) expect(overlap(a, b), `${a.ref} lies on ${b.ref} ${where}`).toBe(false);
      expect(a.x1 >= 0 && a.y1 >= 0 && a.x2 <= d.width && a.y2 <= d.height, `${a.ref} is cut off ${where}`).toBe(true);
    });
    for (const part of d.parts.filter((p) => p.h !== 0))
      for (const m of d.svg.matchAll(/<path class="w" d="M(\S+) (\S+?)L(\S+) (\S+?)"/g)) {
        const w = { x1: Math.min(+m[1]!, +m[3]!), x2: Math.max(+m[1]!, +m[3]!), y1: Math.min(+m[2]!, +m[4]!), y2: Math.max(+m[2]!, +m[4]!) };
        const body = { x1: part.x + 1, x2: part.x + part.w - 1, y1: part.y + 1, y2: part.y + part.h - 1 };
        expect(overlap(body, { x1: w.x1 - 0.5, x2: w.x2 + 0.5, y1: w.y1 - 0.5, y2: w.y2 + 0.5 }), `wire through ${part.ref} ${where}`).toBe(false);
      }
}

describe("drawing", () => {
  test("[D4] every part is drawn once and in SPICE, and drawing twice gives the same bytes", () => {
    for (const name of ["divider", "lowpass"]) {
      const c = load(name), d = draw(c);
      expect(d.parts.map((p) => p.ref).sort()).toEqual(c.parts.map((p) => p.ref).sort());
      expect(d.svg.match(/data-ref=/g)).toHaveLength(c.parts.length);
      expect(Object.keys(makeDeck(c).name)).toHaveLength(c.parts.length);
      expect(draw(load(name)).svg).toBe(d.svg);
    }
  });
  test("[D3] the divider is drawn the textbook way", () => {
    const d = draw(load("divider"));
    const at = (ref: string) => d.parts.find((p) => p.ref === ref)!.pins;
    expect(at("V1").p!.x).toBe(at("V1").n!.x); // upright, + on top
    expect(at("V1").p!.y).toBeLessThan(at("V1").n!.y);
    expect(at("R1")["1"]!.y).toBe(at("R1")["2"]!.y); // in the signal line
    expect(at("R2")["1"]!.y).toBeLessThan(at("R2")["2"]!.y); // down to ground
    expect(d.svg.match(/data-gnd=/g)).toHaveLength(2);
  });
  test("[D3] 2000 random circuits: the drawing connects exactly what the circuit says", () => {
    seed = 1;
    let checked = 0;
    while (checked < 2000) {
      const c = validate(randomCircuit()).circuit;
      if (!c) continue;
      checked++;
      sound(c, checked % 2 ? 360 : 900);
    }
  }, 120000);
  test("[D3] 2000 random chip circuits: wired or named, the drawing still matches", () => {
    seed = 7;
    let checked = 0;
    while (checked < 2000) {
      const c = validate(randomChipCircuit()).circuit;
      if (!c) continue;
      checked++;
      sound(c, checked % 2 ? 360 : 900);
    }
  }, 120000);
  test("[D3] a bridge is drawn as two upright columns with the middle part between them", () => {
    const d = draw(load("../tests/circuits/03-bridge-balanced"));
    const at = (ref: string) => d.parts.find((p) => p.ref === ref)!;
    for (const [upper, lower] of [["R1", "R2"], ["R3", "R4"]] as const) {
      expect(at(upper).x).toBe(at(lower).x);
      expect(at(upper).y).toBeLessThan(at(lower).y);
    }
    expect(at("R5").x).toBeGreaterThan(at("R1").x);
    expect(at("R5").x).toBeLessThan(at("R3").x);
    expect(at("R5").pins["1"]!.y).toBe(at("R5").pins["2"]!.y);
  });
  test("[D3] 500 random bridges and supply strings: upright, and still the same circuit", () => {
    seed = 11;
    const types = ["resistor", "capacitor", "inductor", "diode", "led"];
    const part = (ref: string) => {
      const type = types[random(types.length)]!;
      const value = ({ resistor: "4k7", capacitor: "100n", inductor: "10m" } as Record<string, string>)[type] ?? "A_LONG_PART_NUMBER";
      return { ref, board: "b", sheet: "s", type, value, evidence: "USER" };
    };
    for (let i = 0; i < 500; i++) {
      const bridge = random(2) === 0, strings = bridge ? 2 : 1 + random(3);
      const top = ["+12V", "VCC", "A_LONG_TOP_NAME"][random(bridge ? 3 : 2)]!;
      const parts: Record<string, unknown>[] = [];
      const nets = new Map<string, string[]>([[top, []], ["GND", []]]);
      // Which end of a part goes up is random, so both ways round are drawn.
      const add = (ref: string, upper: string, lower: string) => {
        const p = part(ref), pins = [...PART_TYPES[p.type as PartType].pins], turned = random(2);
        parts.push(p);
        for (const [net, pin] of [[upper, pins[turned]!], [lower, pins[1 - turned]!]] as const)
          nets.set(net, [...(nets.get(net) ?? []), `${ref}.${pin}`]);
      };
      parts.push({ ref: "V1", board: "b", sheet: "s", type: "vsource", value: "12 V", evidence: "USER" });
      nets.get(top)!.push("V1.p"), nets.get("GND")!.push("V1.n");
      for (let k = 0; k < strings; k++) {
        add(`X${k}A`, top, `MIDDLE_NET_${k}`);
        add(`X${k}B`, `MIDDLE_NET_${k}`, "GND");
      }
      if (bridge) add("X9", "MIDDLE_NET_0", "MIDDLE_NET_1");
      const c = validate({
        meta: { title: "random", rev: "A" }, boards: [{ id: "b", sheets: ["s"] }], parts, no_connect: [],
        nets: [...nets].filter(([, pins]) => pins.length).map(([name, pins]) => ({ name, board: "b", pins, evidence: "USER" })),
      }).circuit!;
      sound(c, i % 2 ? 360 : 900);
      const d = draw(c), x = (ref: string) => d.parts.find((p) => p.ref === ref)?.x;
      for (let k = 0; k < strings; k++) expect(x(`X${k}A`), JSON.stringify(c)).toBe(x(`X${k}B`));
    }
  }, 120000);
  test("[D3] a damaged drawing is caught", () => {
    const c = load("divider"), svg = draw(c).svg;
    expect(checkDrawing(c, svg)).toEqual([]);
    expect(checkDrawing(c, svg.replace(/<path class="w"[^>]*\/>/, ""))).not.toEqual([]);
    expect(checkDrawing(c, svg.replace(/<g data-pin="R2.2"[^>]*><\/g>/, ""))).not.toEqual([]);
    expect(checkDrawing(c, svg.replace(/<g data-gnd="[^"]*">/, "<g>"))).not.toEqual([]);
  });
});
