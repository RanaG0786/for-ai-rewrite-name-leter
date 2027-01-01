// What one press of "Check and draw" sends back to the screen.
import type { Move } from "../core/layout.ts";
import { build, load, redraw, type Built } from "../core/project.ts";
import { DrawingError } from "../core/roundtrip.ts";
import type { Engine } from "../core/sim.ts";
import type { Answer } from "./Results.tsx";

export async function answer(text: string, engine: Engine): Promise<Answer> {
  let findings: Answer["findings"] = [];
  try {
    const loaded = load(text);
    findings = loaded.findings;
    return { findings, built: loaded.circuit ? await build(loaded.circuit, findings, engine) : null };
  } catch (error) {
    if (error instanceof DrawingError) return { findings, built: null, blocked: error.reasons };
    return { findings, built: null, crash: String(error) };
  }
}

// What one drag (or "Reset to automatic") sends back: the new drawing, or why the part cannot go there.
export type Moved = { built: Built } | { blocked: string[] };

export async function move(built: Built, moves: Move[]): Promise<Moved> {
  try {
    return { built: await redraw(built, moves) };
  } catch (error) {
    return { blocked: error instanceof DrawingError ? [...error.reasons] : [String(error)] };
  }
}
