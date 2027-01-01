// Runs the whole path off the screen thread, so the page never freezes.
import ELK from "elkjs/lib/elk-api.js";
import LayoutWorker from "elkjs/lib/elk-worker.min.js?worker";
import { useLayoutEngine } from "../core/flow.ts";
import { build, load } from "../core/project.ts";
import { ngspice } from "../engine.ts";

const engine = ngspice();
useLayoutEngine(new ELK({ workerFactory: () => new LayoutWorker() }));

self.onmessage = async (event: MessageEvent<{ text: string; width: number }>) => {
  try {
    const { circuit, findings } = load(event.data.text);
    self.postMessage({ findings, built: circuit ? await build(circuit, findings, engine, event.data.width) : null });
  } catch (error) {
    self.postMessage({ findings: [], built: null, crash: String(error) });
  }
};
