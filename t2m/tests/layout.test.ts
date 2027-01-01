import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { drawAny } from "../src/core/flow.ts";
import { parseLayout, type Move } from "../src/core/layout.ts";
import { load } from "../src/core/project.ts";
import { checkDrawing } from "../src/core/roundtrip.ts";

const file = "problem/vshunt-circuit.json";
const before = readFileSync(file);
const circuit = load(before.toString()).circuit!;
const moves = parseLayout(readFileSync("problem/vshunt-layout.json", "utf8"));
const dir = mkdtempSync(join(tmpdir(), "t2m-layout-"));

const cli = (...args: string[]) => spawnSync("node", ["cli/t2m.ts", ...args], { encoding: "utf8" });
const layoutFile = (name: string, positions: unknown) => {
  const path = join(dir, name);
  writeFileSync(path, JSON.stringify({ positions }));
  return path;
};

describe("parts moved with a layout file", () => {
  test("[W1] moved parts are where the file says, the rest stay, and the drawing reads back", async () => {
    const auto = await drawAny(circuit);
    const after = await drawAny(circuit, 2400, moves);
    expect(moves.map((m) => m.ref)).toEqual(["Rs_t2", "Ct2", "C_couple", "SW1"]);
    for (const m of moves) expect(after.spots!.get(m.ref), m.ref).toMatchObject({ x: m.x, y: m.y });
    for (const [ref, s] of after.spots!) {
      if (moves.some((m) => m.ref === ref)) continue;
      const was = auto.spots!.get(ref)!; // rounded to the router's 5 px grid
      expect(Math.max(Math.abs(s.x - was.x), Math.abs(s.y - was.y)), ref).toBeLessThanOrEqual(2);
    }
    expect(checkDrawing(circuit, after.svg)).toEqual([]);
    expect(after.svg).not.toBe(auto.svg);
  }, 30000);

  test("[W1] the command line draws it and leaves the circuit file byte-for-byte unchanged", () => {
    const out = join(dir, "ok.svg");
    const run = cli("draw", file, "--layout", "problem/vshunt-layout.json", "-o", out);
    expect(run.status, run.stdout + run.stderr).toBe(0);
    expect(existsSync(out)).toBe(true);
    expect(readFileSync(file).equals(before)).toBe(true);
  }, 30000);

  const blocked = (name: string, positions: Move[], why: RegExp) => {
    const out = join(dir, `${name}.svg`);
    const run = cli("draw", file, "--layout", layoutFile(`${name}.json`, positions), "-o", out);
    expect(run.status).toBe(1);
    expect(run.stdout).toContain("Drawing blocked. Nothing was written.");
    expect(run.stdout).toMatch(why);
    expect(run.stderr).toBe("");
    expect(existsSync(out)).toBe(false);
    expect(readFileSync(file).equals(before)).toBe(true);
  };

  test("[W1] command line: wiring fails", () => blocked("nopath", [{ ref: "SW1", x: 1465, y: 575 }], /no wire path could be found for net VOL_WIPER/), 30000);
  test("[W1] pins 20 px apart are wired without joining the two nets", async () => {
    const d = await drawAny(circuit, 2400, [{ ref: "SW1", x: 1450, y: 575 }]);
    expect(checkDrawing(circuit, d.svg)).toEqual([]);
  }, 30000);
  test("[W1] command line: parts on top of each other", () => blocked("clash", [{ ref: "SW1", x: 1485, y: 575 }], /C_couple and SW1 are on top of each other/), 30000);
  test("[W1] command line: a part that does not exist", () => blocked("unknown", [{ ref: "R99", x: 10, y: 10 }], /places R99, which is not in the circuit/), 30000);

  test("[W1] the output can never overwrite the circuit or the layout file", () => {
    const copy = join(dir, "circuit.json");
    writeFileSync(copy, before);
    const run = cli("draw", copy, "-o", copy);
    expect(run.status).toBe(2);
    expect(readFileSync(copy).equals(before)).toBe(true);
  });

  test("[W1] positions lists every part in the layout file's format", () => {
    const text = execFileSync("node", ["cli/t2m.ts", "positions", file], { encoding: "utf8" });
    expect(parseLayout(text).length).toBe(circuit.parts.length);
  }, 30000);
});
