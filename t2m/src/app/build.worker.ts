// Runs the whole path off the screen thread, so the page never freezes.
import ELK from "elkjs/lib/elk-api.js";
import LayoutWorker from "elkjs/lib/elk-worker.min.js?worker";
import { useLayoutEngine } from "../core/flow.ts";
import { answer } from "./answer.ts";
import { ngspice } from "../engine.ts";

const engine = ngspice();
useLayoutEngine(new ELK({ workerFactory: () => new LayoutWorker() }));

self.onmessage = async (event: MessageEvent<{ text: string }>) => {
  self.postMessage(await answer(event.data.text, engine));
};
