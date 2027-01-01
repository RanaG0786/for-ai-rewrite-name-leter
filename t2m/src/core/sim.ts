// Runs the deck through an engine that the caller supplies, and reads the numbers.
import { netKey, makeDeck, withAnalysis, type Deck } from "./spice.ts";
import type { Circuit } from "./model.ts";

export type Sample = number | { real: number; img: number };
export interface RunData { names: string[]; columns: Sample[][] }
export interface Engine { run(netlist: string): Promise<RunData> }

export interface PartResult { volts: number; amps: number | null; watts: number | null }
export interface SimResult {
  status: "SIMULATED" | "NOT RUN";
  why: string[];
  netVolts: Record<string, number>; // "board/net" -> DC volts
  parts: Record<string, PartResult>;
  ac: { freq: number[]; gain: Record<string, number[]> } | null; // magnitude in volts
}
export interface GoalResult {
  net: string; board: string; kind: string; target: number; tolPct: number;
  found: number | null; status: "PASS" | "FAIL" | "NOT CHECKED";
}

const column = (data: RunData, name: string): Sample[] | undefined =>
  data.columns[data.names.findIndex((n) => n.toLowerCase() === name.toLowerCase())];
const real = (s: Sample): number => (typeof s === "number" ? s : s.real);
const magnitude = (s: Sample): number => (typeof s === "number" ? Math.abs(s) : Math.hypot(s.real, s.img));

const notRun = (why: string[]): SimResult =>
  ({ status: "NOT RUN", why, netVolts: {}, parts: {}, ac: null });

export async function simulate(c: Circuit, engine: Engine): Promise<SimResult> {
  const deck = makeDeck(c);
  if (deck.blocked.length) return notRun(deck.blocked);
  try {
    const result = readOp(c, deck, await engine.run(withAnalysis(deck, ".op")));
    if (c.parts.some((p) => p.acV)) result.ac = readAc(deck, await engine.run(withAnalysis(deck, ".ac dec 200 0.1 10MEG")));
    return result;
  } catch (error) {
    const log = error instanceof Error ? error.message : String(error);
    const reason = /(?:Fatal error|Error):(?! Simulation produced)\s*([^\n]+)/.exec(log)?.[1] ?? log.split("\n")[0]!;
    return notRun([`the simulator stopped: ${reason.replace(/^Warning: /, "").slice(0, 200)}`]);
  }
}

function readOp(c: Circuit, deck: Deck, data: RunData): SimResult {
  const nodeVolts = (id: string): number => {
    if (id === "0") return 0;
    const v = column(data, `v(${id})`)?.[0];
    if (v === undefined || !Number.isFinite(real(v))) throw new Error(`no voltage for node ${id}`);
    return real(v);
  };
  const netVolts = Object.fromEntries(Object.entries(deck.node).map(([key, id]) => [key, nodeVolts(id)]));
  const pinVolts = new Map(c.nets.flatMap((n) => n.pins.map((p) => [p, netVolts[netKey(n.board, n.name)]!])));
  const parts: SimResult["parts"] = {};
  for (const part of c.parts) {
    const [x, y] = part.type === "vsource" || part.type === "isource" ? ["p", "n"] : ["1", "2"];
    const a = pinVolts.get(`${part.ref}.${x}`), b = pinVolts.get(`${part.ref}.${y}`);
    if (part.type === "connector" || a === undefined || b === undefined) continue; // unconnected pin
    const volts = a - b;
    let amps: number | null = null;
    if (part.type === "resistor") amps = volts / part.value!;
    if (part.type === "capacitor") amps = 0;
    if (part.type === "isource") amps = part.value!;
    if (part.type === "vsource" || part.type === "inductor") {
      const i = column(data, `i(${deck.name[part.ref]!})`)?.[0];
      // SPICE counts current into the + pin; for a source we report what it delivers.
      if (i !== undefined) amps = part.type === "vsource" ? -real(i) : real(i);
    }
    parts[part.ref] = { volts, amps, watts: amps === null ? null : Math.abs(volts * amps) };
  }
  return { status: "SIMULATED", why: [], netVolts, parts, ac: null };
}

function readAc(deck: Deck, data: RunData): SimResult["ac"] {
  const freq = column(data, "frequency")?.map(real);
  if (!freq) throw new Error("no frequency data");
  const gain: Record<string, number[]> = {};
  for (const [key, id] of Object.entries(deck.node))
    gain[key] = id === "0" ? freq.map(() => 0) : (column(data, `v(${id})`) ?? []).map(magnitude);
  return { freq, gain };
}

// First frequency where the level has fallen 3 dB below its value at the lowest frequency.
export function cornerHz(freq: number[], level: number[]): number | null {
  const start = level[0];
  if (!start) return null;
  const limit = start / Math.SQRT2;
  for (let i = 1; i < level.length; i++) {
    const a = level[i - 1]!, b = level[i]!;
    if (a >= limit && b < limit) {
      const t = (a - limit) / (a - b);
      return freq[i - 1]! * (freq[i]! / freq[i - 1]!) ** t;
    }
  }
  return null;
}

export function checkGoals(c: Circuit, sim: SimResult): GoalResult[] {
  return c.goals.map((g) => {
    const key = netKey(g.board, g.net);
    let found: number | null = null;
    if (g.kind === "dc_V") found = sim.netVolts[key] ?? null;
    else if (sim.ac?.gain[key]) found = cornerHz(sim.ac.freq, sim.ac.gain[key]);
    const allowed = (Math.abs(g.target) * g.tolPct) / 100 + 1e-9;
    const status = found === null ? "NOT CHECKED" : Math.abs(found - g.target) <= allowed ? "PASS" : "FAIL";
    return { ...g, found, status };
  });
}
