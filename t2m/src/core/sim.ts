// Runs the deck through an engine that the caller supplies, and reads the numbers.
import { isTransistor, PART_TYPES } from "./model.ts";
import { netKey, makeDeck, withAnalysis, type Deck } from "./spice.ts";
import type { Circuit, GoalKind } from "./model.ts";

export type Sample = number | { real: number; img: number };
export interface RunData { names: string[]; columns: Sample[][] }
export interface Engine { run(netlist: string): Promise<RunData> }

export interface PartResult { volts: number; amps: number | null; watts: number | null }
// The most current an LED draws with each potentiometer at either end of its travel, and where they were.
export interface Worst { amps: number; at: string }
export interface SimResult {
  status: "SIMULATED" | "NOT RUN";
  why: string[];
  netVolts: Record<string, number>; // "board/net" -> DC volts
  parts: Record<string, PartResult>;
  generic: string[]; // parts simulated with a textbook model
  ledWorst?: Record<string, Worst | null>; // only with potentiometers; null: could not be worked out
  ac: { freq: number[]; gain: Record<string, number[]> } | null; // magnitude in volts
}
export interface GoalResult {
  net: string; board: string; kind: GoalKind; target: number; tolPct: number;
  found: number | null; status: "PASS" | "FAIL" | "NOT CHECKED";
}

const column = (data: RunData, name: string): Sample[] | undefined =>
  data.columns[data.names.findIndex((n) => n.toLowerCase() === name.toLowerCase())];
const real = (s: Sample): number => (typeof s === "number" ? s : s.real);
const magnitude = (s: Sample): number => (typeof s === "number" ? Math.abs(s) : Math.hypot(s.real, s.img));

const notRun = (why: string[]): SimResult =>
  ({ status: "NOT RUN", why, netVolts: {}, parts: {}, ac: null, generic: [] });

export async function simulate(c: Circuit, engine: Engine): Promise<SimResult> {
  const deck = makeDeck(c);
  if (deck.blocked.length) return notRun(deck.blocked);
  try {
    const result = readOp(c, deck, await engine.run(withAnalysis(probed(c, deck), ".op")));
    const worst = await ledWorst(c, result, engine);
    if (worst) result.ledWorst = worst;
    if (c.parts.some((p) => p.acV)) result.ac = readAc(deck, await engine.run(withAnalysis(deck, ".ac dec 200 0.1 10MEG")));
    return result;
  } catch (error) {
    const log = error instanceof Error ? error.message : String(error);
    const reason = /(?:Fatal error|Error):(?! Simulation produced)\s*([^\n]+)/.exec(log)?.[1] ?? log.split("\n")[0]!;
    return notRun([`the simulator stopped: ${reason.replace(/^Warning: /, "").slice(0, 200)}`]);
  }
}

// An ammeter (a 0 V source) in front of every LED, so that its current is read and not guessed.
// Only for our own runs; the SPICE file that is offered for download stays as it is.
function probed(c: Circuit, deck: Deck): Deck {
  const lines = [...deck.lines];
  for (const { ref } of c.parts.filter((p) => p.type === "led")) {
    const element = deck.name[ref]!, i = lines.findIndex((l) => l.startsWith(`${element} `));
    const [, anode, cathode, model] = lines[i]!.split(" ");
    lines.splice(i, 1, `Vsense_${element} ${anode} sense_${element} DC 0`, `${element} sense_${element} ${cathode} ${model}`);
  }
  return { ...deck, lines };
}

const MOST_POTS = 6; // 64 runs
async function ledWorst(c: Circuit, set: SimResult, engine: Engine): Promise<SimResult["ledWorst"]> {
  const leds = c.parts.filter((p) => p.type === "led"), pots = c.parts.filter((p) => p.type === "potentiometer");
  if (!leds.length || !pots.length) return undefined;
  const unknown = Object.fromEntries(leds.map((p) => [p.ref, null]));
  if (pots.length > MOST_POTS) return unknown;
  const worst: Record<string, Worst> = {};
  const note = (parts: SimResult["parts"], at: string) => {
    for (const { ref } of leds) {
      const amps = parts[ref]?.amps;
      if (amps != null && Math.abs(amps) > (worst[ref]?.amps ?? -1)) worst[ref] = { amps: Math.abs(amps), at };
    }
  };
  note(set.parts, "as set in the file");
  try {
    for (let ends = 0; ends < 2 ** pots.length; ends++) {
      const position = new Map(pots.map((p, i) => [p.ref, (ends >> i) & 1]));
      const turned = { ...c, parts: c.parts.map((p) => position.has(p.ref) ? { ...p, position: position.get(p.ref)! } : p) };
      const deck = makeDeck(turned);
      const run = readOp(turned, deck, await engine.run(withAnalysis(probed(turned, deck), ".op")));
      note(run.parts, [...position].map(([ref, at]) => `${ref} at position ${at}`).join(", "));
    }
  } catch {
    return unknown; // a setting that does not simulate: nothing is claimed
  }
  return worst;
}

