// M0 trial only: proves that ngspice and elkjs run in the browser. Replaced in M1.
import { Simulation } from "eecircuit-engine";

self.onmessage = async (event: MessageEvent<string>) => {
  try {
    const sim = new Simulation();
    await sim.start();
    sim.setNetList(event.data);
    const result = await sim.runSim();
    const errors = sim.getError();
    if (errors.length > 0) throw new Error(errors.join("; "));
    const values = result.variableNames.map((name, i) => `${name} = ${String(result.data[i]?.values[0])}`);
    self.postMessage({ ok: true, text: values.join(", ") });
  } catch (error) {
    self.postMessage({ ok: false, text: String(error) });
  }
};
