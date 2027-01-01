// Circuits with answers worked out by hand, and mistakes found by reviewing them.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { build, load } from "../src/core/project.ts";
import { cornerHz } from "../src/core/sim.ts";
import { parseValue } from "../src/core/units.ts";
import { ngspice } from "../src/engine.ts";
import { example } from "./helpers.ts";

const engine = ngspice();
const dir = new URL("circuits/", import.meta.url);

describe("hand-checked circuits", () => {
  for (const file of readdirSync(dir).sort())
    test(`[D4] ${file}: every target passes`, async () => {
      const { circuit, findings } = load(readFileSync(new URL(file, dir), "utf8"));
      expect(findings).toEqual([]);
      const built = await build(circuit!, findings, engine);
      expect(built.goals.length).toBeGreaterThan(0);
      expect(built.goals.filter((g) => g.status !== "PASS")).toEqual([]);
    }, 60000);
});

describe("mistakes found in review", () => {
  test("[D2] look-alike ohm and micro signs are read", () => {
    for (const text of ["2k\u2126", "2k\u03a9"]) expect(parseValue(text, "ohm")).toEqual({ ok: true, value: 2000 });
    for (const text of ["47\u00b5F", "47\u03bcF"]) expect(parseValue(text, "F")).toEqual({ ok: true, value: 47e-6 });
  });
  test("[D1] a circuit pasted inside ``` fences is read", () => {
    const text = "```json\n" + JSON.stringify(example("divider")) + "\n```\n";
    expect(load(text).findings).toEqual([]);
  });
  test("[D3] two ground nets on one board are explained", () => {
    const c = example("divider");
    c.nets[2].pins = ["V1.n"];
    c.nets.push({ name: "0", board: "main", pins: ["R2.2"], evidence: "USER" });
    expect(load(JSON.stringify(c)).findings.map((f) => f.code)).toEqual(["TWO_GROUNDS"]);
  });
  test("[G2] a band-pass gets no made-up corner frequency", () => {
    const freq = [1, 10, 100, 1000, 10000];
    expect(cornerHz(freq, [0.06, 0.5, 0.9, 0.5, 0.001])).toBeNull();
    expect(cornerHz(freq, [1, 1, 1, 1, 1])).toBeNull();
    expect(cornerHz(freq, [0, 0, 0, 0, 0])).toBeNull();
    expect(cornerHz(freq, [0.01, 0.1, 0.7, 1, 1])).toBeCloseTo(100 * 10 ** ((Math.SQRT1_2 - 0.7) / 0.3), 5);
  });
});
