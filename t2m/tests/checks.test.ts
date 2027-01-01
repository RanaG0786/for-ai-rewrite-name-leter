// Rating checks (first part of M3). A rating is never assumed: without one, the answer is CANNOT CHECK.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { checkRatings } from "../src/core/checks.ts";
import { build, load } from "../src/core/project.ts";
import { ngspice } from "../src/engine.ts";

const engine = ngspice();
type P = [ref: string, type: string, value: string | undefined, pins: string[], extra?: object];
// A small circuit: each part names the net on each of its pins.
function circuit(parts: P[]) {
  const nets = new Map<string, string[]>();
  const list = parts.map(([ref, type, value, pins, extra]) => {
    const names = { vsource: ["p", "n"], led: ["A", "K"], diode: ["A", "K"], npn: ["C", "B", "E"] }[type] ?? ["1", "2"];
    pins.forEach((net, i) => nets.set(net, [...(nets.get(net) ?? []), `${ref}.${names[i]}`]));
    return { ref, board: "main", sheet: "1", type, ...(value !== undefined && { value }), evidence: "USER", ...extra };
  });
  const text = JSON.stringify({ meta: { title: "t", rev: "A" }, boards: [{ id: "main", sheets: ["1"] }], parts: list,
    nets: [...nets].map(([name, pins]) => ({ name, board: "main", pins, evidence: "USER" })) });
  const loaded = load(text);
  if (!loaded.circuit) throw new Error(JSON.stringify(loaded.findings));
  return loaded;
}
async function check(parts: P[]) {
  const { circuit: c, findings } = circuit(parts);
  const built = await build(c!, findings, engine);
  return checkRatings(built.circuit, built.sim);
}
const across = (volts: string, ohms: string, watts?: number): P[] => [
  ["V1", "vsource", volts, ["A", "GND"]], ["R1", "resistor", ohms, ["A", "GND"], watts === undefined ? {} : { rating: { power_W: watts } }]];
const capacitor = (volts: string, rated?: number): P[] => [
  ["V1", "vsource", volts, ["A", "GND"]], ["R1", "resistor", "1M", ["A", "GND"], { rating: { power_W: 1 } }],
  ["C1", "capacitor", "100n", ["A", "GND"], rated === undefined ? {} : { rating: { voltage_V: rated } }]];
const led = (between: P[], extra: object = { model: "generic" }): P[] => [
  ["V1", "vsource", "9 V", ["A", "GND"]], ...between, ["D1", "led", "red", ["X", "GND"], extra]];

describe("resistor power", () => {
  test("G4: 12 V across a 100 ohm, 0.25 W resistor is 1.44 W, ERROR", async () => {
    const [found] = (await check(across("12 V", "100", 0.25))).findings;
    expect(found).toMatchObject({ ref: "R1", status: "ERROR" });
    expect(found!.calculation).toContain("12 V × 12 V / 100 Ω = 1.44 W");
    expect(found!.calculation).toContain("576 % of its 0.25 W rating");
    expect(found!.fix).toContain("at least 2.4 W");
  }, 30000);
  test("warns above 60 %, errors above 100 %, silent at or below 60 %", async () => {
    const status = async (watts: number) => (await check(across("10 V", "100", watts))).findings[0]?.status ?? "OK"; // 1 W
    expect(await status(2)).toBe("OK");
    expect(await status(1 / 0.6)).toBe("OK");
    expect(await status(1.5)).toBe("WARNING");
    expect(await status(1)).toBe("WARNING");
    expect(await status(0.99)).toBe("ERROR");
  }, 60000);
  test("no rating: CANNOT CHECK, with the power that has to be covered", async () => {
    const [found] = (await check(across("12 V", "100"))).findings;
    expect(found).toMatchObject({ ref: "R1", status: "CANNOT CHECK" });
    expect(found!.problem).toContain("no power rating");
    expect(found!.calculation).toContain("1.44 W");
  }, 30000);
});

describe("capacitor voltage", () => {
  test("warns above 70 %, errors above 100 %, needs a rating", async () => {
    const of = async (volts: string, rated?: number) => (await check(capacitor(volts, rated))).findings.find((f) => f.ref === "C1");
    expect(await of("10 V", 16)).toBeUndefined();
    expect(await of("7 V", 10)).toBeUndefined();
    expect((await of("12 V", 16))!.status).toBe("WARNING");
    expect((await of("20 V", 16))!.status).toBe("ERROR");
    expect((await of("-20 V", 16))!.status).toBe("ERROR");
    expect((await of("5 V"))!.status).toBe("CANNOT CHECK");
  }, 90000);
});

