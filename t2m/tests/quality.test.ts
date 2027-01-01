// Drawing quality, one rule at a time. The tests name parts; the program that draws may not.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { drawAny } from "../src/core/flow.ts";
import { load } from "../src/core/project.ts";
import { overlaps, score } from "./score.ts";
import baseline from "./score-baseline.json" with { type: "json" };

const drawn = async (file: string) => {
  const d = await drawAny(load(readFileSync(file, "utf8")).circuit!);
  const pin = (key: string) => d.parts.find((p) => key.startsWith(`${p.ref}.`))!.pins[key.slice(key.indexOf(".") + 1)]!;
  return { d, pin };
};
const files = Object.entries(baseline as Record<string, { crossings: number; bends: number }>);

test("no supply or ground symbol lies on another", async () => {
  for (const [file] of files) expect(overlaps((await drawn(file)).d.svg), file).toEqual([]);
}, 120000);

test("no drawing has more crossings or bends than it had", async () => {
  for (const [file, was] of files) {
    const now = score((await drawn(file)).d.svg);
    expect(now.crossings, `${file} crossings`).toBeLessThanOrEqual(was.crossings);
    expect(now.bends, `${file} bends`).toBeLessThanOrEqual(was.bends);
  }
}, 120000);

describe("rule 1: a chain from supply to ground is one column", () => {
  const columns: [string, string[][]][] = [
    ["examples/amplifier.json", [["R1.2", "R2.1"], ["R3.2", "Q1.C"], ["Q1.E", "R4.1"]]],
    ["tests/circuits/18-common-emitter.json", [["R1.2", "R2.1"], ["R3.2", "Q1.C"], ["Q1.E", "R4.1"]]],
    ["tests/circuits/21-emitter-follower.json", [["R1.2", "R2.1"], ["Q1.E", "R3.1"]]],
    ["examples/ne555.json", [["R1.2", "R2.1"], ["R2.2", "C1.1"]]],
  ];
  for (const [file, pairs] of columns)
    test(file, async () => {
      const { pin } = await drawn(file);
      for (const [above, below] of pairs) {
        expect(pin(below!).x, `${below} under ${above}`).toBe(pin(above!).x);
        expect(pin(below!).y).toBeGreaterThan(pin(above!).y);
      }
    }, 60000);
});

describe("rule 2: the signal runs straight", () => {
  for (const file of ["examples/amplifier.json", "tests/circuits/18-common-emitter.json"])
    test(file, async () => {
      const { pin } = await drawn(file);
      expect(new Set([pin("C1.1").y, pin("C1.2").y, pin("Q1.B").y]).size, "input to base").toBe(1);
      expect([pin("C3.1").y, pin("C3.2").y], "collector to output").toEqual([pin("Q1.C").y, pin("Q1.C").y]);
    }, 60000);
});

describe("rule 3: the emitter resistor is in the column, its bypass capacitor beside it", () => {
  for (const file of ["examples/amplifier.json", "tests/circuits/18-common-emitter.json"])
    test(file, async () => {
      const { pin } = await drawn(file);
      expect(pin("R4.1").x).toBe(pin("Q1.E").x);
      expect(pin("C2.1").x).toBeGreaterThan(pin("R4.1").x);
      expect(pin("C2.1").y).toBe(pin("R4.1").y);
    }, 60000);
});
