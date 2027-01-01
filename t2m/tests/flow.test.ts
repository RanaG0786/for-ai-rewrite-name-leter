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
