// General placing for circuits with op-amps or potentiometers: the layout engine elkjs arranges the parts
// left to right and routes the signal wires. Ground and supplies are drawn as symbols at each pin, not as wires.
// The method (layered layout, supply flags, then reading the drawing back) follows the Weave paper, see RESEARCH.md.
import type { ELK, ElkNode } from "elkjs/lib/elk-api.js";
import { chips, VARIANTS } from "./chips.ts";
import { tidy, wireScore } from "./tidy.ts";
import { cross, dots, draw, escape, marksOf, pinMark, supplies, text, valueText, wire, type Box, type Drawing, type Rail } from "./draw.ts";
import { isGround, isTransistor, natural, pinsOf, turnable } from "./model.ts";
import type { Circuit, Part } from "./model.ts";
import { route, type Rect, type Terminal } from "./route.ts";
import { onStep, STEP, type Move } from "./layout.ts";
import { finish } from "./sheet.ts";
import { labelSpot, turnArea, turnPoint, turnSide, type Turn } from "./turn.ts";
import { checkDrawing, DrawingError } from "./roundtrip.ts";
import { netKey } from "./spice.ts";
import { stage, type Hint, type Spot } from "./stage.ts";
import { ground, icSide, opamp, potentiometer, symbol, transistorPins } from "./symbols.ts";

// In Node the bundled engine works as it is. Inside a browser worker it takes over the worker's messages
// instead, so the browser build passes in an engine that runs in a worker of its own.
let engine: ELK | undefined;
export const useLayoutEngine = (e: ELK) => void (engine = e);
const layoutEngine = async () => (engine ??= new (await import("elkjs/lib/elk.bundled.js")).default());

type Point = { x: number; y: number };
type Side = "WEST" | "EAST" | "NORTH" | "SOUTH";
interface Pin { at: Point; side: Side }
// A part around (0,0): its drawing, the box it needs including its texts, and where its pins are.
interface Shape { body: string; x1: number; y1: number; x2: number; y2: number; pins: Record<string, Pin> }

const CHAR = 8;
const OUT: Record<Side, Point> = { WEST: { x: -1, y: 0 }, EAST: { x: 1, y: 0 }, NORTH: { x: 0, y: -1 }, SOUTH: { x: 0, y: 1 } };
const needsFlow = (c: Circuit) => c.parts.some((p) => p.type === "opamp" || p.type === "potentiometer");

// Takes the hand-written placer's positions, puts the supply sources on the left, and lets drawFlow wire
// everything: one supply line on top, one ground line below, no pieces joined only by name.
function wired(c: Circuit, base: Drawing, gap: number): Map<string, Spot> {
  const netOf = new Map(c.nets.flatMap((n) => n.pins.map((pin) => [pin, n.name])));
  const spots = new Map<string, Spot>(), supplySources: string[] = [];
  const power = supplies(c);
  for (const box of base.parts) {
    const p = c.parts.find((q) => q.ref === box.ref)!, pins = Object.entries(box.pins);
    if (isTransistor(p.type)) {
      const [k, at] = pins.find(([name]) => name === "B" || name === "G")!;
      spots.set(p.ref, { x: at.x + 30, y: at.y, left: k });
    } else if (p.type === "ic") { // keep the pins where the hand-written placer put them
      const x = Math.round((box.x + box.w / 2) / 5) * 5, y = Math.round((box.y + box.h / 2) / 5) * 5;
      const side = { left: "WEST", right: "EAST", top: "NORTH", bottom: "SOUTH" } as const;
      spots.set(p.ref, { x, y, pins: Object.fromEntries(pins.map(([k, at]) => [k, { x: Math.round(at.x / 5) * 5 - x, y: Math.round(at.y / 5) * 5 - y, side: side[icSide(p.pinTable![k]!)] }])) });
    } else if (p.type === "connector") return new Map(); // not handled: keep the other drawing
    else {
      const [[a, one], [b, two]] = pins as [[string, Point], [string, Point]];
      const upright = one.x === two.x;
      spots.set(p.ref, { x: Math.round((one.x + two.x) / 10) * 5, y: Math.round((one.y + two.y) / 10) * 5, ...(upright ? { top: one.y < two.y ? a : b } : { left: one.x < two.x ? a : b }) });
      const high = netOf.get(`${p.ref}.p`);
      if (p.type === "vsource" && !p.acV && high !== undefined && power.has(netKey(p.board, high))) supplySources.push(p.ref);
    }
  }
  let shift = 0, last: number | undefined;
  for (const s of [...spots.values()].sort((a, b) => a.x - b.x)) { // columns further apart than gap move up
    const x = s.x;
    if (last !== undefined && x - last > gap) shift += x - last - gap;
    last = x;
    s.x = x - shift;
  }
  const rest = [...spots].filter(([ref]) => !supplySources.includes(ref)).map(([, s]) => s);
  if (rest.length) {
    const left = Math.min(...rest.map((s) => s.x)), middle = rest.map((s) => s.y).sort((a, b) => a - b)[rest.length >> 1]!;
    supplySources.sort(natural).forEach((ref, i) => spots.set(ref, { x: left - 150 * (supplySources.length - i), y: middle }));
  }
  for (const s of spots.values()) (s.x = Math.round(s.x / 5) * 5), (s.y = Math.round(s.y / 5) * 5); // the router's grid
  return spots;
}

// moves: parts the user has put somewhere. The others stay where they are placed automatically.
// known: the automatic places of an earlier drawing of this circuit, so that a move need not search again.
export async function drawAny(c: Circuit, maxWidth = 2400, moves: Move[] = [], known?: Pick<Drawing, "spots" | "lines">): Promise<Drawing> {
  const auto = moves.length && known?.spots ? known : await layOut(c, maxWidth);
  return { ...finish(moves.length ? await moved(c, auto, moves) : auto as Drawing, c), auto: auto.spots };
}

