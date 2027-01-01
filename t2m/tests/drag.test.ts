// Dragging a part: the drawing is rewired and checked, the circuit never changes, and a bad spot is refused.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, test } from "vitest";
import { answer, move } from "../src/app/answer.ts";
import { dragged, partAt } from "../src/app/pick.ts";
import type { Built } from "../src/core/project.ts";
import { checkDrawing } from "../src/core/roundtrip.ts";
import { ngspice } from "../src/engine.ts";

const engine = ngspice();
let built: Built;
const load = async (name: string) => (await answer(readFileSync(`examples/${name}.json`, "utf8"), engine)).built!;
const centre = (b: Built, ref: string) => { const p = b.drawing.parts.find((q) => q.ref === ref)!; return { x: p.x + p.w / 2, y: p.y + p.h / 2 }; };

describe("dragging a part", () => {
  beforeAll(async () => { built = await load("amplifier"); }, 60000);

  test("finds the part under a finger, and nothing in empty space", () => {
    expect(partAt(built.drawing.parts, centre(built, "R5"), 8)).toBe("R5");
    expect(partAt(built.drawing.parts, { x: 5, y: 5 }, 8)).toBeNull();
  });
  test("adds the distance dragged to where the part was, on the 5 px grid", () => {
    const spots = built.drawing.spots!, from = spots.get("R5")!;
    const once = dragged(spots, [], "R5", 52, -1);
    expect(once).toEqual([{ ref: "R5", x: from.x + 50, y: from.y }]);
    expect(dragged(spots, once, "R5", 0, 30)).toEqual([{ ref: "R5", x: from.x + 50, y: from.y + 30 }]);
  });
  test("rewires, keeps the circuit, moves only that part, and updates the manual", async () => {
    const circuit = structuredClone(built.circuit);
    const moved = await move(built, dragged(built.drawing.spots!, [], "R5", 100, 0));
    if (!("built" in moved)) throw new Error(moved.blocked.join());
    expect(checkDrawing(circuit, moved.built.drawing.svg)).toEqual([]);
    expect(moved.built.circuit).toEqual(circuit);
    expect(moved.built.hash).toBe(built.hash);
    expect(centre(moved.built, "R5").x - centre(built, "R5").x).toBe(100);
    expect(centre(moved.built, "R3")).toEqual(centre(built, "R3"));
    expect(moved.built.manual).toContain(moved.built.drawing.svg);
    // Reset: no moves gives back the automatic drawing exactly.
    const reset = await move(moved.built, []);
    expect("built" in reset && reset.built.drawing.svg).toBe(built.drawing.svg);
  }, 60000);
  test("refuses a part dropped on another one, and says why", async () => {
    const a = built.drawing.spots!.get("R2")!, b = built.drawing.spots!.get("R1")!;
    const result = await move(built, dragged(built.drawing.spots!, [], "R2", b.x - a.x, b.y - a.y));
    expect("blocked" in result && result.blocked.join(" ")).toMatch(/R1|R2/);
  }, 60000);
  test("says so when the drawing has no movable parts", async () => {
    const two = (await answer(readFileSync("tests/circuits/13-two-sheets.json", "utf8"), engine)).built!;
    const result = await move(two, [{ ref: two.circuit.parts[0]!.ref, x: 100, y: 100 }]);
    expect("blocked" in result && result.blocked[0]).toMatch(/cannot be moved/);
  }, 60000);
});
