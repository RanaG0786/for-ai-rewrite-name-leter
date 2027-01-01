// Rotate, undo/redo and saved places. None of it may change the circuit.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, test } from "vitest";
import { answer, move } from "../src/app/answer.ts";
import { dragged } from "../src/app/pick.ts";
import { fresh, push, redo, rotated, stored, undo, usable } from "../src/app/places.ts";
import { parseLayout } from "../src/core/layout.ts";
import type { Built } from "../src/core/project.ts";
import { checkDrawing } from "../src/core/roundtrip.ts";
import { ngspice } from "../src/engine.ts";

const engine = ngspice();
const text = (name: string) => readFileSync(`examples/${name}.json`, "utf8");
let built: Built;
const pin = (b: Built, key: string) => b.drawing.parts.find((p) => p.ref === key.split(".")[0])!.pins[key.split(".")[1]!]!;
const ok = (r: Awaited<ReturnType<typeof move>>) => { if (!("built" in r)) throw new Error(r.blocked.join("; ")); return r.built; };
beforeAll(async () => { built = (await answer(text("amplifier"), engine)).built!; }, 60000);

describe("rotate", () => {
  test("turns a part 90° each time; four turns give the automatic drawing back", async () => {
    let moves = rotated([], "R5"), b = ok(await move(built, moves));
    expect(moves).toEqual([{ ref: "R5", turn: 90 }]);
    expect(pin(built, "R5.1").x).toBe(pin(built, "R5.2").x); // stood upright
    expect(pin(b, "R5.1").y).toBe(pin(b, "R5.2").y); // now lies flat
    expect(checkDrawing(built.circuit, b.drawing.svg)).toEqual([]);
    expect(b.circuit).toEqual(built.circuit);
    for (let i = 0; i < 3; i++) moves = rotated(moves, "R5");
    expect(moves).toEqual([]);
    expect(ok(await move(b, moves)).drawing.svg).toBe(built.drawing.svg);
  }, 60000);
  test("keeps the place of a dragged part, and dragging keeps the turn", () => {
    const auto = built.drawing.auto!, there = dragged(auto, rotated([], "R5"), "R5", 50, 0);
    expect(there).toEqual([{ ref: "R5", x: auto.get("R5")!.x + 50, y: auto.get("R5")!.y, turn: 90 }]);
    expect(rotated(there, "R5")[0]).toMatchObject({ x: there[0]!.x, turn: 180 });
  });
  test("a chip cannot be turned, and says so", async () => {
    const chip = (await answer(text("ne555"), engine)).built!;
    const r = await move(chip, [{ ref: "U1", turn: 90 }]);
    expect("blocked" in r && r.blocked[0]).toMatch(/U1 cannot be turned/);
  }, 60000);
  test("a layout file may hold a turn", () => expect(parseLayout('{"positions":[{"ref":"R1","turn":270}]}')).toEqual([{ ref: "R1", turn: 270 }]));
});

describe("undo and redo", () => {
  test("step back and forward through moves, turns and reset", () => {
    const a = rotated([], "R1"), b = rotated(a, "R2");
    let h = push(push(push(fresh([]), a), b), []); // turn, turn, reset
    h = undo(h)!;
    expect(h.now).toEqual(b);
    h = undo(h)!;
    expect(h.now).toEqual(a);
    expect(redo(h)!.now).toEqual(b);
    expect(push(h, []).future).toEqual([]); // a new change drops what was undone
    expect(undo(fresh([]))).toBeNull();
    expect(redo(fresh([]))).toBeNull();
  });
});

describe("saved places", () => {
  test("only for parts that still exist and are still the same kind; others wait", () => {
    const moves = [{ ref: "R5", x: 900, y: 300 }, { ref: "C3", turn: 180 as const }];
    const saved = stored([{ ref: "Z9", type: "resistor", x: 1, y: 1 }], built.circuit, moves);
    expect(saved.map((p) => p.ref)).toEqual(["Z9", "R5", "C3"]);
    expect(usable(saved, built.circuit)).toEqual(moves);
    const changed = { ...built.circuit, parts: built.circuit.parts.filter((p) => p.ref !== "C3").map((p) => (p.ref === "R5" ? { ...p, type: "capacitor" as const } : p)) };
    expect(usable(saved, changed)).toEqual([]);
    expect(stored(saved, changed, []).map((p) => p.ref)).toEqual(["Z9", "R5", "C3"]);
  });
  test("are used by the next Check and draw, with new parts placed automatically", async () => {
    const saved = { "Common emitter amplifier": stored([], built.circuit, dragged(built.drawing.auto!, [], "R5", 300, 0)) };
    const again = await answer(text("amplifier"), engine, saved);
    expect(pin(again.built!, "R5.1").x - pin(built, "R5.1").x).toBe(300);
    // Add a second load; the moved one stays.
    const more = JSON.parse(text("amplifier"));
    more.parts.push({ ...more.parts.find((p: { ref: string }) => p.ref === "R5"), ref: "R9" });
    for (const net of more.nets) for (const [k, end] of [["1", "OUT"], ["2", "GND"]]) if (net.name === end) net.pins.push(`R9.${k}`);
    const edited = await answer(JSON.stringify(more), engine, saved);
    expect(edited.stuck).toBeUndefined();
    expect(edited.built!.drawing.parts.some((p) => p.ref === "R9")).toBe(true);
    expect(edited.moves).toEqual(usable(saved["Common emitter amplifier"], edited.built!.circuit));
    // A circuit with another title is not touched by them.
    const other = await answer(text("amplifier").replace("Common emitter amplifier", "Another"), engine, saved);
    expect(other.moves).toEqual([]);
  }, 60000);
  test("that cannot be wired are reported, and the automatic drawing is shown", async () => {
    const auto = built.drawing.auto!;
    const saved = { "Common emitter amplifier": stored([], built.circuit, [{ ref: "R2", x: auto.get("R1")!.x, y: auto.get("R1")!.y }]) };
    const again = await answer(text("amplifier"), engine, saved);
    expect(again.stuck!.join()).toMatch(/R1 and R2/);
    expect(again.built!.drawing.svg).toBe(built.drawing.svg);
    expect(again.moves).toHaveLength(1); // still there until reset
  }, 60000);
});

// Boxes of all words in a drawing, by the same rough letter width the drawing code uses.
const words = (svg: string) => [...svg.slice(svg.indexOf("<g data-board=")).matchAll(/<text x="([-\d.]+)" y="([-\d.]+)" text-anchor="(\w+)"[^>]*>([^<]*)</g)].map((m) => {
  const w = m[4]!.length * 7, x = +m[1]! - (m[3] === "middle" ? w / 2 : m[3] === "end" ? w : 0);
  return { word: m[4]!, x1: x, x2: x + w, y1: +m[2]! - 9, y2: +m[2]! + 1 };
});

test("no word is printed over another after parts are turned", async () => {
  for (const turns of [{ R4: 90 }, { Q1: 180 }, { R5: 90, Q1: 180, C3: 180 }] as Record<string, 90 | 180>[]) {
    const b = ok(await move(built, Object.entries(turns).map(([ref, turn]) => ({ ref, turn }))));
    const all = words(b.drawing.svg);
    const over = all.flatMap((a, i) => all.slice(i + 1).filter((o) => a.x1 < o.x2 && o.x1 < a.x2 && a.y1 < o.y2 && o.y1 < a.y2).map((o) => `${a.word} / ${o.word}`));
    expect(over, JSON.stringify(turns)).toEqual([]);
  }
}, 60000);
