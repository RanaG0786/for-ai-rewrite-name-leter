import type { Base } from "./units.ts";

export const PART_TYPES = {
  resistor: { pins: ["1", "2"], base: "ohm", letter: "R" },
  capacitor: { pins: ["1", "2"], base: "F", letter: "C" },
  inductor: { pins: ["1", "2"], base: "H", letter: "L" },
  vsource: { pins: ["p", "n"], base: "V", letter: "V" },
  isource: { pins: ["p", "n"], base: "A", letter: "I" },
  connector: { pins: [], base: null, letter: "J" },
  ic: { pins: [], base: null, letter: "U" }, // pins come from the part's own pin table
  diode: { pins: ["A", "K"], base: null, letter: "D" },
  zener: { pins: ["A", "K"], base: null, letter: "D" },
  led: { pins: ["A", "K"], base: null, letter: "D" },
  npn: { pins: ["B", "C", "E"], base: null, letter: "Q" },
  pnp: { pins: ["B", "C", "E"], base: null, letter: "Q" },
  nmos: { pins: ["G", "D", "S"], base: null, letter: "M" },
  pmos: { pins: ["G", "D", "S"], base: null, letter: "M" },
  opamp: { pins: ["in+", "in-", "out", "v+", "v-"], base: null, letter: "B" },
  potentiometer: { pins: ["1", "2", "3"], base: "ohm", letter: "R" }, // 2 is the wiper
  switch: { pins: ["1", "2"], base: null, letter: "R" }, // simulated as a resistor
  fuse: { pins: ["1", "2"], base: "A", letter: "R" }, // value: the current rating
} as const satisfies Record<string, { pins: readonly string[]; base: Base | null; letter: string }>;

export type PartType = keyof typeof PART_TYPES;

export const EVIDENCE = ["MEASURED", "CAD", "BOARDVIEW", "DATASHEET", "USER", "CALCULATED", "UNCONFIRMED"] as const;
export type Evidence = (typeof EVIDENCE)[number];

export interface Part {
  ref: string; board: string; sheet: string; type: PartType;
  value: number | null; // SI units; null means UNKNOWN (or a connector, which has none)
  acV?: number; // sources only: AC amplitude for frequency response
  pinCount?: number; mate?: string; // connectors only
  pinTable?: Record<string, string>; // ICs only: pin number -> pin name
  device?: string; // semiconductors only: the part number, or "UNKNOWN"
  generic?: boolean; // the author allows a textbook model in the simulator
  zenerV?: number; // zener only: breakdown voltage
  position?: number; // potentiometer only: wiper, 0 (at pin 1) to 1 (at pin 3)
  state?: "open" | "closed"; // switch only
  rating: Record<string, number>;
  block?: string; purpose?: string;
  evidence: Evidence;
}
export interface Net { name: string; board: string; pins: string[]; evidence: Evidence }
// f3db_Hz: corner of a low-pass or high-pass. f_low_Hz / f_high_Hz: the two edges of a band-pass.
export const GOAL_KINDS = ["dc_V", "f3db_Hz", "f_low_Hz", "f_high_Hz"] as const;
export type GoalKind = (typeof GOAL_KINDS)[number];
export interface Goal { net: string; board: string; kind: GoalKind; target: number; tolPct: number }
export interface Circuit {
  meta: { title: string; rev: string };
  boards: { id: string; sheets: string[] }[];
  parts: Part[]; nets: Net[]; noConnect: string[]; goals: Goal[]; questions: string[];
}
export interface Finding {
  code: string; severity: "error" | "warning"; where: string; message: string; fix: string;
}

export const pinsOf = (part: Part): string[] =>
  part.type === "connector"
    ? Array.from({ length: part.pinCount ?? 0 }, (_, i) => String(i + 1))
    : part.type === "ic" ? Object.keys(part.pinTable ?? {}).sort(natural)
    : [...PART_TYPES[part.type].pins];

export const isSemiconductor = (type: PartType): boolean => PART_TYPES[type].base === null && type !== "connector" && type !== "ic" && type !== "switch";
export const isTransistor = (type: PartType): boolean => type === "npn" || type === "pnp" || type === "nmos" || type === "pmos";

export const isGround = (net: string): boolean => net === "0" || net.toUpperCase() === "GND";

// Plain character order with numbers compared as numbers: R2 before R10, same on every machine.
export function natural(a: string, b: string): number {
  const split = (s: string) => s.split(/(\d+)/);
  const x = split(a), y = split(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const p = x[i] ?? "", q = y[i] ?? "";
    if (p === q) continue;
    if (i % 2 && Number(p) !== Number(q)) return Number(p) - Number(q);
    return p < q ? -1 : 1;
  }
  return 0;
}

// Chips and connectors have fixed sides; every other part can be turned on the drawing.
export const turnable = (type: string): boolean => type !== "ic" && type !== "connector";
