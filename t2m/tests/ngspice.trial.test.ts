import { Simulation } from "eecircuit-engine";
import { expect, test } from "vitest";

const divider = `divider trial
V1 in 0 9
R1 in out 1k
R2 out 0 2k
.op
.end`;

test("ngspice trial: 9 V over 1k and 2k gives 6 V", async () => {
  const sim = new Simulation();
  await sim.start();
  sim.setNetList(divider);
  const result = await sim.runSim();
  expect(sim.getError()).toEqual([]);
  const i = result.variableNames.findIndex((n) => n.toLowerCase() === "v(out)");
  expect(i).toBeGreaterThanOrEqual(0);
  const value = result.data[i]!.values[0];
  expect(value).toBeCloseTo(6, 3);
}, 60000);
