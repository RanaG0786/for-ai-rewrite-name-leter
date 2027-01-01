// Part symbols. A two-pin body is drawn along x around (cx, cy), with leads out to cx-45 and cx+45.
// A transistor is always drawn upright: base or gate on the left, the other two pins above and below.
import type { PartType } from "./model.ts";

const path = (d: string) => `<path d="${d}"/>`;
const line = (x1: number, y1: number, x2: number, y2: number) => `M${x1} ${y1}L${x2} ${y2}`;

// A filled arrow head. data-arrow holds "tip tail", so a test can check which way it points.
function arrow(tipX: number, tipY: number, fromX: number, fromY: number, size = 7): string {
  const length = Math.hypot(tipX - fromX, tipY - fromY);
  const ux = (tipX - fromX) / length, uy = (tipY - fromY) / length;
  const bx = tipX - ux * size, by = tipY - uy * size, w = size * 0.5;
  const n = (v: number) => Number(v.toFixed(2));
  return `<path class="f" data-arrow="${n(tipX)} ${n(tipY)} ${n(bx)} ${n(by)}" d="M${n(tipX)} ${n(tipY)}L${n(bx - uy * w)} ${n(by + ux * w)}L${n(bx + uy * w)} ${n(by - ux * w)}Z"/>`;
}

// Where the pins of a transistor are, from its centre. The pin that is normally more positive is on top.
export function transistorPins(type: PartType): Record<string, [number, number]> {
  const [top, bottom] = { npn: ["C", "E"], pnp: ["E", "C"], nmos: ["D", "S"], pmos: ["S", "D"] }[type as "npn"];
  return { [type === "npn" || type === "pnp" ? "B" : "G"]: [-30, 0], [top!]: [15, -40], [bottom!]: [15, 40] };
}

function transistor(type: PartType, cx: number, cy: number): string {
  if (type === "npn" || type === "pnp") {
    const bar = cx - 8;
    const body = path(line(cx - 30, cy, bar, cy) + line(bar, cy - 16, bar, cy + 16) +
      line(bar, cy - 7, cx + 15, cy - 22) + line(cx + 15, cy - 22, cx + 15, cy - 40) +
      line(bar, cy + 7, cx + 15, cy + 22) + line(cx + 15, cy + 22, cx + 15, cy + 40));
    // The arrow is on the emitter: NPN (emitter below) points out, PNP (emitter above) points in.
    return body + (type === "npn" ? arrow(cx + 12, cy + 20, bar, cy + 7, 9) : arrow(bar + 3, cy - 9, cx + 15, cy - 22, 9));
  }
  const gate = cx - 12, channel = cx - 6;
  const source = type === "nmos" ? cy + 14 : cy - 14;
  const body = path(line(cx - 30, cy, gate, cy) + line(gate, cy - 14, gate, cy + 14) + line(channel, cy - 18, channel, cy + 18) +
    line(channel, cy - 14, cx + 15, cy - 14) + line(cx + 15, cy - 14, cx + 15, cy - 40) +
    line(channel, cy + 14, cx + 15, cy + 14) + line(cx + 15, cy + 14, cx + 15, cy + 40) +
    line(channel, cy, cx + 15, cy) + line(cx + 15, cy, cx + 15, source));
  // Body arrow: towards the channel for N, away from it for P.
  return body + (type === "nmos" ? arrow(channel, cy, cx + 15, cy, 9) : arrow(cx + 9, cy, channel, cy, 9));
}

// A resistor body between cx-24 and cx+24 (or upright between cy-24 and cy+24).
const zigzag = (cx: number, cy: number, upright = false) => {
  const points = [[-24, 0], [-20, -8], [-12, 8], [-4, -8], [4, 8], [12, -8], [20, 8], [24, 0]] as const;
  return path("M" + points.map(([a, b]) => (upright ? `${cx + b} ${cy + a}` : `${cx + a} ${cy + b}`)).join("L"));
};

