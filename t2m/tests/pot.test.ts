// An LED behind a potentiometer is judged with the potentiometer at its lowest resistance,
// wherever it happens to be set in the file.
import { expect, test } from "vitest";
import { checkRatings } from "../src/core/checks.ts";
import { build, load } from "../src/core/project.ts";
import { ngspice } from "../src/engine.ts";

const engine = ngspice();
// 9 V supply, a 10 k potentiometer set to one end or the other, and a red LED to ground.
async function led(opts: { nets: Record<string, string[]>; position?: number; ohms?: string; amps?: number; noConnect?: string[] }) {
  const part = (ref: string, type: string, extra: object) => ({ ref, board: "main", sheet: "1", type, evidence: "USER", ...extra });
  const has = (ref: string) => Object.values(opts.nets).some((pins) => pins.some((p) => p.startsWith(`${ref}.`)));
  const text = JSON.stringify({
    meta: { title: "t", rev: "A" }, boards: [{ id: "main", sheets: ["1"] }],
    parts: [
      part("V1", "vsource", { value: "9 V" }),
      part("RV1", "potentiometer", { value: "10k", position: opts.position ?? 1 }),
      ...(has("R1") ? [part("R1", "resistor", { value: opts.ohms ?? "1k", rating: { power_W: 1 } })] : []),
      part("D1", "led", { value: "red", model: "generic", ...(opts.amps && { rating: { current_A: opts.amps } }) }),
    ],
    nets: Object.entries(opts.nets).map(([name, pins]) => ({ name, board: "main", pins, evidence: "USER" })),
    ...(opts.noConnect && { no_connect: opts.noConnect }),
  });
  const { circuit, findings } = load(text);
  if (!circuit) throw new Error(JSON.stringify(findings));
  const built = await build(circuit, findings, engine);
  return checkRatings(built.circuit, built.sim).findings.find((f) => f.ref === "D1");
}
const noLimit = { status: "ERROR", problem: expect.stringContaining("no current limit"), calculation: expect.stringContaining("RV1") };

test("a potentiometer is the only thing in the way: ERROR, whichever side of the wiper and wherever it is set", async () => {
  for (const position of [0, 0.5, 1]) {
    expect(await led({ position, nets: { A: ["V1.p", "RV1.1"], X: ["RV1.2", "D1.A"], E: ["RV1.3"], GND: ["V1.n", "D1.K"] } })).toMatchObject(noLimit);
    expect(await led({ position, nets: { A: ["V1.p", "RV1.3"], X: ["RV1.2", "D1.A"], E: ["RV1.1"], GND: ["V1.n", "D1.K"] } })).toMatchObject(noLimit);
  }
}, 60000);
test("wiper of a potentiometer across the supply: at the top the LED is straight across it", async () => {
  expect(await led({ position: 0, nets: { A: ["V1.p", "RV1.1"], X: ["RV1.2", "D1.A"], GND: ["V1.n", "D1.K", "RV1.3"] } })).toMatchObject(noLimit);
}, 30000);
test("the whole track in series (wiper not used) does limit: no such error", async () => {
  expect(await led({ amps: 0.02, noConnect: ["RV1.2"], nets: { A: ["V1.p", "RV1.1"], X: ["RV1.3", "D1.A"], GND: ["V1.n", "D1.K"] } })).toBeUndefined();
}, 30000);
test("with a resistor too, the current is taken with the potentiometer at its lowest", async () => {
  const nets = { A: ["V1.p", "R1.1"], B: ["R1.2", "RV1.1"], X: ["RV1.2", "D1.A"], E: ["RV1.3"], GND: ["V1.n", "D1.K"] };
  // Set to 10 k it draws under 1 mA, but turned to zero only 100 Ω is left: about 70 mA.
  expect(await led({ nets, ohms: "100", amps: 0.02 })).toMatchObject({ status: "ERROR", calculation: expect.stringContaining("RV1 at position 0") });
  expect(await led({ nets, ohms: "1k", amps: 0.02 })).toBeUndefined(); // about 7 mA at the most
  expect(await led({ nets, ohms: "1k" })).toMatchObject({ status: "CANNOT CHECK", calculation: expect.stringMatching(/I = [67](\.\d+)? mA/) });
}, 60000);
