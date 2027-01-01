import { describe, expect, test } from "vitest";
import { hashOf } from "../src/core/canonical.ts";
import { checkGoals, simulate } from "../src/core/sim.ts";
import { makeDeck } from "../src/core/spice.ts";
import { validate } from "../src/core/validate.ts";
import { ngspice } from "../src/engine.ts";
import { example } from "./helpers.ts";

const engine = ngspice();
const load = (raw: unknown) => validate(raw).circuit!;

describe("simulation", () => {
  test("[G1] 9 V over 1k and 2k: 6.000 V and 3.00 mA within 0.5 %", async () => {
    const c = load(example("divider"));
    const r = await simulate(c, engine);
    expect(r.status).toBe("SIMULATED");
    expect(Math.abs(r.netVolts["main/OUT"]! - 6)).toBeLessThanOrEqual(0.03);
    for (const ref of ["V1", "R1", "R2"]) expect(Math.abs(r.parts[ref]!.amps! - 0.003)).toBeLessThanOrEqual(0.000015);
    expect(checkGoals(c, r)[0]!.status).toBe("PASS");
  }, 60000);
  test("[G2] RC low-pass 1k, 100n: -3 dB at 1591.5 Hz within 1 %", async () => {
    const c = load(example("lowpass"));
    const goal = checkGoals(c, await simulate(c, engine))[0]!;
    expect(Math.abs(goal.found! - 1591.5)).toBeLessThanOrEqual(15.915);
    expect(goal.status).toBe("PASS");
  });
  test("[D2] a goal that is missed says FAIL", async () => {
    const raw = example("divider");
    raw.parts[2].value = "3k";
    const c = load(raw);
    expect(checkGoals(c, await simulate(c, engine))[0]!.status).toBe("FAIL");
  });
  test("[D3] no ground or an unknown value: NOT RUN, with the reason", async () => {
    const floating = example("divider");
    floating.nets[2].name = "RETURN";
    expect((await simulate(load(floating), engine)).why[0]).toContain("no ground");
    const unknown = example("divider");
    unknown.parts[1].value = "UNKNOWN";
    const r = await simulate(load(unknown), engine);
    expect(r.status).toBe("NOT RUN");
    expect(r.why[0]).toContain("R1");
    expect(makeDeck(load(unknown)).lines.filter((l) => /^(\* )?[VR]\d /.test(l))).toHaveLength(3);
  });
  test("[D3] circuits with no single answer are NOT RUN, never given a number", async () => {
    const make = (parts: [string, string, string][], a: string[], gnd: string[]) => load({
      meta: { title: "t", rev: "A" }, boards: [{ id: "b", sheets: ["s"] }],
      parts: parts.map(([ref, type, value]) => ({ ref, type, value, board: "b", sheet: "s", evidence: "USER" })),
      nets: [{ name: "A", board: "b", pins: a, evidence: "USER" }, { name: "GND", board: "b", pins: gnd, evidence: "USER" }],
    });
    const open = make([["I1", "isource", "1 mA"], ["C1", "capacitor", "1u"]], ["I1.n", "C1.1"], ["I1.p", "C1.2"]);
    const clash = make([["V1", "vsource", "5 V"], ["V2", "vsource", "9 V"]], ["V1.p", "V2.p"], ["V1.n", "V2.n"]);
    const coil = make([["V1", "vsource", "5 V"], ["L1", "inductor", "1m"]], ["V1.p", "L1.1"], ["V1.n", "L1.2"]);
    for (const [circuit, words] of [[open, 'net "A" has no DC path'], [clash, "fights"], [coil, "no resistance"]] as const) {
      const r = await simulate(circuit, engine);
      expect(r.status).toBe("NOT RUN");
      expect(r.why.join()).toContain(words);
      expect(r.netVolts).toEqual({});
    }
  });
  test("[X1] two boards joined by connectors simulate as one circuit", async () => {
    const part = (ref: string, board: string, extra: object) => ({ ref, board, sheet: "s", evidence: "USER", ...extra });
    const net = (name: string, board: string, pins: string[]) => ({ name, board, pins, evidence: "USER" });
    const c = load({
      meta: { title: "two", rev: "A" }, boards: [{ id: "psu", sheets: ["s"] }, { id: "out", sheets: ["s"] }],
      parts: [part("V1", "psu", { type: "vsource", value: "10 V" }), part("R1", "out", { type: "resistor", value: "1k" }),
        part("J1", "psu", { type: "connector", pin_count: 2, mate: "J2" }), part("J2", "out", { type: "connector", pin_count: 2, mate: "J1" })],
      nets: [net("V", "psu", ["V1.p", "J1.1"]), net("GND", "psu", ["V1.n", "J1.2"]),
        net("V", "out", ["J2.1", "R1.1"]), net("GND", "out", ["J2.2", "R1.2"])],
    });
    const r = await simulate(c, engine);
    expect(r.netVolts["out/V"]).toBeCloseTo(10, 6);
    expect(r.parts.R1!.amps).toBeCloseTo(0.01, 9);
  });
  test("[D4] order of the input does not change the result bytes", () => {
    const shuffled = example("divider");
    shuffled.parts.reverse();
    shuffled.nets.reverse();
    shuffled.nets.forEach((n: { pins: string[] }) => n.pins.reverse());
    const a = load(example("divider")), b = load(shuffled);
    expect(makeDeck(b).lines).toEqual(makeDeck(a).lines);
    expect(hashOf(b)).toBe(hashOf(a));
    const other = example("divider");
    other.parts[2].value = "3k";
    expect(hashOf(load(other))).not.toBe(hashOf(a));
  });
});
