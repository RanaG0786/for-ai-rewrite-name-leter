// Drawing quality, one rule at a time. The tests name parts; the program that draws may not.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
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

