// Part symbols. A two-pin body is drawn along x around (cx, cy), with leads out to cx-45 and cx+45.
import type { PartType } from "./model.ts";

const path = (d: string) => `<path d="${d}"/>`;
const line = (x1: number, y1: number, x2: number, y2: number) => `M${x1} ${y1}L${x2} ${y2}`;

// turn: 0 = pin 1 left, 90 = pin 1 top, 180 = pin 1 right, 270 = pin 1 bottom.
export function symbol(type: PartType, cx: number, cy: number, turn: 0 | 90 | 180 | 270): string {
  const l = cx - 45, r = cx + 45;
  let g: string;
  if (type === "resistor") g = path(line(l, cy, cx - 24, cy) + line(cx + 24, cy, r, cy)) + `<rect x="${cx - 24}" y="${cy - 9}" width="48" height="18"/>`;
  else if (type === "capacitor") g = path(line(l, cy, cx - 5, cy) + line(cx + 5, cy, r, cy) + line(cx - 5, cy - 14, cx - 5, cy + 14) + line(cx + 5, cy - 14, cx + 5, cy + 14));
  else if (type === "inductor") g = path(`M${l} ${cy}L${cx - 24} ${cy}` + "a8 8 0 0 1 16 0".repeat(3) + `L${r} ${cy}`);
  else {
    g = `<circle cx="${cx}" cy="${cy}" r="16"/>` + path(line(l, cy, cx - 16, cy) + line(cx + 16, cy, r, cy));
    if (type === "isource") g += path(line(cx - 9, cy, cx + 9, cy) + line(cx + 9, cy, cx + 3, cy - 5) + line(cx + 9, cy, cx + 3, cy + 5)); // p to n
  }
  g = turn ? `<g transform="rotate(${turn} ${cx} ${cy})">${g}</g>` : g;
  if (type !== "vsource") return g;
  // The signs are placed, not rotated, so "−" stays a minus.
  const [dx, dy] = { 0: [-1, 0], 90: [0, -1], 180: [1, 0], 270: [0, 1] }[turn] as [number, number];
  const px = cx + dx * 8, py = cy + dy * 8, nx = cx - dx * 8, ny = cy - dy * 8;
  return g + path(line(px - 4, py, px + 4, py) + line(px, py - 4, px, py + 4) + line(nx - 4, ny, nx + 4, ny));
}

export const ground = (x: number, y: number): string =>
  `<g data-gnd="${x} ${y}">` + path(line(x, y, x, y + 8) + line(x - 11, y + 8, x + 11, y + 8) + line(x - 7, y + 13, x + 7, y + 13) + line(x - 3, y + 18, x + 3, y + 18)) + "</g>";
