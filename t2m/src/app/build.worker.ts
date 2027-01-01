// Runs the whole path off the screen thread, so the page never freezes.
import ELK from "elkjs/lib/elk-api.js";
import LayoutWorker from "elkjs/lib/elk-worker.min.js?worker";
import { useLayoutEngine } from "../core/flow.ts";
import type { Move } from "../core/layout.ts";
import type { Saved } from "./places.ts";
import type { Built } from "../core/project.ts";
import { answer, move } from "./answer.ts";
import { ngspice } from "../engine.ts";

const engine = ngspice();
useLayoutEngine(new ELK({ workerFactory: () => new LayoutWorker() }));

let last: Built | null = null; // what moves are applied to

// "id" comes back with the reply, so that the screen can drop a reply that is no longer wanted.
self.onmessage = async ({ data }: MessageEvent<{ id: number; text?: string; saved?: Saved; moves?: Move[] }>) => {
  if (data.text !== undefined) {
    const reply = await answer(data.text, engine, data.saved);
    last = reply.built;
    self.postMessage({ id: data.id, answer: reply });
  } else if (last) self.postMessage({ id: data.id, moved: await move(last, data.moves!) });
};