// Keeps the automatic places and turns, applies the moves, and wires everything again with our router.
async function moved(c: Circuit, auto: Pick<Drawing, "spots" | "lines">, moves: Move[]): Promise<Drawing> {
  if (!auto.spots || c.boards.length > 1 || c.boards[0]!.sheets.length > 1)
    throw new DrawingError(["parts cannot be moved in this kind of drawing yet (several boards or sheets, connectors, or more than 30 parts)"]);
  const spots = new Map([...auto.spots].map(([ref, s]) => [ref, { ...s, x: onStep(s.x), y: onStep(s.y) }]));
  const unknown = moves.filter((m) => !spots.has(m.ref)).map((m) => `the layout file places ${m.ref}, which is not in the circuit`);
  if (unknown.length) throw new DrawingError(unknown);
  const fixed = moves.filter((m) => m.turn && !turnable(c.parts.find((p) => p.ref === m.ref)!.type));
  if (fixed.length) throw new DrawingError(fixed.map((m) => `${m.ref} cannot be turned: a chip's or connector's sides are fixed`));
  for (const m of moves) {
    const spot = spots.get(m.ref)!;
    if (m.x !== undefined) Object.assign(spot, { x: onStep(m.x), y: onStep(m.y!) });
    if (m.turn) spot.turn = m.turn;
  }
  const d = (await drawFlow(c, true, undefined, { spots, lines: !!auto.lines }))!;
  const wrong = checkDrawing(c, d.svg);
  if (wrong.length) throw new DrawingError(wrong);
  return d;
}

async function layOut(c: Circuit, maxWidth: number): Promise<Drawing> {
  if (!needsFlow(c)) {
    const base = draw(c, maxWidth);
    // One sheet of moderate size; anything else keeps the drawing with supply and ground symbols.
    if (c.boards.length > 1 || c.boards[0]!.sheets.length > 1 || c.parts.length > 30) return base;
    // The places come from the drawing without row breaks: a wired drawing is one picture, and a part moved to a
    // new row would end up left of what feeds it, with its wire running all the way back.
    const line = draw(c, Infinity);
    // First with long empty stretches closed up; as placed if that would crowd something.
    for (const spots of [wired(c, line, 170), wired(c, line, Infinity)]) {
      const whole = await drawFlow(c, true, spots);
      if (!whole || checkDrawing(c, whole.svg).length) continue;
      const blocks = await chipDrawing(c, whole);
      if (blocks) return blocks;
      const rails = supplies(c);
      return tidy(c, whole, async (moved) => {
        for (const s of moved.values()) (s.x = onStep(s.x)), (s.y = onStep(s.y));
        const d = await drawFlow(c, true, moved);
        return d && !checkDrawing(c, d.svg).length ? d : null;
      }, (board, name) => rails.has(netKey(board, name)));
    }
    return (await chipDrawing(c, null)) ?? base; // base joins some pins by name only: any full wiring is better
  }
  // Rows around the op-amps where that works; the general layout engine for everything else, and if the
  // rows drawing does not read back as the circuit.
  const rows = (await drawFlow(c, true))!;
  if (!checkDrawing(c, rows.svg).length) return (await chipDrawing(c, rows)) ?? rows;
  const general = (await drawFlow(c, false))!;
  const wrong = checkDrawing(c, general.svg);
  if (wrong.length) throw new DrawingError(wrong);
  return (await chipDrawing(c, general)) ?? general;
}

// The drawing by chip blocks (chips.ts). A variant is used only if it can be made and has no more crossings and
// no more bends than the other wired drawing, if there is one; among those, fewest crossings, then bends, then shortest wires.
async function chipDrawing(c: Circuit, than: Drawing | null): Promise<Drawing | null> {
  if (c.boards.length > 1 || c.boards[0]!.sheets.length > 1 || c.parts.length > 30) return null;
  const netOf = new Map(c.nets.flatMap((n) => n.pins.map((pin) => [pin, n.name])));
  const rails = supplies(c), board = c.boards[0]!.id;
  const net = (p: Part, pin: string) => netOf.get(`${p.ref}.${pin}`);
  const flag = (n: string | undefined) => n === undefined || isGround(n) || rails.has(netKey(board, n));
  const limit = than ? wireScore(than.svg) : { crossings: Infinity, bends: Infinity, length: Infinity };
  let best: Drawing | null = null, score = limit;
  for (const how of VARIANTS) {
    const spots = chips(c.parts, net, flag, how);
    if (!spots) return null;
    try {
      const d = (await drawFlow(c, true, undefined, { spots, lines: false }))!, now = wireScore(d.svg);
      if (checkDrawing(c, d.svg).length || now.crossings > limit.crossings || now.bends > limit.bends) continue;
      if (best && (now.crossings - score.crossings || now.bends - score.bends || now.length - score.length) >= 0) continue;
      (best = d), (score = now);
    } catch (e) {
      if (!(e instanceof DrawingError)) throw e; // a variant that cannot be wired is simply not used
    }
  }
  return best;
}

