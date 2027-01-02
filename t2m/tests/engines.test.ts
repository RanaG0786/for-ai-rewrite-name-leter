import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { drawWith } from "../src/app/engines.ts";
import { load } from "../src/core/project.ts";

const skin = readFileSync("node_modules/netlistsvg/lib/analog.svg", "utf8");
const files = [...readdirSync("examples").map((f) => `examples/${f}`), "problem/ca869k.json", "problem/diffpair.json", "problem/vshunt-circuit.json", "tests/chips/boost.json", "tests/chips/buck.json"]
  .filter((f) => f.endsWith(".json"));

describe.each(["netlistdraw", "netlistsvg", "tscircuit"] as const)("%s engine", (engine) => {
  it.each(files)("draws every part of %s", async (file) => {
    const circuit = load(readFileSync(file, "utf8")).circuit!;
    const drawing = await drawWith(engine, circuit, skin);
    expect(drawing.svg).toMatch(/^\s*(<\?xml[^>]*>\s*)?<svg/);
    expect(drawing.missing).toEqual([]);
  }, 30000);
});
