// Diodes and transistors: symbol shapes, drawing layout, and "never substitute a model".
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { draw } from "../src/core/draw.ts";
import { build, load } from "../src/core/project.ts";
import { symbol, transistorPins } from "../src/core/symbols.ts";
import { chatbotPrompt, EXAMPLE } from "../src/core/prompt.ts";
import { ngspice } from "../src/engine.ts";

const circuit = (name: string) => JSON.parse(readFileSync(new URL(`circuits/${name}.json`, import.meta.url), "utf8"));
const arrowOf = (svg: string) => /data-arrow="(\S+) (\S+) (\S+) (\S+)"/.exec(svg)!.slice(1).map(Number) as [number, number, number, number];

describe("symbol shapes", () => {
  test("[D3] NPN arrow points out, PNP arrow points in, on the emitter", () => {
    for (const [type, out] of [["npn", true], ["pnp", false]] as const) {
      const [tipX, tipY, tailX, tailY] = arrowOf(symbol(type, 0, 0, 0));
      const [ex, ey] = transistorPins(type).E!;
      const towardsPin = (ex - tailX) * (tipX - tailX) + (ey - tailY) * (tipY - tailY) > 0;
      expect(towardsPin, type).toBe(out);
      expect(Math.sign(tipY), `${type} arrow side`).toBe(Math.sign(ey));
    }
  });
  test("[D3] MOSFET body arrow: N towards the channel, P away", () => {
    const direction = (type: "nmos" | "pmos") => { const [tip, , tail] = arrowOf(symbol(type, 0, 0, 0)); return Math.sign(tip - tail); };
    expect([direction("nmos"), direction("pmos")]).toEqual([-1, 1]);
  });
  test("[D3] NPN has the collector on top, PNP the emitter", () => {
    expect(transistorPins("npn").C![1]).toBeLessThan(0);
    expect(transistorPins("pnp").E![1]).toBeLessThan(0);
  });
  test("[D3] a diode points from pin A to pin K", () => {
    // The two slanted sides of the triangle meet at its point.
    const sides = [...symbol("diode", 0, 0, 0).matchAll(/M(\S+) (\S+?)L([\d.-]+) ([\d.-]+)/g)]
      .map((m) => [[+m[1]!, +m[2]!], [+m[3]!, +m[4]!]]).filter(([a, b]) => a![0] !== b![0] && a![1] !== b![1]);
    expect(sides.length).toBe(2);
    const point = sides[0]!.find((p) => sides[1]!.some((q) => q[0] === p[0] && q[1] === p[1]))!;
    expect(point[0]).toBeGreaterThan(0); // pin K is on the right
  });
});

describe("layout of a transistor stage", () => {
  test("[D3] collector resistor above, emitter parts below, supply on top", () => {
    const d = draw(load(JSON.stringify(circuit("18-common-emitter"))).circuit!);
    const at = (ref: string) => d.parts.find((p) => p.ref === ref)!;
    expect(at("R3").pins["2"]!.x).toBe(at("Q1").pins.C!.x);
    expect(at("R3").y).toBeLessThan(at("Q1").y);
    for (const ref of ["R4", "C2"]) expect(at(ref).y, ref).toBeGreaterThan(at("Q1").y);
    expect(at("V2").pins.p!.x).toBeLessThan(at("Q1").pins.B!.x); // input on the left
  });
});

describe("models", () => {
  const engine = ngspice();
  test("[D1] without an allowed model nothing is simulated, and the part is named", async () => {
    const c = circuit("18-common-emitter");
    delete c.parts.find((p: { ref: string }) => p.ref === "Q1").model;
    const built = await build(load(JSON.stringify(c)).circuit!, [], engine);
    expect(built.sim.status).toBe("NOT RUN");
    expect(built.sim.why.join()).toContain("no model for Q1 (BC547)");
    expect(built.spice).toContain("* Q1");
  }, 60000);
  test("[D1] a generic model is labelled in the result and the manual", async () => {
    const built = await build(load(JSON.stringify(circuit("16-led"))).circuit!, [], engine);
    expect(built.sim.generic).toEqual(["D1"]);
    expect(built.manual).toContain("GENERIC");
  }, 60000);
});

describe("manual", () => {
  const engine = ngspice();
  test("[S2] the fault table gives the voltages of a broken divider", async () => {
    const text = readFileSync(new URL("../examples/divider.json", import.meta.url), "utf8");
    const { manual } = await build(load(text).circuit!, [], engine);
    // By hand: R1 open leaves OUT at 0 V; R2 open leaves OUT at the supply, 9 V.
    expect(manual).toContain("<td>R1</td><td>open</td><td>main/OUT: 6 V → 0 V</td>");
    expect(manual).toContain("<td>R2</td><td>open</td><td>main/OUT: 6 V → 9 V</td>");
    expect(manual).toContain("Highest simulated DC voltage: 9 V");
  }, 60000);
});

describe("the chatbot prompt", () => {
  test("[D1] its own example is a correct circuit, and it carries the user's words", async () => {
    const built = await build(load(EXAMPLE).circuit!, [], ngspice());
    expect(load(EXAMPLE).findings).toEqual([]);
    expect(built.goals.map((g) => g.status)).toEqual(["PASS"]);
    expect(chatbotPrompt("a 9 V lamp")).toContain("My description:\na 9 V lamp");
  }, 60000);
});
