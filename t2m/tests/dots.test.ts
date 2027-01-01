import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { drawAny } from "../src/core/flow.ts";
import { parseLayout } from "../src/core/layout.ts";
import { load } from "../src/core/project.ts";
import { checkDrawing } from "../src/core/roundtrip.ts";
import { route, type Point, type Terminal } from "../src/core/route.ts";
import type { Circuit } from "../src/core/model.ts";

// A circuit of resistors and a hand-written drawing of it, to test the checker alone.
const circuit = (nets: string[][]) => ({
  parts: [...new Set(nets.flat().map((pin) => pin.split(".")[0]!))].map((ref) => ({ ref, board: "b", type: "resistor" })),
  nets: nets.map((pins, i) => ({ name: `N${i}`, board: "b", pins })),
}) as unknown as Circuit;
const drawing = (pins: Record<string, [number, number]>, wires: number[][], dots: [number, number][] = []) =>
  `<svg><g data-board="b">${wires.map(([a, b, c, d]) => `<path class="w" d="M${a} ${b}L${c} ${d}"/>`).join("")}` +
  dots.map(([x, y]) => `<circle class="dot" cx="${x}" cy="${y}" r="4"/>`).join("") +
  Object.entries(pins).map(([p, [x, y]]) => `<g data-pin="${p}" data-at="${x} ${y}"></g>`).join("") + "</g></svg>";

const tee = circuit([["R1.2", "R2.1", "R3.1"]]);
const teePins: Record<string, [number, number]> = { "R1.1": [-90, 0], "R1.2": [0, 0], "R2.1": [100, 0], "R2.2": [190, 0], "R3.1": [100, 50], "R3.2": [100, 140] };
const teeWires = [[0, 0, 100, 0], [100, 0, 100, 50]];
const cross = circuit([["R1.2", "R2.1"], ["R3.2", "R4.1"]]);
const crossPins: Record<string, [number, number]> = { "R1.1": [-90, 50], "R1.2": [0, 50], "R2.1": [100, 50], "R2.2": [190, 50], "R3.1": [50, -90], "R3.2": [50, 0], "R4.1": [50, 100], "R4.2": [50, 190] };
const crossWires = [[0, 50, 100, 50], [50, 0, 50, 100]];

describe("junction dots", () => {
  test("[W1] two wires and a pin lead without a dot is a fault", () => {
    expect(checkDrawing(tee, drawing(teePins, teeWires))).toEqual(["a junction has no dot at 100,0"]);
    expect(checkDrawing(tee, drawing(teePins, teeWires, [[100, 0]]))).toEqual([]);
  });

  test("[W1] a dot where two wires only cross is a fault", () => {
    expect(checkDrawing(cross, drawing(crossPins, crossWires))).toEqual([]);
    expect(checkDrawing(cross, drawing(crossPins, crossWires, [[50, 50]]))).toContain("a dot sits where two wires only cross at 50,50");
  });

  test("[W1] vshunt after moving: the junction at R_out's pin has its dot", async () => {
    const c = load(readFileSync("problem/vshunt-circuit.json", "utf8")).circuit!;
    const d = await drawAny(c, 2400, parseLayout(readFileSync("problem/vshunt-layout.json", "utf8")));
    const at = d.parts.find((p) => p.ref === "R_out")!.pins["1"]!;
    expect(d.svg).toContain(`<circle class="dot" cx="${at.x}" cy="${at.y}"`);
  }, 30000);
});

const pin = (x: number, y: number, dx: number, dy: number): Terminal => ({ at: { x, y }, out: { x: dx, y: dy } });
const cells = (wire: [Point, Point][]) => wire.flatMap(([a, b]) => {
  const n = (Math.abs(b.x - a.x) + Math.abs(b.y - a.y)) / 5;
  return Array.from({ length: n + 1 }, (_, i) => `${a.x + ((b.x - a.x) * i) / (n || 1)},${a.y + ((b.y - a.y) * i) / (n || 1)}`);
});

describe("pins close together", () => {
  test("[W1] two nets whose pins face each other 20 px apart never touch", () => {
    const out = route([["A", [pin(0, 0, 1, 0), pin(0, 100, 1, 0)]], ["B", [pin(20, 0, -1, 0), pin(20, 100, -1, 0)]]], [], [])!;
    const a = new Set(cells(out.get("A")!));
    expect(cells(out.get("B")!).filter((p) => a.has(p))).toEqual([]);
  });

  test("[W1] pins too close to wire apart are reported, not joined", () => {
    const why: string[] = [];
    expect(route([["A", [pin(0, 0, 1, 0), pin(0, 100, 1, 0)]], ["B", [pin(5, 0, -1, 0), pin(100, 100, -1, 0)]]], [], [], why)).toBeNull();
    expect(why.length).toBe(1);
  });

  test("[W1] a wire does not cross right next to a pin when there is another way", () => {
    // B runs from top to bottom past A's pin at (0,50); the cheapest straight path is 5 px from it.
    const out = route([["A", [pin(0, 50, 1, 0), pin(100, 50, -1, 0)]], ["B", [pin(5, 0, 0, 1), pin(5, 100, 0, -1)]]], [], [])!;
    const a = new Set(cells(out.get("A")!));
    for (const p of cells(out.get("B")!).filter((q) => a.has(q))) {
      const x = Number(p.split(",")[0]);
      expect(Math.min(x, 100 - x)).toBeGreaterThan(15);
    }
  });
});
