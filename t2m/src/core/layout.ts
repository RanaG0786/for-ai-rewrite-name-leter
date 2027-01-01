// The layout file: where the user put parts. It only places parts and never says what connects to what,
// so it is kept apart from the circuit file. x and y are the part's centre in drawing pixels.
import { parseJson } from "./json.ts";
import { DrawingError } from "./roundtrip.ts";

export interface Move { ref: string; x: number; y: number }
export const STEP = 5; // the router's grid; positions are rounded to it
export const onStep = (v: number) => Math.round(v / STEP) * STEP + 0;

export function parseLayout(text: string): Move[] {
  const json = parseJson(text);
  if (!json.ok) throw new DrawingError([`the layout file is not valid JSON: ${json.why}`]);
  const list = (json.data as { positions?: unknown } | null)?.positions;
  if (!Array.isArray(list)) throw new DrawingError(['the layout file needs a list: {"positions": [{"ref": "R1", "x": 100, "y": 200}]}']);
  const reasons: string[] = [], seen = new Set<string>();
  for (const [i, m] of list.entries()) {
    const q = (m ?? {}) as Partial<Move>;
    const inRange = (v: unknown) => typeof v === "number" && v >= 0 && v <= 20000;
    if (typeof q.ref !== "string" || !inRange(q.x) || !inRange(q.y)) reasons.push(`layout entry ${i + 1} needs "ref" and numbers "x" and "y" from 0 to 20000`);
    else if (seen.has(q.ref)) reasons.push(`the layout file places ${q.ref} twice`);
    else seen.add(q.ref);
  }
  if (reasons.length) throw new DrawingError(reasons);
  return (list as Move[]).map(({ ref, x, y }) => ({ ref, x, y }));
}
