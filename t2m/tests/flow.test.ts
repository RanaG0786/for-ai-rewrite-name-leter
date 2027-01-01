import { describe, expect, test } from "vitest";
import { drawAny } from "../src/core/flow.ts";
import { PART_TYPES, type PartType } from "../src/core/model.ts";
import { build } from "../src/core/project.ts";
import { checkDrawing } from "../src/core/roundtrip.ts";
import { validate } from "../src/core/validate.ts";
import { ngspice } from "../src/engine.ts";
import { crowded, overlap } from "./crowded.ts";
import { example } from "./helpers.ts";

const load = (name: string) => validate(example(name)).circuit!;
let seed = 1;
const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;

function randomCircuit() {
  const types = ["resistor", "resistor", "capacitor", "diode", "potentiometer", "potentiometer", "opamp", "switch", "fuse", "npn", "vsource", "connector"];
  const parts: Record<string, unknown>[] = [];
  const names = ["GND", "+15V", "-15V", "N1", "N2", "A_LONG_NET_NAME", "N3", "N4", "N5"].slice(0, 4 + random(6));
  const nets = names.map((name) => ({ name, board: "b", pins: [] as string[], evidence: "USER" }));
  const no_connect: string[] = [];
  for (let i = 0, count = 1 + random(9); i < count; i++) {
    const type = i === 0 ? (random(2) ? "opamp" : "potentiometer") : types[random(types.length)]!;
    const ref = `X${i}`;
    const extra: Record<string, object> = {
      resistor: { value: "4k7" }, capacitor: { value: "100n" }, vsource: { value: "5 V" }, fuse: { value: "2 A" },
      potentiometer: { value: "50k", position: 0.5 }, switch: { state: "open" }, connector: { pin_count: 1 + random(3) },
    };
    parts.push({ ref, board: "b", sheet: "s", type, evidence: "USER", ...(extra[type] ?? { value: "PART123" }) });
    const pins = type === "connector" ? Array.from({ length: (parts[i] as { pin_count: number }).pin_count }, (_, k) => String(k + 1)) : [...PART_TYPES[type as PartType].pins];
    for (const pin of pins) (random(15) === 0 ? no_connect : nets[random(nets.length)]!.pins).push(`${ref}.${pin}`);
  }
  return { meta: { title: "random", rev: "A" }, boards: [{ id: "b", sheets: ["s"] }], parts, nets: nets.filter((n) => n.pins.length), no_connect };
}

