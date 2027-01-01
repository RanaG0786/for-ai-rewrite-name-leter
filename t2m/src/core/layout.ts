// The layout file: where the user put parts. It only places parts and never says what connects to what,
// so it is kept apart from the circuit file. x and y are the part's centre in drawing pixels.
import { parseJson } from "./json.ts";
import { DrawingError } from "./roundtrip.ts";

// x and y: the part's centre. turn: quarter turns from how it is placed automatically. Either may be left out.
export interface Move { ref: string; x?: number; y?: number; turn?: 90 | 180 | 270 }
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
    const placed = inRange(q.x) && inRange(q.y), turnedOnly = q.x === undefined && q.y === undefined && q.turn !== undefined;
    if (typeof q.ref !== "string" || !(placed || turnedOnly)) reasons.push(`layout entry ${i + 1} needs "ref" and numbers "x" and "y" from 0 to 20000`);
    else if (q.turn !== undefined && ![90, 180, 270].includes(q.turn)) reasons.push(`layout entry ${i + 1}: "turn" is 90, 180 or 270`);
    else if (seen.has(q.ref)) reasons.push(`the layout file places ${q.ref} twice`);
    else seen.add(q.ref);
  }
  if (reasons.length) throw new DrawingError(reasons);
  return (list as Move[]).map(({ ref, x, y, turn }) => ({ ref, ...(x !== undefined && { x, y }), ...(turn && { turn }) }));
}