describe("LED current limit", () => {
  const of = async (parts: P[]) => (await check(parts)).findings.find((f) => f.ref === "D1");
  test("straight across a supply, or only through a switch or a diode: ERROR", async () => {
    expect(await of(led([["R9", "resistor", "1k", ["A", "GND"]]], {}))).not.toMatchObject({ status: "ERROR" }); // X floats
    const direct: P[] = [["V1", "vsource", "9 V", ["A", "GND"]], ["D1", "led", "red", ["A", "GND"]]];
    expect(await of(direct)).toMatchObject({ status: "ERROR", problem: expect.stringContaining("no current limit") });
    expect(await of(led([["S1", "switch", undefined, ["A", "X"], { state: "open" }]]))).toMatchObject({ status: "ERROR" });
    expect(await of(led([["D2", "diode", "1N4148", ["A", "X"], { model: "generic" }]]))).toMatchObject({ status: "ERROR" });
  }, 60000);
  test("through a transistor with no resistor in the chain: ERROR", async () => {
    expect(await of([["V1", "vsource", "9 V", ["A", "GND"]], ["D1", "led", "red", ["A", "C"]], ["Q1", "npn", "BC547", ["C", "B", "GND"], { model: "generic" }],
      ["R1", "resistor", "10k", ["A", "B"]]])).toMatchObject({ status: "ERROR" });
  }, 30000);
  test("with a series resistor: no error; current is only judged against a given rating", async () => {
    const series = (extra: object) => led([["R1", "resistor", "1k", ["A", "X"], { rating: { power_W: 0.25 } }]], { model: "generic", ...extra });
    expect(await of(series({}))).toMatchObject({ status: "CANNOT CHECK", problem: expect.stringContaining("no current rating") });
    expect(await of(series({ rating: { current_A: 0.02 } }))).toBeUndefined();
    expect(await of(series({ rating: { current_A: 0.001 } }))).toMatchObject({ status: "ERROR" });
  }, 60000);
  test("the wrong way round is not called unlimited", async () => {
    expect((await of([["V1", "vsource", "9 V", ["A", "GND"]], ["D1", "led", "red", ["GND", "A"]]]))?.status).not.toBe("ERROR");
  }, 30000);
});

describe("no simulation and good circuits", () => {
  test("NE555 cannot be simulated: CANNOT CHECK, never an error", async () => {
    const { circuit: c } = load(readFileSync("examples/ne555.json", "utf8"));
    const built = await build(c!, [], engine), result = checkRatings(built.circuit, built.sim);
    expect(built.sim.status).toBe("NOT RUN");
    expect(result.findings.length).toBeGreaterThan(0);
    expect(new Set(result.findings.map((f) => f.status))).toEqual(new Set(["CANNOT CHECK"]));
    expect(result.findings.find((f) => f.ref === "R1")!.problem).toContain("not simulated");
  }, 60000);
  const files = ["examples", "tests/circuits"].flatMap((d) => readdirSync(d).map((f) => `${d}/${f}`));
  test(`no false errors or warnings in ${files.length} good circuits, with and without ample ratings`, async () => {
    for (const file of files) {
      const data = JSON.parse(readFileSync(file, "utf8"));
      for (const rated of [false, true]) {
        if (rated) for (const p of data.parts) p.rating = { power_W: 100, voltage_V: 1000, current_A: 10 };
        const { circuit: c } = load(JSON.stringify(data));
        const built = await build(c!, [], engine);
        const bad = checkRatings(built.circuit, built.sim).findings.filter((f) => f.status !== "CANNOT CHECK");
        expect(bad.map((f) => `${f.ref}: ${f.problem}`), file).toEqual([]);
      }
    }
  }, 300000);
  test("the manual lists the results", async () => {
    const { circuit: c, findings } = circuit(across("12 V", "100", 0.25));
    const built = await build(c!, findings, engine);
    expect(built.manual).toContain("Rating checks");
    expect(built.manual).toContain("1.44 W");
    expect(built.manual).toContain("ERROR");
  }, 30000);
});
