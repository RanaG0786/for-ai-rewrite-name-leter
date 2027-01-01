// Which part or net a point of the drawing belongs to, and where on the drawing a part or net is.
import type { Circuit } from "../core/model.ts";
import type { Box } from "../core/draw.ts";
import { onStep, type Move } from "../core/layout.ts";
import type { Spot } from "../core/stage.ts";
import type { NetShapes } from "../core/roundtrip.ts";

export type Target = { kind: "part"; ref: string } | { kind: "net"; key: string }; // key: "board/net"
export interface Area { x: number; y: number; w: number; h: number }

function toLine(p: { x: number; y: number }, [x1, y1, x2, y2]: readonly number[]): number {
  const dx = x2! - x1!, dy = y2! - y1!;
  const t = Math.max(0, Math.min(1, ((p.x - x1!) * dx + (p.y - y1!) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - x1! - t * dx, p.y - y1! - t * dy);
}

// p is in drawing units. A finger is wide, so the reach is measured in screen pixels (hence "scale").
export function hit(nets: NetShapes, parts: Box[], p: { x: number; y: number }, scale: number): Target | null {
  let net = "", netAway = Infinity, part = "", partAway = Infinity;
  for (const [key, { lines, points }] of nets) {
    const away = Math.min(...lines.map((l) => toLine(p, l)), ...points.map(([x, y]) => Math.hypot(p.x - x, p.y - y)));
    if (away < netAway) [net, netAway] = [key, away];
  }
  for (const b of parts) {
    const d = away(b, p);
    if (d < partAway) [part, partAway] = [b.ref, d];
  }
  if (netAway <= 6 / scale) return { kind: "net", key: net };
  if (partAway <= 16 / scale) return { kind: "part", ref: part };
  return netAway <= 16 / scale ? { kind: "net", key: net } : null;
}

const away = (b: Box, p: { x: number; y: number }) => Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h));

// The part a drag would take hold of: the nearest one within reach.
export function partAt(parts: Box[], p: { x: number; y: number }, reach: number): string | null {
  const best = parts.map((b) => ({ ref: b.ref, d: away(b, p) })).sort((a, b) => a.d - b.d)[0];
  return best && best.d <= reach ? best.ref : null;
}

// The list of moved parts after one more drag. "auto" holds the automatic places.
export function dragged(auto: Map<string, Spot> | undefined, moves: Move[], ref: string, dx: number, dy: number): Move[] {
  const was = moves.find((m) => m.ref === ref), home = auto?.get(ref) ?? { x: 0, y: 0 };
  return [...moves.filter((m) => m.ref !== ref), { ref, x: onStep((was?.x ?? home.x) + dx), y: onStep((was?.y ?? home.y) + dy), ...(was?.turn && { turn: was.turn }) }];
}

export function boundsOf(target: Target, nets: NetShapes, parts: Box[]): Area | null {
  if (target.kind === "part") return parts.find((b) => b.ref === target.ref) ?? null;
  const net = nets.get(target.key);
  const xs = [...(net?.lines.flatMap((l) => [l[0], l[2]]) ?? []), ...(net?.points.map((q) => q[0]) ?? [])];
  const ys = [...(net?.lines.flatMap((l) => [l[1], l[3]]) ?? []), ...(net?.points.map((q) => q[1]) ?? [])];
  if (!xs.length) return null;
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

// What a problem or a goal is about: "R1", "R1.2", "OUT" or "board/OUT".
export function targetOf(circuit: Circuit, where: string): Target | null {
  const ref = where.split(".")[0];
  if (circuit.parts.some((p) => p.ref === ref)) return { kind: "part", ref: ref! };
  const net = circuit.nets.find((n) => `${n.board}/${n.name}` === where || n.name === where);
  return net ? { kind: "net", key: `${net.board}/${net.name}` } : null;
}
