// Where the user put and turned parts: saved on this device by circuit title, apart from the circuit text,
// with undo and redo. None of this is part of the circuit.
import type { Move } from "../core/layout.ts";
import { turnable, type Circuit } from "../core/model.ts";

export type Place = Move & { type: string };
export type Saved = Record<string, Place[]>; // circuit title -> places
export interface History { past: Move[][]; now: Move[]; future: Move[][] }

export const fresh = (now: Move[]): History => ({ past: [], now, future: [] });
export const push = (h: History, next: Move[]): History => ({ past: [...h.past, h.now], now: next, future: [] });
export const undo = (h: History): History | null =>
  h.past.length ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1]!, future: [h.now, ...h.future] } : null;
export const redo = (h: History): History | null =>
  h.future.length ? { past: [...h.past, h.now], now: h.future[0]!, future: h.future.slice(1) } : null;

// One more quarter turn. A part that ends up unturned and was never dragged is automatic again.
export function rotated(moves: Move[], ref: string): Move[] {
  const { turn = 0, ...was } = moves.find((m) => m.ref === ref) ?? { ref };
  const next = ((turn + 90) % 360) as 0 | 90 | 180 | 270;
  const rest = moves.filter((m) => m.ref !== ref);
  return next ? [...rest, { ...was, turn: next }] : was.x === undefined ? rest : [...rest, was];
}

const same = (p: Place, c: Circuit) => c.parts.some((q) => q.ref === p.ref && q.type === p.type);

// The saved places that still fit this circuit: the part exists and is the same kind.
export const usable = (places: Place[], c: Circuit): Move[] =>
  places.filter((p) => same(p, c)).map(({ type, turn, ...move }) => (turn && turnable(type) ? { ...move, turn } : move));

// What to save after a change. Places of parts that are not in the circuit just now are kept for their return.
export const stored = (before: Place[], c: Circuit, moves: Move[]): Place[] =>
  [...before.filter((p) => !same(p, c)), ...moves.map((m) => ({ ...m, type: c.parts.find((q) => q.ref === m.ref)!.type }))];

const key = "t2m-places";
let memory: Saved = {}; // used when the browser will not store anything

export function loadPlaces(): Saved {
  try {
    const all = JSON.parse(localStorage.getItem(key) ?? "{}") as Saved;
    return Object.fromEntries(Object.entries(all).filter(([, list]) => Array.isArray(list)));
  } catch { return memory; }
}

export function savePlaces(title: string, places: Place[]): void {
  memory = { ...loadPlaces(), [title]: places };
  try { localStorage.setItem(key, JSON.stringify(memory)); } catch { /* blocked or full: kept until the page closes */ }
}
