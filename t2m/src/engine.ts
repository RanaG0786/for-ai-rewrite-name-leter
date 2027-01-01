// ngspice (WebAssembly). Used by the web worker, the command line and the tests.
import { Simulation } from "eecircuit-engine";
import type { Engine } from "./core/sim.ts";

export function ngspice(): Engine {
  let ready: Promise<Simulation> | null = null;
  return {
    async run(netlist) {
      ready ??= (async () => {
        const sim = new Simulation();
        await sim.start();
        return sim;
      })();
      const sim = await ready;
      sim.setNetList(netlist);
      const result = await sim.runSim(); // throws if the run could not finish
      return { names: result.variableNames, columns: result.data.map((d) => d.values) };
    },
  };
}
