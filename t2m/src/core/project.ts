// The whole path: text -> check -> draw -> simulate -> manual.
import { faults } from "./faults.ts";
import { hashOf } from "./canonical.ts";
import type { Drawing } from "./draw.ts";
import { drawAny } from "./flow.ts";
import { parseJson } from "./json.ts";
import { checkDrawing } from "./roundtrip.ts";
import { manual } from "./manual.ts";
import type { Circuit, Finding } from "./model.ts";
import { checkGoals, simulate, type Engine, type GoalResult, type SimResult } from "./sim.ts";
import { makeDeck, withAnalysis } from "./spice.ts";
import { validate } from "./validate.ts";

export function load(text: string): { circuit?: Circuit; findings: Finding[] } {
  const json = parseJson(text);
  if (json.ok) return validate(json.data);
  return { findings: [{ code: "BAD_JSON", severity: "error", where: "file", message: json.why, fix: "check commas, quotes and brackets" }] };
}

export interface Built {
  hash: string; drawing: Drawing; screen: Drawing; spice: string; sim: SimResult; goals: GoalResult[]; manual: string;
}

// screenWidth: lay the on-screen drawing out for that width. Files are always laid out the same way.
export async function build(circuit: Circuit, findings: Finding[], engine: Engine, screenWidth?: number): Promise<Built> {
  const hash = hashOf(circuit);
  const drawing = await drawAny(circuit);
  const screen = screenWidth ? await drawAny(circuit, screenWidth) : drawing;
  const wrong = [...checkDrawing(circuit, drawing.svg), ...checkDrawing(circuit, screen.svg)];
  if (wrong.length) throw new Error(`the drawing does not match the circuit, so nothing is exported: ${wrong[0]}`);
  const sim = await simulate(circuit, engine);
  const goals = checkGoals(circuit, sim);
  return {
    hash, drawing, screen, sim, goals,
    spice: withAnalysis(makeDeck(circuit), ".op"),
    manual: manual(circuit, hash, drawing.svg, sim, goals, findings, await faults(circuit, sim, engine)),
  };
}