describe("op-amps, potentiometers, switches, fuses", () => {
  test("[W4] 400 random circuits: the drawing reads back as the circuit and no two parts overlap", async () => {
    seed = 3;
    let checked = 0;
    while (checked < 400) {
      const c = validate(randomCircuit()).circuit;
      if (!c) continue;
      checked++;
      const d = await drawAny(c), where = JSON.stringify(c);
      expect(checkDrawing(c, d.svg), where).toEqual([]);
      const bodies = d.parts.map((p) => ({ ref: p.ref, x1: p.x + 1, x2: p.x + p.w - 1, y1: p.y + 1, y2: p.y + p.h - 1 }));
      bodies.forEach((a, i) => bodies.slice(i + 1).forEach((b) => expect(overlap(a, b), `${a.ref} on ${b.ref} ${where}`).toBe(false)));
    }
  }, 240000);
  test("[W1] the op-amp examples are drawn without text on text or wire through text", async () => {
    for (const name of ["opamp-gain", "tone-control"]) {
      const c = load(name), d = await drawAny(c);
      expect(checkDrawing(c, d.svg)).toEqual([]);
      expect(crowded(d.svg), name).toEqual([]);
      expect((await drawAny(load(name))).svg).toBe(d.svg);
    }
  });
  test("[W3] op-amp circuits are drawn in rows: input straight in, feedback and other paths beside it", async () => {
    const make = (parts: [string, string, string][], nets: Record<string, string>) => validate({
      meta: { title: "rows", rev: "A" }, boards: [{ id: "b", sheets: ["s"] }],
      parts: parts.map(([ref, type, value]) => ({ ref, board: "b", sheet: "s", type, value, evidence: "USER" })),
      nets: Object.entries(nets).map(([name, pins]) => ({ name, board: "b", pins: pins.split(" "), evidence: "USER" })),
      no_connect: parts.filter((p) => p[1] === "opamp").flatMap((p) => [`${p[0]}.v+`, `${p[0]}.v-`]),
    }).circuit!;
    const r = (ref: string): [string, string, string] => [ref, "resistor", "10k"], cap = (ref: string): [string, string, string] => [ref, "capacitor", "10n"];
    const amp = (ref: string): [string, string, string] => [ref, "opamp", "TL072"], v = (ref: string): [string, string, string] => [ref, "vsource", "1 V"];
    // For each circuit: the parts that must share the input's straight line, in order from the left.
    const cases: [string, ReturnType<typeof make>, string[]][] = [
      ["tone-control", load("tone-control"), ["R1", "U1"]],
      ["second-order filter", make([v("V1"), r("R1"), r("R2"), cap("C1"), cap("C2"), amp("U1")],
        { IN: "V1.p R1.1", A: "R1.2 R2.1 C1.1", B: "R2.2 C2.1 U1.in+", OUT: "U1.out U1.in- C1.2", GND: "V1.n C2.2" }), ["R1", "R2", "U1"]],
      ["two stages", make([v("V1"), r("R1"), r("R2"), cap("C1"), r("R3"), r("R4"), amp("U1"), amp("U2")],
        { IN: "V1.p R1.1", N1: "R1.2 R2.1 U1.in-", O1: "U1.out R2.2 C1.1", N2: "C1.2 R3.1", N3: "R3.2 R4.1 U2.in-", OUT: "U2.out R4.2", GND: "V1.n U1.in+ U2.in+" }), ["R1", "U1"]],
      ["difference", make([v("V1"), v("V2"), r("R1"), r("R2"), r("R3"), r("R4"), amp("U1")],
        { A: "V1.p R1.1", B: "V2.p R3.1", N: "R1.2 R2.1 U1.in-", P: "R3.2 R4.1 U1.in+", OUT: "U1.out R2.2", GND: "V1.n V2.n R4.2" }), ["R1", "U1"]],
    ];
    for (const [name, c, line] of cases) {
      const d = await drawAny(c), at = (ref: string) => d.parts.find((p) => p.ref === ref)!;
      expect(checkDrawing(c, d.svg), name).toEqual([]);
      expect(crowded(d.svg), name).toEqual([]);
      const signal = line.map((ref) => {
        const pins = Object.entries(at(ref).pins);
        return ref.startsWith("U") ? Math.min(...pins.filter(([k]) => k.startsWith("in")).map(([, p]) => p.y)) : pins[0]![1].y;
      });
      expect(new Set(signal.slice(0, -1)).size, name).toBeLessThanOrEqual(1);
      const x = line.map((ref) => at(ref).x);
      expect(x, name).toEqual([...x].sort((a, b) => a - b));
    }
    const tone = await drawAny(load("tone-control"));
    const y = (ref: string) => tone.parts.find((p) => p.ref === ref)!.pins["1"]!.y;
    expect(new Set([y("RB1"), y("VR1"), y("RB2")]).size).toBe(1);
    expect(new Set([y("CT1"), y("RT1"), y("VR2"), y("RT2"), y("CT2")]).size).toBe(1);
    expect(y("VR1")).toBeLessThan(y("R1"));
    expect(y("VR2")).toBeGreaterThan(y("R1"));
  });
  test("[G6] simulation: op-amp gain with a loaded volume control, switch open and closed", async () => {
    const built = await build(load("opamp-gain"), [], ngspice());
    expect(built.sim.netVolts["main/OUT"]).toBeCloseTo(-0.8, 2);
    for (const [state, volts] of [["closed", 5], ["open", 0]] as const) {
      const part = (ref: string, type: string, extra: object) => ({ ref, board: "b", sheet: "s", type, evidence: "USER", ...extra });
      const net = (name: string, ...pins: string[]) => ({ name, board: "b", pins, evidence: "USER" });
      const c = validate({
        meta: { title: "switch", rev: "A" }, boards: [{ id: "b", sheets: ["s"] }],
        parts: [part("V1", "vsource", { value: "5 V" }), part("F1", "fuse", { value: "1 A" }), part("S1", "switch", { state }), part("R1", "resistor", { value: "1k" })],
        nets: [net("IN", "V1.p", "F1.1"), net("A", "F1.2", "S1.1"), net("OUT", "S1.2", "R1.1"), net("GND", "V1.n", "R1.2")],
      }).circuit!;
      expect((await build(c, [], ngspice())).sim.netVolts["b/OUT"]).toBeCloseTo(volts, 2);
    }
  });
});

describe("one connected drawing", () => {
  test("[W3] transistor, chip and simple examples are wired up without joining anything by name", async () => {
    for (const name of ["amplifier", "divider", "lowpass", "ne555"]) {
      const c = load(name), d = await drawAny(c);
      expect(checkDrawing(c, d.svg), name).toEqual([]);
      // With the ground symbols and net names taken away, the wires alone must still connect every net.
      const bare = d.svg.replace(/ data-(gnd|net)="[^"]*"( data-at="[^"]*")?/g, "");
      expect(checkDrawing(c, bare), name).toEqual([]);
      expect(d.svg.match(/data-gnd=/g), name).toHaveLength(1);
      expect(crowded(d.svg), name).toEqual([]);
      expect((await drawAny(load(name))).svg).toBe(d.svg);
    }
  }, 60000); // drawing now also searches for a tidier arrangement
});
