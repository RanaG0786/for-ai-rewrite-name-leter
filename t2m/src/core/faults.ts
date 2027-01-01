// What the DC voltages do when one part fails. Open is 1 GΩ, short is 0.5 Ω, so no net is left floating.
import type { Circuit, Part } from "./model.ts";
import { simulate, type Engine, type SimResult } from "./sim.ts";

export interface Change { net: string; normal: number; faulty: number }
export interface Fault { ref: string; fault: "open" | "shorted"; changes: Change[] | null } // null: could not be simulated

const TESTED = new Set(["resistor", "capacitor", "inductor", "diode", "led", "zener"]);
export const FAULT_LIMIT = 40; // two runs per part

export async function faults(c: Circuit, normal: SimResult, engine: Engine): Promise<Fault[]> {
  const parts = c.parts.filter((p) => TESTED.has(p.type));
  if (normal.status !== "SIMULATED" || parts.length > FAULT_LIMIT) return [];
  const out: Fault[] = [];
  for (const part of parts) {
    for (const [fault, ohms] of [["open", 1e9], ["shorted", 0.5]] as const) {
      const broken: Part = { ref: part.ref, board: part.board, sheet: part.sheet, type: "resistor", value: ohms, rating: {}, evidence: part.evidence };
      // Diode pins A and K become resistor pins 1 and 2.
      const nets = c.nets.map((n) => ({ ...n, pins: n.pins.map((p) => (p === `${part.ref}.A` ? `${part.ref}.1` : p === `${part.ref}.K` ? `${part.ref}.2` : p)) }));
      const noConnect = c.noConnect.map((p) => (p === `${part.ref}.A` ? `${part.ref}.1` : p === `${part.ref}.K` ? `${part.ref}.2` : p));
      const parts2 = c.parts.map((p) => (p === part ? broken : p.acV ? { ...p, acV: undefined } : p));
      const result = await simulate({ ...c, parts: parts2 as Part[], nets, noConnect }, engine);
      const changes = result.status !== "SIMULATED" ? null : Object.entries(result.netVolts)
        .map(([net, v]) => [net, Math.abs(v) < 1e-3 ? 0 : v] as const) // leakage through the 1 GΩ "open"
        .map(([net, faulty]) => ({ net, normal: normal.netVolts[net]!, faulty }))
        .filter((x) => Math.abs(x.faulty - x.normal) > Math.max(0.1, Math.abs(x.normal) * 0.05));
      out.push({ ref: part.ref, fault, changes });
    }
  }
  return out;
}
