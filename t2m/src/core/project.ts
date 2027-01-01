// The whole path: text -> check -> draw -> simulate -> manual.
import { faults, type Fault } from "./faults.ts";
import { hashOf } from "./canonical.ts";
import type { Drawing } from "./draw.ts";
import { drawAny } from "./flow.ts";
import { parseJson } from "./json.ts";
import type { Move } from "./layout.ts";
import { checkDrawing, DrawingError } from "./roundtrip.ts";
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
  findings: Finding[]; broken: Fault[]; // kept so the manual can be remade after a part is moved
  hash: string; circuit: Circuit; drawing: Drawing; spice: string; sim: SimResult; goals: GoalResult[]; manual: string;
}

export async function build(circuit: Circuit, findings: Finding[], engine: Engine): Promise<Built> {
  const hash = hashOf(circuit);
  const drawing = await drawAny(circuit);
  const wrong = checkDrawing(circuit, drawing.svg);
  if (wrong.length) throw new DrawingError(wrong);
  const sim = await simulate(circuit, engine);
  const goals = checkGoals(circuit, sim);
  const broken = await faults(circuit, sim, engine);
  return {
    findings, broken,
    hash, circuit, drawing, sim, goals,
    spice: withAnalysis(makeDeck(circuit), ".op"),
    manual: manual(circuit, hash, drawing.svg, sim, goals, findings, broken),
  };
}

// The same circuit with parts put elsewhere: rewired, checked, and the manual remade. Nothing is simulated
// again, because the circuit has not changed. Throws DrawingError if it cannot be drawn like that.
export async function redraw(built: Built, moves: Move[]): Promise<Built> {
  const { circuit, hash, sim, goals, findings, broken } = built;
  const drawing = await drawAny(circuit, undefined, moves, { spots: built.drawing.auto, lines: built.drawing.lines });
  const wrong = checkDrawing(circuit, drawing.svg);
  if (wrong.length) throw new DrawingError(wrong);
  return { ...built, drawing, manual: manual(circuit, hash, drawing.svg, sim, goals, findings, broken) };
}
