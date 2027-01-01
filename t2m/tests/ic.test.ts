// Chips drawn from their own pin table.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { draw } from "../src/core/draw.ts";
import { build, load } from "../src/core/project.ts";
import { checkDrawing } from "../src/core/roundtrip.ts";
import { ngspice } from "../src/engine.ts";

const raw = () => JSON.parse(readFileSync(new URL("../examples/ne555.json", import.meta.url), "utf8"));
const circuit = () => load(JSON.stringify(raw())).circuit!;

describe("NE555 from its pin table", () => {
  test("[G12] the box shows all eight pins with their numbers and names", () => {
    const d = draw(circuit());
    expect(Object.keys(d.parts.find((p) => p.ref === "U1")!.pins).sort()).toEqual(["1", "2", "3", "4", "5", "6", "7", "8"]);
    const chip = /<g data-ref="U1">(.*?)<\/g>/s.exec(d.svg)![1]!;
    for (const name of ["GND", "TRIG", "OUT", "RESET", "CTRL", "THRES", "DISCH", "VCC"]) expect(chip).toContain(`>${name}</text>`);
    expect(checkDrawing(circuit(), d.svg)).toEqual([]);
  });
  test("[G12] VCC is on top, GND at the bottom, OUT on the right", () => {
    const pins = draw(circuit()).parts.find((p) => p.ref === "U1")!.pins;
    expect(pins["8"]!.y).toBeLessThan(pins["3"]!.y);
    expect(pins["1"]!.y).toBeGreaterThan(pins["7"]!.y);
    expect(pins["3"]!.x).toBeGreaterThan(pins["2"]!.x);
  });
  test("the parts around the chip are joined to it by wires, not only by names", () => {
    const { svg } = draw(circuit());
    // Only the supply and the output are written as names.
    const names = new Set([...svg.matchAll(/data-net="([^"]*)"/g)].map((m) => m[1]));
    expect([...names].sort()).toEqual(["+9V", "OUT"]);
    const without = svg.replace(/<path class="w" d="[^"]*"\/>/, "");
    expect(checkDrawing(circuit(), without)).not.toEqual([]);
  });
  test("[G8] a drawing with one part removed fails the check", () => {
    const svg = draw(circuit()).svg;
    for (const ref of ["R2", "U1"]) {
      const without = svg.replace(new RegExp(`<g data-ref="${ref}">.*?(<g data-pin="[^"]*" data-at="[^"]*"></g>)+</g>`, "s"), "");
      expect(without).not.toContain(`data-ref="${ref}"`);
      expect(checkDrawing(circuit(), without).join()).toContain("does not show every pin");
    }
  });
  test("a chip is never simulated without a model", async () => {
    const built = await build(circuit(), [], ngspice());
    expect(built.sim.status).toBe("NOT RUN");
    expect(built.sim.why.join()).toContain("no model for U1 (NE555)");
  }, 60000);
  test("a chip without a pin table, or with a pin left open, is refused", () => {
    const noTable = raw();
    delete noTable.parts.find((p: { ref: string }) => p.ref === "U1").pin_table;
    expect(load(JSON.stringify(noTable)).findings.map((f) => f.where)).toContain("parts[1].pin_table");
    const open = raw();
    open.nets.find((n: { name: string }) => n.name === "CTL").pins = ["C2.1"];
    expect(load(JSON.stringify(open)).findings.map((f) => f.code)).toContain("PIN_UNUSED");
  });
});
