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