// turn: 0 = pin 1 left, 90 = pin 1 top, 180 = pin 1 right, 270 = pin 1 bottom.
export function symbol(type: PartType, cx: number, cy: number, turn: 0 | 90 | 180 | 270): string {
  if (type === "npn" || type === "pnp" || type === "nmos" || type === "pmos") return transistor(type, cx, cy);
  const l = cx - 45, r = cx + 45;
  let g: string;
  if (type === "resistor") g = path(line(l, cy, cx - 24, cy) + line(cx + 24, cy, r, cy)) + zigzag(cx, cy);
  else if (type === "capacitor") g = path(line(l, cy, cx - 5, cy) + line(cx + 5, cy, r, cy) + line(cx - 5, cy - 14, cx - 5, cy + 14) + line(cx + 5, cy - 14, cx + 5, cy + 14));
  else if (type === "inductor") g = path(`M${l} ${cy}L${cx - 24} ${cy}` + "a8 8 0 0 1 16 0".repeat(3) + `L${r} ${cy}`);
  else if (type === "diode" || type === "led" || type === "zener") {
    // Pin 1 is the anode: the triangle points at the cathode bar.
    g = path(line(l, cy, cx - 9, cy) + line(cx + 9, cy, r, cy) + line(cx + 9, cy - 11, cx + 9, cy + 11) +
      (type === "zener" ? line(cx + 9, cy - 11, cx + 15, cy - 11) + line(cx + 9, cy + 11, cx + 3, cy + 11) : "")) +
      `<path d="M${cx - 9} ${cy - 10}L${cx - 9} ${cy + 10}L${cx + 9} ${cy}Z"/>`;
    if (type === "led") for (const x of [cx - 5, cx + 6]) g += path(line(x, cy + 13, x + 6, cy + 20)) + arrow(x + 8, cy + 22, x, cy + 13, 5);
  } else if (type === "switch") { // shapes of switch, fuse, potentiometer and op-amp: see THIRD_PARTY.md
    g = `<circle cx="${cx - 18}" cy="${cy}" r="4"/><circle cx="${cx + 18}" cy="${cy}" r="4"/>` +
      path(line(l, cy, cx - 22, cy) + line(cx + 22, cy, r, cy) + line(cx - 15, cy - 2, cx + 16, cy - 20));
  } else if (type === "fuse") {
    g = path(line(l, cy, r, cy)) + `<rect x="${cx - 24}" y="${cy - 10}" width="48" height="20"/>`;
  } else {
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

// Pins: in on the left at cy∓15, out at (cx+45, cy), supplies at (cx, cy∓45). plusTop puts in+ above in-.
export function opamp(cx: number, cy: number, plusTop: boolean): string {
  const plus = cy + (plusTop ? -15 : 15), minus = cy + (plusTop ? 15 : -15);
  return path(`M${cx - 30} ${cy - 30}L${cx - 30} ${cy + 30}L${cx + 30} ${cy}Z` +
    line(cx - 45, cy - 15, cx - 30, cy - 15) + line(cx - 45, cy + 15, cx - 30, cy + 15) + line(cx + 30, cy, cx + 45, cy) +
    line(cx, cy - 45, cx, cy - 15) + line(cx, cy + 45, cx, cy + 15) +
    line(cx - 25, plus, cx - 15, plus) + line(cx - 20, plus - 5, cx - 20, plus + 5) + line(cx - 25, minus, cx - 15, minus));
}

// A resistor body with the wiper arrow. turn 0: pin 1 left, wiper below; turn 90: pin 1 top, wiper right.
export function potentiometer(cx: number, cy: number, turn: 0 | 90, wiperUp = false): string {
  if (turn === 90)
    return path(line(cx, cy - 45, cx, cy - 24) + line(cx, cy + 24, cx, cy + 45) + line(cx + 45, cy, cx + 17, cy)) +
      zigzag(cx, cy, true) + arrow(cx + 9, cy, cx + 20, cy, 8);
  const d = wiperUp ? -1 : 1;
  return path(line(cx - 45, cy, cx - 24, cy) + line(cx + 24, cy, cx + 45, cy) + line(cx, cy + 45 * d, cx, cy + 17 * d)) +
    zigzag(cx, cy) + arrow(cx, cy + 9 * d, cx, cy + 20 * d, 8);
}

export const ground = (x: number, y: number): string =>
  `<g data-gnd="${x} ${y}">` + path(line(x, y, x, y + 8) + line(x - 11, y + 8, x + 11, y + 8) + line(x - 7, y + 13, x + 7, y + 13) + line(x - 3, y + 18, x + 3, y + 18)) + "</g>";

// Which side of an IC box a pin goes on. This only places the pin; it never changes what it connects to.
export function icSide(name: string): "left" | "right" | "top" | "bottom" {
  if (/^([ADP]?GND|VSS|VEE|V-|COM)$/i.test(name)) return "bottom";
  if (/^([AD]?V(CC|DD)|V\+|VIN|VBAT)$/i.test(name)) return "top";
  return /^(OUT(PUT)?|Q|Y)[0-9]*$/i.test(name) ? "right" : "left";
}
