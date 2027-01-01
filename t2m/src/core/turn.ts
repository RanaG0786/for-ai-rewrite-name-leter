// Turning a part the user rotated: the symbol and its pins turn, the words stay level and move clear of the pins.
export type Turn = 90 | 180 | 270;
export interface Area { x1: number; y1: number; x2: number; y2: number }
type Side = "WEST" | "EAST" | "NORTH" | "SOUTH";
const SIDES: Side[] = ["NORTH", "EAST", "SOUTH", "WEST"]; // clockwise

export const turnPoint = (q: { x: number; y: number }, t: Turn) =>
  t === 90 ? { x: 0 - q.y, y: q.x } : t === 180 ? { x: 0 - q.x, y: 0 - q.y } : { x: q.y, y: 0 - q.x };
export const turnSide = (s: Side, t: Turn): Side => SIDES[(SIDES.indexOf(s) + t / 90) % 4]!;
export function turnArea({ x1, y1, x2, y2 }: Area, t: Turn): Area {
  const a = turnPoint({ x: x1, y: y1 }, t), b = turnPoint({ x: x2, y: y2 }, t);
  return { x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y) };
}

// Where a two-line label of this width fits beside a turned part: clear of the part and of the leads at its pins.
export function labelSpot(solid: Area, pins: { at: { x: number; y: number }; side: Side }[], w: number): { x: number; y: number } {
  const { x1, y1, x2, y2 } = solid, h = 30;
  const leads = pins.map(({ at, side }): Area => {
    const d = { NORTH: [0, -1], EAST: [1, 0], SOUTH: [0, 1], WEST: [-1, 0] }[side];
    const end = { x: at.x + 45 * d[0]!, y: at.y + 45 * d[1]! };
    return { x1: Math.min(at.x, end.x) - 6, y1: Math.min(at.y, end.y) - 6, x2: Math.max(at.x, end.x) + 6, y2: Math.max(at.y, end.y) + 6 };
  });
  const places = [
    { x: -w / 2, y: y1 - h - 4 }, { x: x2 + 8, y: -15 }, { x: -w / 2, y: y2 + 6 }, { x: x1 - 8 - w, y: -15 },
    { x: x2 + 8, y: y1 - h + 6 }, { x: x1 - 8 - w, y: y1 - h + 6 }, { x: x2 + 8, y: y2 - 6 }, { x: x1 - 8 - w, y: y2 - 6 },
  ];
  const touches = (a: Area, b: Area) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
  return places.find((p) => [solid, ...leads].every((o) => !touches({ x1: p.x - 2, y1: p.y - 2, x2: p.x + w + 2, y2: p.y + h }, o))) ?? places[0]!;
}