function readOp(c: Circuit, deck: Deck, data: RunData): SimResult {
  const nodeVolts = (id: string): number => {
    if (id === "0") return 0;
    const v = column(data, `v(${id})`)?.[0];
    if (v === undefined || !Number.isFinite(real(v))) throw new Error(`no voltage for node ${id}`);
    return Math.abs(real(v)) < 1e-12 ? 0 : real(v);
  };
  const netVolts = Object.fromEntries(Object.entries(deck.node).map(([key, id]) => [key, nodeVolts(id)]));
  const pinVolts = new Map(c.nets.flatMap((n) => n.pins.map((p) => [p, netVolts[netKey(n.board, n.name)]!])));
  const parts: SimResult["parts"] = {};
  for (const part of c.parts) {
    // A transistor reports collector-emitter or drain-source voltage.
    const [x, y] = isTransistor(part.type) ? PART_TYPES[part.type].pins.slice(1) : PART_TYPES[part.type].pins;
    const a = pinVolts.get(`${part.ref}.${x}`), b = pinVolts.get(`${part.ref}.${y}`);
    if (part.type === "connector" || part.type === "ic" || part.type === "opamp" || a === undefined || b === undefined) continue; // unconnected pin
    const volts = a - b;
    let amps: number | null = null;
    if (part.type === "resistor") amps = volts / part.value!;
    if (part.type === "capacitor") amps = 0;
    if (part.type === "isource") amps = part.value!;
    if (part.type === "vsource" || part.type === "inductor" || part.type === "led") {
      const i = column(data, `i(${part.type === "led" ? "vsense_" : ""}${deck.name[part.ref]!})`)?.[0];
      // SPICE counts current into the + pin; for a source we report what it delivers.
      if (i !== undefined) amps = part.type === "vsource" ? -real(i) : real(i);
    }
    parts[part.ref] = { volts, amps, watts: amps === null ? null : Math.abs(volts * amps) };
  }
  return { status: "SIMULATED", why: [], netVolts, parts, ac: null, generic: c.parts.filter((p) => p.generic).map((p) => p.ref) };
}

function readAc(deck: Deck, data: RunData): SimResult["ac"] {
  const freq = column(data, "frequency")?.map(real);
  if (!freq) throw new Error("no frequency data");
  const gain: Record<string, number[]> = {};
  for (const [key, id] of Object.entries(deck.node))
    gain[key] = id === "0" ? freq.map(() => 0) : (column(data, `v(${id})`) ?? []).map(magnitude);
  return { freq, gain };
}

// The -3 dB frequency, measured from the end that passes the signal:
// low-pass from the lowest frequency, high-pass from the highest.
// null when neither end passes (band-pass) or the level never drops: then nothing is claimed.
export function cornerHz(freq: number[], level: number[]): number | null {
  const low = level[0] ?? 0, high = level[level.length - 1] ?? 0;
  const reference = Math.max(low, high);
  if (!reference || reference < Math.max(...level) / 10) return null;
  const limit = reference / Math.SQRT2;
  const falling = low >= high;
  for (let i = 1; i < level.length; i++) {
    const a = level[i - 1]!, b = level[i]!;
    if (falling ? a >= limit && b < limit : a < limit && b >= limit) {
      const t = (a - limit) / (a - b);
      return freq[i - 1]! * (freq[i]! / freq[i - 1]!) ** t;
    }
  }
  return null;
}

// The edges of the passing band: where the level is 1/√2 of its highest point, below and above that point.
// null on a side that never drops that far.
export function bandEdges(freq: number[], level: number[]): { low: number | null; high: number | null } {
  const peak = level.reduce((best, v, i) => (v > level[best]! ? i : best), 0);
  const limit = (level[peak] ?? 0) / Math.SQRT2;
  const edge = (step: 1 | -1): number | null => {
    for (let i = peak + step; limit > 0 && i >= 0 && i < level.length; i += step) {
      const a = level[i - step]!, b = level[i]!;
      if (b < limit) return freq[i - step]! * (freq[i]! / freq[i - step]!) ** ((a - limit) / (a - b));
    }
    return null;
  };
  return { low: edge(-1), high: edge(1) };
}

export function checkGoals(c: Circuit, sim: SimResult): GoalResult[] {
  return c.goals.map((g) => {
    const key = netKey(g.board, g.net);
    let found: number | null = null;
    if (g.kind === "dc_V") found = sim.netVolts[key] ?? null;
    else if (sim.ac?.gain[key]) {
      const { freq, gain } = sim.ac;
      if (g.kind === "f3db_Hz") found = cornerHz(freq, gain[key]!);
      else found = bandEdges(freq, gain[key]!)[g.kind === "f_low_Hz" ? "low" : "high"];
    }
    const allowed = (Math.abs(g.target) * g.tolPct) / 100 + 1e-9;
    const status = found === null ? "NOT CHECKED" : Math.abs(found - g.target) <= allowed ? "PASS" : "FAIL";
    return { ...g, found, status };
  });
}
