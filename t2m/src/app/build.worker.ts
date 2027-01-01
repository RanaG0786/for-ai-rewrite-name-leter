// Runs the whole path off the screen thread, so the page never freezes.
import { build, load } from "../core/project.ts";
import { ngspice } from "../engine.ts";

const engine = ngspice();

self.onmessage = async (event: MessageEvent<string>) => {
  try {
    const { circuit, findings } = load(event.data);
    self.postMessage({ findings, built: circuit ? await build(circuit, findings, engine) : null });
  } catch (error) {
    self.postMessage({ findings: [], built: null, crash: String(error) });
  }
};
