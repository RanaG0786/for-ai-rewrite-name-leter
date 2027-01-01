// What one press of "Check and draw" sends back to the screen.
import type { Move } from "../core/layout.ts";
import { build, load, redraw, type Built } from "../core/project.ts";
import { DrawingError } from "../core/roundtrip.ts";
import type { Engine } from "../core/sim.ts";
import { usable, type Saved } from "./places.ts";
import type { Answer } from "./Results.tsx";

// saved: places the user chose before. Where they can no longer be wired, the automatic drawing is
// returned with the reasons in "stuck".
export async function answer(text: string, engine: Engine, saved: Saved = {}): Promise<Answer> {
  let findings: Answer["findings"] = [];
  try {
    const loaded = load(text);
    findings = loaded.findings;
    if (!loaded.circuit) return { findings, built: null };
    const built = await build(loaded.circuit, findings, engine);
    const moves = usable(saved[built.circuit.meta.title] ?? [], built.circuit);
    const result = moves.length ? await move(built, moves) : { built };
    return "built" in result ? { findings, built: result.built, moves } : { findings, built, moves, stuck: result.blocked };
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
