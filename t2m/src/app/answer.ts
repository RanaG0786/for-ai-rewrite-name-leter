// What one press of "Check and draw" sends back to the screen.
import { build, load } from "../core/project.ts";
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