// fixed: positions to keep, wired with supply and ground lines; returns null if that cannot be done.
// manual: positions the user chose; anything that cannot be drawn there is a DrawingError saying why.
async function drawFlow(c: Circuit, useRows: boolean, fixed?: Map<string, Spot>, manual?: { spots: Map<string, Spot>; lines: boolean }): Promise<Drawing | null> {
  const asLines = manual ? manual.lines : !!fixed;
  const placed = new Map<string, Spot>();
  const netOf = new Map(c.nets.flatMap((n) => n.pins.map((pin) => [pin, n.name])));
  const supply = supplies(c);
  for (const n of c.nets) if (/^[+-]\d|^V(CC|DD|EE|SS)$/i.test(n.name))
    supply.set(netKey(n.board, n.name), /^-|^V(EE|SS)$/i.test(n.name) ? -1 : 1);
  const out: string[] = [], boxes: Box[] = [], rails: Rail[] = [];
  let top = 0, width = 360;

  const sheets = c.boards.flatMap((b) => b.sheets.map((sheet) => ({ board: b.id, sheet })));
  for (const { board, sheet } of sheets) {
    const parts = c.parts.filter((p) => p.board === board && p.sheet === sheet);
    if (!parts.length) continue;
    const net = (p: Part, pin: string) => netOf.get(`${p.ref}.${pin}`);
    // "ground" and "supply" pins get a symbol; only signal nets become wires.
    const flag = (n: string | undefined) => n === undefined || isGround(n) || supply.has(netKey(board, n));
    const signals = c.nets.filter((n) => n.board === board && !flag(n.name));

    // How far each signal net is from the inputs. Signal flows from low to high, so left to right.
    const level = new Map<string, number>();
    const spread = (from: string[]) => {
      const queue = from.filter((n) => !level.has(n));
      for (const n of queue) level.set(n, level.size ? Math.max(0, ...level.values()) : 0);
      while (queue.length) {
        const here = queue.shift()!;
        for (const p of parts) {
          const pins = pinsOf(p).filter((k) => net(p, k) === here);
          if (!pins.length) continue;
          const onwards = p.type === "opamp" ? (pins.some((k) => k.startsWith("in")) ? ["out"] : []) : pinsOf(p);
          for (const k of onwards) {
            const n = net(p, k);
            if (n === undefined || flag(n) || level.has(n)) continue;
            level.set(n, level.get(here)! + 1);
            queue.push(n);
          }
        }
      }
    };
    const sources = parts.filter((p) => p.type === "vsource" || p.type === "isource");
    spread(sources.flatMap((p) => pinsOf(p).map((k) => net(p, k))).filter((n): n is string => n !== undefined && !flag(n)));
    for (const n of signals) spread([n.name]);
    const depth = (p: Part, k: string) => level.get(net(p, k) ?? "") ?? 0;

    // Does the net go to ground through one part? Then an op-amp with in+ on it is an inverting stage.
    const grounded = (n: string | undefined) => n === undefined ? false : isGround(n) ||
      parts.some((q) => q.type === "resistor" && pinsOf(q).some((k) => net(q, k) === n) && pinsOf(q).some((k) => isGround(net(q, k) ?? "")));

    // Drawn around (x0, y0); pins and box stay relative to that point.
    const upright = (p: Part, x0 = 0, y0 = 0, hint: Hint = {}): Shape => {
      const words = Math.max(p.ref.length, valueText(p).length) * CHAR;
      const above = (y: number) => text(x0, y0 + y - 16, p.ref) + text(x0, y0 + y - 2, valueText(p));
      const beside = (x: number) => text(x0 + x, y0 - 3, p.ref, "start") + text(x0 + x, y0 + 12, valueText(p), "start");
      if (p.type === "opamp") {
        const plusTop = hint.plusTop ?? !grounded(net(p, "in+"));
        return {
          body: opamp(x0, y0, plusTop) + text(x0 + 22, y0 - 34, p.ref, "start") + text(x0 + 22, y0 - 20, valueText(p), "start"),
          x1: -45, y1: -48, x2: Math.max(45, 22 + words), y2: 45,
          pins: {
            "in+": { at: { x: -45, y: plusTop ? -15 : 15 }, side: "WEST" }, "in-": { at: { x: -45, y: plusTop ? 15 : -15 }, side: "WEST" },
            out: { at: { x: 45, y: 0 }, side: "EAST" }, "v+": { at: { x: 0, y: -45 }, side: "NORTH" }, "v-": { at: { x: 0, y: 45 }, side: "SOUTH" },
          },
        };
      }
      if (p.type === "potentiometer") {
        if (flag(net(p, "1")) !== flag(net(p, "3"))) { // one end to ground: stands up like a volume control
          const first = flag(net(p, "3")) ? "1" : "3", last = first === "1" ? "3" : "1";
          return {
            body: potentiometer(x0, y0, 90) + text(x0 - 16, y0 - 3, p.ref, "end") + text(x0 - 16, y0 + 12, valueText(p), "end"),
            x1: -16 - words, y1: -45, x2: 45, y2: 45,
            pins: { [first]: { at: { x: 0, y: -45 }, side: "NORTH" }, "2": { at: { x: 45, y: 0 }, side: "EAST" }, [last]: { at: { x: 0, y: 45 }, side: "SOUTH" } },
          };
        }
        const [left, right] = hint.left ? [hint.left, hint.left === "1" ? "3" : "1"] : depth(p, "1") <= depth(p, "3") ? ["1", "3"] : ["3", "1"];
        const flip = hint.wiperUp ?? false;
        return {
          body: potentiometer(x0, y0, 0, flip) + (flip ? text(x0, y0 + 24, p.ref) + text(x0, y0 + 38, valueText(p)) : above(-14)),
          x1: Math.min(-45, -words / 2), y1: flip ? -45 : -44, x2: Math.max(45, words / 2), y2: 45,
          pins: { [left!]: { at: { x: -45, y: 0 }, side: "WEST" }, [right!]: { at: { x: 45, y: 0 }, side: "EAST" }, "2": { at: { x: 0, y: flip ? -45 : 45 }, side: flip ? "NORTH" : "SOUTH" } },
        };
      }
      if (isTransistor(p.type)) {
        const pins = Object.fromEntries(Object.entries(transistorPins(p.type)).map(([k, [x, y]]) =>
          [k, { at: { x, y }, side: (x < 0 ? "WEST" : y < 0 ? "NORTH" : "SOUTH") as Side }]));
        return { body: symbol(p.type, x0, y0, 0) + beside(32), x1: -30, y1: -40, x2: 32 + words, y2: 40, pins };
      }
      if (p.type === "ic" && hint.pins) {
        const all = Object.values(hint.pins);
        const edge = (side: Side, pick: (v: number[]) => number, get: (q: { x: number; y: number }) => number, none: number) => {
          const v = all.filter((q) => q.side === side).map(get);
          return v.length ? pick(v) : none;
        };
        const ys = all.filter((q) => q.side === "WEST" || q.side === "EAST").map((q) => q.y);
        const half = Math.max(50, ...all.filter((q) => q.side === "WEST" || q.side === "EAST").map((q) => Math.abs(q.x) - 15));
        const y1 = edge("NORTH", (v) => Math.max(...v) + 15, (q) => q.y, Math.min(0, ...ys) - 30);
        const y2 = edge("SOUTH", (v) => Math.min(...v) - 15, (q) => q.y, Math.max(0, ...ys) + 30);
        let body = `<rect x="${x0 - half}" y="${y0 + y1}" width="${2 * half}" height="${y2 - y1}"/>` +
          text(x0 + 10, y0 - 6, p.ref, "start") + text(x0 + 10, y0 + 9, valueText(p), "start");
        const pins: Record<string, Pin> = {};
        for (const [k, q] of Object.entries(hint.pins)) {
          pins[k] = { at: { x: q.x, y: q.y }, side: q.side };
          const inner = { x: q.side === "WEST" ? -half : q.side === "EAST" ? half : q.x, y: q.side === "NORTH" ? y1 : q.side === "SOUTH" ? y2 : q.y };
          body += `<path d="M${x0 + q.x} ${y0 + q.y}L${x0 + inner.x} ${y0 + inner.y}"/>`;
          body += q.side === "WEST" || q.side === "EAST"
            ? text(x0 + inner.x - 5 * OUT[q.side].x, y0 + q.y + 4, p.pinTable![k]!, q.side === "EAST" ? "end" : "start") +
              text(x0 + inner.x + 4 * OUT[q.side].x, y0 + q.y - 4, k, q.side === "EAST" ? "start" : "end")
            : text(x0 + q.x, y0 + inner.y + (q.side === "NORTH" ? 14 : -6), p.pinTable![k]!) +
              text(x0 + q.x + 4, y0 + inner.y + (q.side === "NORTH" ? -5 : 13), k, "start");
        }
        const xs = all.map((q) => q.x), tall = all.map((q) => q.y);
        return { body, x1: Math.min(-half, ...xs), y1: Math.min(y1, ...tall), x2: Math.max(half, ...xs), y2: Math.max(y2, ...tall), pins };
      }
      if (p.type === "connector" || p.type === "ic") {
        const names = pinsOf(p);
        const where = (k: string): Side => p.type === "connector" ? (hint.pins ? "WEST" : "EAST") : icSide(p.pinTable![k]!) === "right" ? "EAST" : "WEST";
        const label = (k: string) => (p.type === "ic" ? `${k} ${p.pinTable![k]}` : k);
        const longest = Math.max(...names.map((k) => label(k).length)) * CHAR;
        const half = Math.ceil(Math.max(words, longest * 2 + 30) / 2);
        const count = { EAST: 0, WEST: 0, NORTH: 0, SOUTH: 0 };
        const rows = Math.max(names.filter((k) => where(k) === "EAST").length, names.filter((k) => where(k) === "WEST").length);
        const h = rows * 30 + 10;
        const pins: Record<string, Pin> = {};
        let body = `<rect x="${x0 - half}" y="${y0 - h / 2}" width="${2 * half}" height="${h}"/>` + above(-h / 2 - 2);
        for (const k of names) {
          const side = where(k), x = side === "EAST" ? half : -half, y = -h / 2 + 20 + count[side]++ * 30;
          body += text(x0 + x - 6 * OUT[side].x, y0 + y + 4, label(k), side === "EAST" ? "end" : "start");
          pins[k] = { at: { x, y }, side };
        }
        return { body, x1: -half, y1: -h / 2 - 34, x2: half, y2: h / 2, pins };
      }
      const [a, b] = pinsOf(p) as [string, string];
      const fa = flag(net(p, a)), fb = flag(net(p, b));
      if (fa || fb) { // to ground or supply: upright, ground down, positive supply up
        const rank = (k: string) => { const n = net(p, k); return n === undefined || !flag(n) ? 1 : isGround(n) ? 0 : supply.get(netKey(board, n)) === 1 ? 2 : 0; };
        const [up, down] = rank(a) >= rank(b) ? [a, b] : [b, a];
        const turn = up === a ? 90 : 270;
        return {
          body: symbol(p.type, x0, y0, turn, !!p.acV) + beside(22), x1: p.type === "led" ? -34 : -22, y1: -45, x2: 22 + words, y2: 45,
          pins: { [up]: { at: { x: 0, y: -45 }, side: "NORTH" }, [down]: { at: { x: 0, y: 45 }, side: "SOUTH" } },
        };
      }
      if (hint.top) {
        const down = hint.top === a ? b : a;
        return {
          body: symbol(p.type, x0, y0, hint.top === a ? 90 : 270, !!p.acV) + beside(22), x1: p.type === "led" ? -34 : -22, y1: -45, x2: 22 + words, y2: 45,
          pins: { [hint.top]: { at: { x: 0, y: -45 }, side: "NORTH" }, [down]: { at: { x: 0, y: 45 }, side: "SOUTH" } },
        };
      }
      const [left, right] = hint.left ? [hint.left, hint.left === a ? b : a] : depth(p, a) <= depth(p, b) ? [a, b] : [b, a];
      return {
        body: symbol(p.type, x0, y0, left === a ? 0 : 180, !!p.acV) + above(-14), x1: Math.min(-45, -words / 2), y1: -44, x2: Math.max(45, words / 2), y2: 22,
        pins: { [left]: { at: { x: -45, y: 0 }, side: "WEST" }, [right]: { at: { x: 45, y: 0 }, side: "EAST" } },
      };
    };

    // Half the size of the symbol itself, by which parts may not overlap and wires may not pass.
    const halves = (p: Part, s: Shape): [number, number] => {
      const side = s.pins[Object.keys(s.pins)[0]!]!.side, flat = side === "WEST" || side === "EAST";
      return p.type === "opamp" ? [45, 34] : p.type === "potentiometer" ? (flat ? [45, 14] : [16, 45]) : flat ? [45, 16] : [18, 45];
    };
    // A part the user turned: the symbol and pins of the upright one, turned, with its words put beside it.
    const turnedSolid = (p: Part, hint: Hint) => {
      const s = upright(p, 0, 0, hint), [w, h] = halves(p, s);
      return turnArea(isTransistor(p.type) ? { x1: -20, y1: -32, x2: 24, y2: 32 } : { x1: -w, y1: -h, x2: w, y2: h }, hint.turn!);
    };
    const shape = (p: Part, x0 = 0, y0 = 0, hint: Hint = {}): Shape => {
      const s = upright(p, x0, y0, hint), t: Turn | undefined = hint.turn;
      if (!t) return s;
      const pins = Object.fromEntries(Object.entries(s.pins).map(([k, pin]) => [k, { at: turnPoint(pin.at, t), side: turnSide(pin.side, t) }]));
      const drawn = s.body.replace(/<text [^>]*>[^<]*<\/text>/g, "");
      const symbolOnly = p.type === "opamp" ? opamp(x0, y0, hint.plusTop ?? !grounded(net(p, "in+")), t) : `<g transform="rotate(${t} ${x0} ${y0})">${drawn}</g>`;
      const solidArea = turnedSolid(p, hint), words = Math.max(p.ref.length, valueText(p).length) * CHAR;
      const at = labelSpot(solidArea, Object.values(pins), words);
      const ends = Object.values(pins).map((q) => q.at);
      return {
        body: symbolOnly + text(x0 + at.x, y0 + at.y + 11, p.ref, "start") + text(x0 + at.x, y0 + at.y + 26, valueText(p), "start"),
        x1: Math.min(solidArea.x1, at.x - 2, ...ends.map((q) => q.x)), y1: Math.min(solidArea.y1, at.y - 2, ...ends.map((q) => q.y)),
        x2: Math.max(solidArea.x2, at.x + words + 2, ...ends.map((q) => q.x)), y2: Math.max(solidArea.y2, at.y + 31, ...ends.map((q) => q.y)),
        pins,
      };
    };

    const spots: Map<string, Spot> | null = manual?.spots ?? fixed ?? (useRows ? stage(parts, net, flag) : null);
    const lines = new Map<string, Terminal[]>(); // ground and supply nets drawn as lines

    // Two pins close together on one side: a ground symbol hanging from the upper one would land on the lower
    // one's symbol. The upper one gets a longer stub, so that the two stand side by side.
    const longer = (p: Part, s: Shape): Map<string, number> => {
      const found = new Map<string, number>();
      for (const side of ["WEST", "EAST"] as const) {
        const pins = Object.entries(s.pins).filter(([k, pin]) => pin.side === side && net(p, k) !== undefined && flag(net(p, k))).sort((a, b) => a[1].at.y - b[1].at.y);
        pins.slice(0, -1).forEach(([k, pin], i) => {
          const [next, below] = pins[i + 1]!, upper = net(p, k)!, lower = net(p, next)!;
          const hangs = isGround(upper) || supply.get(netKey(board, upper)) !== 1;
          if (hangs && upper !== lower && below.at.y - pin.at.y < 40) found.set(k, Math.max(50, lower.length * 4 + 30));
        });
      }
      return found;
    };

    // Each node is the part plus, for ground and supply pins, room for the symbol.
    const nodes = parts.map((p) => {
      const hint: Hint = spots?.get(p.ref) ?? {};
      const s = shape(p, 0, 0, hint);
      let { x1, y1, x2, y2 } = s;
      const far = longer(p, s);
      for (const [k, pin] of Object.entries(s.pins)) {
        const n = net(p, k);
        if (!flag(n)) continue;
        const room = Math.max(12, ((n?.length ?? 0) * CHAR) / 2 + 2);
        if (pin.side === "SOUTH") (y2 = Math.max(y2, pin.at.y + 40)), (x1 = Math.min(x1, pin.at.x - room)), (x2 = Math.max(x2, pin.at.x + room));
        else if (pin.side === "NORTH") (y1 = Math.min(y1, pin.at.y - 40)), (x1 = Math.min(x1, pin.at.x - room)), (x2 = Math.max(x2, pin.at.x + room));
        else if (pin.side === "WEST") (x1 = Math.min(x1, pin.at.x - 20 - 2 * room - (far.get(k) ?? 0))), (y2 = Math.max(y2, pin.at.y + 40));
        else (x2 = Math.max(x2, pin.at.x + 20 + 2 * room + (far.get(k) ?? 0))), (y2 = Math.max(y2, pin.at.y + 40));
      }
      [x1, y1, x2, y2] = [Math.floor(x1 / 10) * 10 - 10, Math.floor(y1 / 10) * 10, Math.ceil(x2 / 10) * 10 + 10, Math.ceil(y2 / 10) * 10];
      return { p, s, hint, far, x1, y1, x2, y2 };
    });
    // Where a wire leaves the box for a pin: straight out from the pin to the edge of its node.
    const edgeOf = (n: (typeof nodes)[number], pin: Pin): Point =>
      pin.side === "WEST" ? { x: n.x1, y: pin.at.y } : pin.side === "EAST" ? { x: n.x2, y: pin.at.y }
        : pin.side === "NORTH" ? { x: pin.at.x, y: n.y1 } : { x: pin.at.x, y: n.y2 };

    const edges: { id: string; sources: string[]; targets: string[]; net: string }[] = [];
    for (const n of signals) {
      const pins = nodes.flatMap((node) => pinsOf(node.p).filter((k) => net(node.p, k) === n.name).map((k) => ({ node, k })));
      // Wires start at an output if the net has one, else at the leftmost kind of pin.
      const rank = ({ node, k }: (typeof pins)[number]) => (node.p.type === "opamp" && k === "out" ? 0 : node.s.pins[k]!.side === "EAST" ? 1 : node.s.pins[k]!.side === "WEST" ? 3 : 2);
      pins.sort((a, b) => rank(a) - rank(b) || natural(a.node.p.ref, b.node.p.ref));
      const [first, ...rest] = pins;
      rest.forEach((to, i) => edges.push({ id: `${n.name}#${i}`, net: n.name, sources: [`${first!.node.p.ref}.${first!.k}`], targets: [`${to.node.p.ref}.${to.k}`] }));
    }
    const graph: ElkNode = {
      id: "root",
      layoutOptions: {
        "elk.algorithm": "layered", "elk.direction": "RIGHT", "elk.edgeRouting": "ORTHOGONAL", "elk.randomSeed": "1",
        "elk.layered.spacing.nodeNodeBetweenLayers": "30", "elk.spacing.nodeNode": "30", "elk.spacing.edgeNode": "20",
        "elk.spacing.edgeEdge": "20", "elk.layered.spacing.edgeNodeBetweenLayers": "20", "elk.layered.spacing.edgeEdgeBetweenLayers": "20",
        "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX", "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
        "elk.separateConnectedComponents": "true", "elk.aspectRatio": "1.8",
      },
      children: nodes.map((n) => ({
        id: n.p.ref, width: n.x2 - n.x1, height: n.y2 - n.y1, layoutOptions: { "elk.portConstraints": "FIXED_POS" },
        ports: Object.entries(n.s.pins).filter(([k]) => !flag(net(n.p, k))).map(([k, pin]) => {
          const at = edgeOf(n, pin);
          return { id: `${n.p.ref}.${k}`, x: at.x - n.x1, y: at.y - n.y1, width: 0, height: 0, layoutOptions: { "elk.port.side": pin.side } };
        }),
      })),
      edges: edges.map(({ id, sources, targets }) => ({ id, sources, targets })),
    };
    const laid: ElkNode = spots ? { id: "rows" } : await (await layoutEngine()).layout(graph);

    const g: string[] = [text(10, top + 20, `Board ${board}, sheet ${sheet}`, "start")];
    const lineOnTop = asLines && parts.some((p) => pinsOf(p).some((k) => supply.get(netKey(board, net(p, k) ?? "")) === 1));
    const dx = 40, dy = top + 40 + (lineOnTop ? 55 : 0); // room for the supply line on top
    const round = Math.round;
    const onGrid = (v: number) => Math.floor(v / 5) * 5;
    const minX = spots ? onGrid(Math.min(...nodes.map((n) => spots.get(n.p.ref)!.x + n.x1))) : 0;
    const minY = spots ? onGrid(Math.min(...nodes.map((n) => spots.get(n.p.ref)!.y + n.y1))) : 0;
    // The user's positions are drawing positions: everything shifts only if something would leave the sheet.
    const fit = (edge: number, want: number) => Math.max(0, Math.ceil((want - 10 - edge) / STEP) * STEP);
    const sx = manual ? fit(Math.min(...nodes.map((n) => manual.spots.get(n.p.ref)!.x + n.x1)), dx) : dx - minX;
    const sy = manual ? fit(Math.min(...nodes.map((n) => manual.spots.get(n.p.ref)!.y + n.y1)), dy) : dy - minY;
    // origin: the top left corner of each node.
    const origin = new Map(spots
      ? nodes.map((n) => { const q = spots.get(n.p.ref)!; return [n.p.ref, { x: q.x + n.x1 + sx, y: q.y + n.y1 + sy }]; })
      : laid.children!.map((k) => [k.id, { x: dx + round(k.x!), y: dy + round(k.y!) }]));
    const segments = new Map<string, [Point, Point][]>();
    const join = (name: string, a: Point, b: Point) => {
      if (a.x === b.x && a.y === b.y) return;
      if (!segments.has(name)) segments.set(name, []);
      segments.get(name)!.push([a, b]);
    };
    const label = (x: number, y: number, name: string, at: Point, anchor = "start") =>
      text(x, y, name, anchor, ` data-net="${escape(name)}" data-at="${at.x} ${at.y}"`);
    const ends = new Map<string, Point>(); // "REF.pin" -> where its wire leaves the node
    const solid: Rect[] = [], terminals = new Map<string, Terminal[]>(); // for the rows drawing
    let bottom = top + 60;
    for (const n of nodes) {
      const o = origin.get(n.p.ref)!, cx = o.x - n.x1, cy = o.y - n.y1;
      const move = (q: Point) => ({ x: q.x + cx, y: q.y + cy });
      placed.set(n.p.ref, { ...n.hint, x: cx, y: cy });
      const pins: Record<string, Point> = {};
      let body = shape(n.p, cx, cy, n.hint).body;
      for (const [k, pin] of Object.entries(n.s.pins)) {
        const at = (pins[k] = move(pin.at));
        const name = net(n.p, k), d = OUT[pin.side];
        if (name === undefined) body += cross(at);
        else if (!flag(name)) {
          const end = move(edgeOf(n, pin));
          ends.set(`${n.p.ref}.${k}`, end);
          if (spots) terminals.set(name, [...(terminals.get(name) ?? []), { at, out: d }]);
          else join(name, at, end);
        } else if (asLines) {
          lines.set(name, [...(lines.get(name) ?? []), { at, out: d }]);
        } else {
          const up = !isGround(name) && supply.get(netKey(board, name)) === 1;
          const vertical = up ? -1 : 1;
          let tip = { x: at.x + 10 * d.x, y: at.y + 10 * d.y };
          if (d.x) {
            tip = { x: at.x + (20 + (n.far.get(k) ?? 0)) * d.x, y: at.y };
            join(name, at, tip);
            const down = { x: tip.x, y: tip.y + 10 * vertical };
            join(name, tip, down);
            tip = down;
          } else join(name, at, tip);
          if (isGround(name)) {
            if (d.y === -1) { // a ground pin facing up: go round to the side first
              const side = { x: tip.x + 30, y: tip.y }, low = { x: tip.x + 30, y: tip.y + 10 };
              join(name, tip, side), join(name, side, low), (tip = low);
            }
            g.push(ground(tip.x, tip.y));
            solid.push({ x1: tip.x - 13, y1: tip.y, x2: tip.x + 13, y2: tip.y + 20 });
            rails.push({ net: name, board, sheet, y: tip.y, x1: tip.x, x2: tip.x });
          } else {
            g.push(`<path d="M${tip.x - 11} ${tip.y}L${tip.x + 11} ${tip.y}"/>`, label(tip.x, tip.y + (d.x ? (up ? -6 : 15) : d.y < 0 ? -6 : 15), name, tip, "middle"));
            rails.push({ net: name, board, sheet, y: tip.y, x1: tip.x, x2: tip.x });
          }
        }
      }
      g.push(`<g data-ref="${escape(n.p.ref)}">${body}${Object.entries(pins).map(([k, at]) => pinMark(`${n.p.ref}.${k}`, at)).join("")}</g>`);
      boxes.push({ ref: n.p.ref, x: o.x + 10, y: o.y, w: n.x2 - n.x1 - 20, h: n.y2 - n.y1, pins });
      bottom = Math.max(bottom, o.y + n.y2 - n.y1);
      width = Math.max(width, o.x + n.x2 - n.x1 + 40);
    }

    const anchors = new Map<string, Set<string>>(); // net -> points where a wire may end
    const anchor = (name: string, q: Point) => anchors.set(name, (anchors.get(name) ?? new Set()).add(`${q.x} ${q.y}`));
    if (spots) {
      // The parts themselves, their leads, and every text are solid for the router.
      for (const n of nodes) {
        const o = origin.get(n.p.ref)!, cx = o.x - n.x1, cy = o.y - n.y1;
        const [w, h] = halves(n.p, n.s), t = n.hint.turn;
        const box = boxes.find((b) => b.ref === n.p.ref)!;
        if (t) {
          const q = turnedSolid(n.p, n.hint), area = { x1: cx + q.x1, y1: cy + q.y1, x2: cx + q.x2, y2: cy + q.y2 };
          solid.push(area);
          Object.assign(box, { x: area.x1 + 2, y: area.y1, w: area.x2 - area.x1 - 4, h: area.y2 - area.y1 });
        } else {
          if (n.p.type === "ic" || n.p.type === "connector") solid.push({ x1: cx + n.s.x1, y1: cy + n.s.y1, x2: cx + n.s.x2, y2: cy + n.s.y2 });
          else if (isTransistor(n.p.type)) solid.push({ x1: cx - 20, y1: cy - 32, x2: cx + 24, y2: cy + 32 });
          else solid.push({ x1: cx - w, y1: cy - h, x2: cx + w, y2: cy + h });
          Object.assign(box, { x: cx - w + 5, y: cy - h, w: 2 * w - 10, h: 2 * h });
        }
        // Keep the feedback wire off the op-amp's output, leaving a stretch that can carry the net's name.
        if (n.p.type === "opamp") for (const s of [-1, 1]) {
          const strip = { x1: 45, y1: Math.min(4 * s, 34 * s), x2: 80, y2: Math.max(4 * s, 34 * s) };
          const q = t ? turnArea(strip, t) : strip;
          solid.push({ x1: cx + q.x1, y1: cy + q.y1, x2: cx + q.x2, y2: cy + q.y2 });
        }
      }
      // Rows only suit some circuits: if parts or texts would land on each other, use the general engine.
      const bodies = boxes.filter((b) => nodes.some((n) => n.p.ref === b.ref)).map((b) => ({ x1: b.x, y1: b.y, x2: b.x + b.w, y2: b.y + b.h }));
      const words: Rect[] = [];
      const hit = (a: Rect, b: Rect) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
      const on = boxes.filter((b) => nodes.some((n) => n.p.ref === b.ref));
      const clashes = bodies.flatMap((a, i) => bodies.slice(i + 1).flatMap((b, j) => (hit(a, b) ? [`${on[i]!.ref} and ${on[i + 1 + j]!.ref} are on top of each other`] : [])));
      if (clashes.length && manual) throw new DrawingError(clashes);
      if (clashes.length) return fixed ? null : drawFlow(c, false);
      for (const m of g.join("").matchAll(/<text x="([-\d.]+)" y="([-\d.]+)" text-anchor="(\w+)"[^>]*>([^<]*)</g)) {
        const x = +m[1]!, y = +m[2]!, w = m[4]!.length * CHAR, x1 = m[3] === "middle" ? x - w / 2 : m[3] === "end" ? x - w : x;
        const word = { x1, y1: y - 10, x2: x1 + w, y2: y + 2 };
        const other = words.findIndex((o) => hit(o, word));
        if (other >= 0 && manual) throw new DrawingError([`the texts "${[...g.join("").matchAll(/<text [^>]*>([^<]*)</g)].map((t) => t[1])[other]}" and "${m[4]}" are on top of each other at ${x},${y}`]);
        if (other >= 0) return fixed ? null : drawFlow(c, false);
        words.push(word);
        solid.push({ x1: x1 - 2, y1: y - 13, x2: x1 + w + 2, y2: y + 5 });
      }
      // The lines: supplies above everything, ground below, a negative supply below that.
      const solids = [...boxes.filter((b) => nodes.some((n) => n.p.ref === b.ref)).flatMap((b) => [b.y, b.y + b.h]), ...[...lines.values()].flat().map((t) => t.at.y)];
      let highest = Math.floor(Math.min(...solids) / 5) * 5 - 25, lowest = Math.ceil(Math.max(...solids) / 5) * 5 + 25;
      for (const [name, list] of [...lines].sort(([a], [b]) => Number(isGround(b)) - Number(isGround(a)) || natural(a, b))) {
        const up = !isGround(name) && supply.get(netKey(board, name)) === 1;
        const y = up ? highest : lowest;
        if (up) highest -= 40;
        else lowest += 40;
        const xs = list.map((t) => t.at.x), x1 = Math.min(...xs), x2 = Math.max(...xs);
        segments.set(name, [...(segments.get(name) ?? []), [{ x: x1, y }, { x: x2, y }]]);
        anchor(name, { x: x1, y });
        rails.push({ net: name, board, sheet, y, x1, x2 });
        g.push(isGround(name) ? ground(x1, y) : label(x1, y - 7, name, { x: x1, y }, "middle"));
        terminals.set(name, list);
        bottom = Math.max(bottom, y + 30);
        width = Math.max(width, x2 + 40);
      }
      const drawn = [...segments].flatMap(([name, list]) => list.map(([a, b]): [string, Point, Point] => [name, a, b]));
      for (const [name, list] of terminals) for (const t of list) anchor(name, t.at);
      for (const [name, a, b] of drawn) anchor(name, a), anchor(name, b);
      const unrouted: string[] = [];
      const routed = route([...terminals], solid, drawn, unrouted);
      if (!routed && manual) throw new DrawingError([`no wire path could be found for net ${unrouted[0]}: move the parts on it further apart`]);
      if (!routed) return fixed ? null : drawFlow(c, false);
      segments.clear();
      for (const [name, list] of routed) for (const [a, b] of list) {
        join(name, a, b);
        for (const q of [a, b]) (bottom = Math.max(bottom, q.y)), (width = Math.max(width, q.x + 40));
      }
    }

    // The engine's routes. Their ends are set exactly on our pin leads, keeping every piece straight.
    for (const e of laid.edges ?? []) {
      const { net: name, sources: [from], targets: [to] } = edges.find((x) => x.id === e.id)!;
      for (const section of e.sections ?? []) {
        const move = (q: Point) => ({ x: dx + round(q.x), y: dy + round(q.y) });
        const points = [section.startPoint, ...(section.bendPoints ?? []), section.endPoint].map(move);
        const snap = (i: number, j: number, want: Point) => {
          const here = points[i]!, next = points[j]!;
          if (j >= 0 && next && here.x === next.x) next.x = want.x;
          else if (next && here.y === next.y) next.y = want.y;
          points[i] = { ...want };
        };
        snap(0, 1, ends.get(from!)!);
        snap(points.length - 1, points.length - 2, ends.get(to!)!);
        points.slice(1).forEach((q, i) => join(name, points[i]!, q));
        for (const q of points) (bottom = Math.max(bottom, q.y)), (width = Math.max(width, q.x + 40));
      }
    }

    // Cut each net's wires where they meet and drop doubled pieces, then put dots where three things meet.
    const named = new Set(c.goals.filter((goal) => goal.board === board).map((goal) => goal.net));
    for (const [name, list] of segments) {
      const points = list.flat();
      const pieces = new Map<string, [Point, Point]>();
      for (const [a, b] of list) {
        const on = points.filter((q) => (a.x === b.x ? q.x === a.x && (q.y - a.y) * (q.y - b.y) <= 0 : q.y === a.y && (q.x - a.x) * (q.x - b.x) <= 0))
          .sort((p, q) => p.x - q.x || p.y - q.y);
        on.slice(1).forEach((q, i) => {
          const p = on[i]!;
          if (p.x !== q.x || p.y !== q.y) pieces.set(`${p.x} ${p.y} ${q.x} ${q.y}`, [p, q]);
        });
      }
      // Drop stray ends: a piece that stops at no pin, ground or supply symbol.
      const key = (q: Point) => `${q.x} ${q.y}`, keep = anchors.get(name);
      for (let more = !!spots; more;) {
        more = false;
        const ends = new Map<string, number>();
        for (const piece of pieces.values()) for (const q of piece) ends.set(key(q), (ends.get(key(q)) ?? 0) + 1);
        for (const [id, piece] of pieces) if (piece.some((q) => ends.get(key(q)) === 1 && !keep?.has(key(q)))) pieces.delete(id), (more = true);
      }
      g.push([...pieces.values()].map(([a, b]) => wire(a, b)).join(""));
      g.push(dots([...pieces.values()], marksOf(boxes, g.join(""))));
      if (named.has(name) || (asLines && /^(IN|OUT)\d*$/i.test(name))) { // name the net on its longest flat piece that is long enough
        const runs: [Point, Point][] = []; // touching flat pieces count as one
        for (const [a, b] of [...pieces.values()].filter(([a, b]) => a.y === b.y).map(([a, b]): [Point, Point] => (a.x < b.x ? [a, b] : [b, a])).sort(([a], [b]) => a.y - b.y || a.x - b.x)) {
          const last = runs[runs.length - 1];
          if (last && last[1].x === a.x && last[1].y === a.y) last[1] = b;
          else runs.push([a, b]);
        }
        // Not over other words; a name that has nowhere clear is left out.
        const taken = [...g.join("").matchAll(/<text x="([-\d.]+)" y="([-\d.]+)" text-anchor="(\w+)"[^>]*>([^<]*)</g)].map((m) => {
          const w = m[4]!.length * CHAR, x = +m[1]! - (m[3] === "middle" ? w / 2 : m[3] === "end" ? w : 0);
          return { x1: x, x2: x + w, y1: +m[2]! - 9, y2: +m[2]! + 1 }; // the height of the letters
        });
        const clear = (q: Point) => taken.every((t) => q.x + 4 >= t.x2 || q.x + 4 + name.length * CHAR <= t.x1 || q.y - 14 >= t.y2 || q.y - 4 <= t.y1);
        const flat = runs.filter(([a, b]) => b.x - a.x >= name.length * CHAR + 8 && clear(a))
          .sort(([a, b], [p, q]) => q.x - p.x - (b.x - a.x))[0];
        if (flat) g.push(label(flat[0].x + 4, flat[0].y - 5, name, flat[0]));
      }
    }
    // Supply sources of an op-amp drawing stand apart, as usual; say what they are.
    const feed = useRows && !fixed && !manual ? boxes.filter((b) => parts.some((p) => p.ref === b.ref && p.type === "vsource" && pinsOf(p).every((k) => flag(net(p, k))))) : [];
    if (spots && feed.length) g.push(text(Math.min(...feed.map((b) => b.x)), Math.min(...feed.map((b) => b.y)) - 38, "Power supply", "start"));
    out.push(`<g data-board="${escape(board)}">${g.join("")}</g>`);
    top = bottom + 30;
  }

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${top}" viewBox="0 0 ${width} ${top}" role="img" aria-label="Schematic">` +
    `<style>path,rect,circle{fill:none;stroke:#111;stroke-width:1.6}circle.dot,path.f{fill:#111}text{font:13px monospace;fill:#111}</style>` +
    `<rect width="${width}" height="${top}" style="fill:#fff;stroke:none"/>${out.join("")}</svg>`;
  return { svg, parts: boxes, nets: rails, width, height: top, spots: placed, lines: asLines };
}
