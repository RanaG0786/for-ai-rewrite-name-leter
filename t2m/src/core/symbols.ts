// Part symbols. A two-pin body is drawn along x around (cx, cy), with leads out to cx-45 and cx+45.
// A transistor is always drawn upright: base or gate on the left, the other two pins above and below.
import type { PartType } from "./model.ts";
import { SHAPES } from "./shapes.ts";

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

// A library shape placed at (cx, cy). Arrow heads are drawn here so each one records its direction.
function shape(name: string, cx: number, cy: number): string {
  const s = SHAPES[name]!, n = (v: number) => Number(v.toFixed(2));
  const d = s.lines.map((l) => "M" + l.map(([x, y]) => `${n(cx + x!)} ${n(cy + y!)}`).join("L")).join("");
  return s.circles.map(([x, y, r]) => `<circle cx="${n(cx + x!)}" cy="${n(cy + y!)}" r="${r}"/>`).join("") + path(d) +
    s.arrows.map(([tip, tail]) => arrow(cx + tip![0]!, cy + tip![1]!, cx + tail![0]!, cy + tail![1]!,
      Math.hypot(tip![0]! - tail![0]!, tip![1]! - tail![1]!))).join("");
}

// turn: 0 = pin 1 left, 90 = pin 1 top, 180 = pin 1 right, 270 = pin 1 bottom.
// ac: a signal source (circle with a sine) instead of a battery.
export function symbol(type: PartType, cx: number, cy: number, turn: 0 | 90 | 180 | 270, ac = false): string {
  if (type === "npn" || type === "pnp" || type === "nmos" || type === "pmos") return shape(type, cx, cy);
  const l = cx - 45, r = cx + 45;
  let g: string;
  if (type === "switch") {
    g = `<circle cx="${cx - 18}" cy="${cy}" r="4"/><circle cx="${cx + 18}" cy="${cy}" r="4"/>` +
      path(line(l, cy, cx - 22, cy) + line(cx + 22, cy, r, cy) + line(cx - 15, cy - 2, cx + 16, cy - 20));
  } else if (type === "vsource" && ac) {
    g = `<circle cx="${cx}" cy="${cy}" r="18"/>` + path(line(l, cy, cx - 18, cy) + line(cx + 18, cy, r, cy));
  } else g = shape(type === "vsource" ? "battery" : type, cx, cy);
  g = turn ? `<g transform="rotate(${turn} ${cx} ${cy})">${g}</g>` : g;
  if (type !== "vsource") return g;
  // Drawn unrotated, so the wave stays level and the plus stays upright.
  if (ac) return g + path(`M${cx - 10} ${cy}q5 -12 10 0q5 12 10 0`);
  const [dx, dy] = { 0: [-1, 0], 90: [0, -1], 180: [1, 0], 270: [0, 1] }[turn] as [number, number];
  const px = cx + dx * 16 - (dy ? 13 : 0), py = cy + dy * 16 - (dx ? 13 : 0);
  return g + path(line(px - 4, py, px + 4, py) + line(px, py - 4, px, py + 4));
}

// Pins: in on the left at cy∓15, out at (cx+45, cy), supplies at (cx, cy∓45). plusTop puts in+ above in-.
// turn: the body and leads turn; the + and - marks move with them but stay level, so a minus still reads as one.
export function opamp(cx: number, cy: number, plusTop: boolean, turn = 0): string {
  const mark = (dy: number) => {
    const [x, y] = [-20, dy], a = (turn * Math.PI) / 180;
    return [cx + Math.round(x * Math.cos(a) - y * Math.sin(a)), cy + Math.round(x * Math.sin(a) + y * Math.cos(a))] as const;
  };
  const [px, py] = mark(plusTop ? -15 : 15), [mx, my] = mark(plusTop ? 15 : -15);
  const body = path(`M${cx - 30} ${cy - 30}L${cx - 30} ${cy + 30}L${cx + 30} ${cy}Z` +
    line(cx - 45, cy - 15, cx - 30, cy - 15) + line(cx - 45, cy + 15, cx - 30, cy + 15) + line(cx + 30, cy, cx + 45, cy) +
    line(cx, cy - 45, cx, cy - 15) + line(cx, cy + 45, cx, cy + 15));
  const marks = path(line(px - 5, py, px + 5, py) + line(px, py - 5, px, py + 5) + line(mx - 5, my, mx + 5, my));
  return (turn ? `<g transform="rotate(${turn} ${cx} ${cy})">${body}</g>` : body) + marks;
}

// A resistor body with the wiper arrow. turn 0: pin 1 left, wiper below; turn 90: pin 1 top, wiper right.
export function potentiometer(cx: number, cy: number, turn: 0 | 90, wiperUp = false): string {
  if (turn === 90)
    return symbol("resistor", cx, cy, 90) + path(line(cx + 45, cy, cx + 17, cy)) + arrow(cx + 9, cy, cx + 20, cy, 8);
  const d = wiperUp ? -1 : 1;
  return symbol("resistor", cx, cy, 0) + path(line(cx, cy + 45 * d, cx, cy + 17 * d)) + arrow(cx, cy + 9 * d, cx, cy + 20 * d, 8);
}

export const ground = (x: number, y: number): string =>
  `<g data-gnd="${x} ${y}">` + path(line(x, y, x, y + 8) + line(x - 11, y + 8, x + 11, y + 8) + line(x - 7, y + 13, x + 7, y + 13) + line(x - 3, y + 18, x + 3, y + 18)) + "</g>";

// Which side of an IC box a pin goes on. This only places the pin; it never changes what it connects to.
export function icSide(name: string): "left" | "right" | "top" | "bottom" {
  if (/^([ADP]?GND|VSS|VEE|V-|COM)$/i.test(name)) return "bottom";
  if (/^([AD]?V(CC|DD)|V\+|VIN|VBAT)$/i.test(name)) return "top";
  return /^(OUT(PUT)?|Q|Y)[0-9]*$/i.test(name) ? "right" : "left";
}
