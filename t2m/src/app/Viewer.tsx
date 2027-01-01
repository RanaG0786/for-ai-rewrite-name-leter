// The drawing is never cut up to suit the screen. It is shown whole, at a size that can be read, and the
// reader moves around it: drag, pinch, wheel, Fit. A tap picks a part or a net and lights it up.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { valueText } from "../core/draw.ts";
import { pinsOf, turnable } from "../core/model.ts";
import type { Built } from "../core/project.ts";
import { netShapes } from "../core/roundtrip.ts";
import { onStep } from "../core/layout.ts";
import { boundsOf, hit, partAt, type Target } from "./pick.ts";

const READABLE = 0.8; // 13 px lettering is still about 10 px
const LARGEST = 4;

interface View { s: number; x: number; y: number } // scale, and where the drawing's corner is in the window
export interface Selection { target: Target; zoom: number } // "zoom" changes when the view should go there

// Moving and turning parts. The drawing is redone when the finger lets go.
export interface Drag {
  busy: boolean; moved: boolean; canUndo: boolean; canRedo: boolean;
  refused: { what: string; reasons: string[] } | null;
  stuck: string[]; // why saved places cannot be used; the automatic drawing is shown meanwhile
  drop: (ref: string, dx: number, dy: number) => void; rotate: (ref: string) => void;
  undo: () => void; redo: () => void; reset: () => void;
}

export function Viewer({ url, built, selection, onSelect, drag }: {
  drag?: Drag; url: string; built: Built; selection: Selection | null; onSelect: (target: Target | null) => void;
}) {
  const { width, height, svg, parts } = built.drawing;
  const nets = useMemo(() => netShapes(built.circuit, svg), [built]);
  const origin = useMemo(() => /viewBox="(\S+) (\S+)/.exec(svg)!.slice(1).map(Number), [svg]);
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View | null>(null); // null: the starting view
  const [full, setFull] = useState(false);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const tap = useRef<{ x: number; y: number } | null>(null); // null once the touch has become a drag or pinch
  const held = useRef<{ ref: string; x: number; y: number } | null>(null); // the part under the first finger
  const [ghost, setGhost] = useState<{ ref: string; dx: number; dy: number } | null>(null); // where it is going

  const start = Math.max(Math.min(1, room.w / width || 1), READABLE);
  const fit = room.w ? Math.min(1, room.w / width, room.h / height) : 1;
  const tall = full ? undefined : Math.max(260, Math.min(height * start, innerHeight * 0.7));

  // Kept so that the drawing cannot be dragged out of sight; one that fits is centred.
  const keep = ({ s, x, y }: View): View => {
    const scale = Math.min(LARGEST, Math.max(fit, s));
    const along = (at: number, size: number, space: number) => (size <= space ? (space - size) / 2 : Math.min(0, Math.max(space - size, at)));
    return { s: scale, x: along(x, width * scale, room.w), y: along(y, height * scale, room.h) };
  };
  const shown = keep(view ?? { s: start, x: 0, y: 0 });
  const units = (p: { x: number; y: number }) => ({ x: (p.x - shown.x) / shown.s + origin[0]!, y: (p.y - shown.y) / shown.s + origin[1]! });

  // Zoom so that the window's point (px, py) stays on the same spot of the drawing.
  const zoomed = (v: View, factor: number, px: number, py: number): View => {
    const s = Math.min(LARGEST, Math.max(fit, v.s * factor));
    return keep({ s, x: px - ((px - v.x) * s) / v.s, y: py - ((py - v.y) * s) / v.s });
  };
  const zoom = (factor: number) => setView(zoomed(shown, factor, room.w / 2, room.h / 2));
  const scaleTo = (s: number) => setView(zoomed(shown, s / shown.s, room.w / 2, room.h / 2));

  useLayoutEffect(() => {
    const b = box.current!;
    const watch = new ResizeObserver(() => setRoom({ w: b.clientWidth, h: b.clientHeight }));
    watch.observe(b);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    const leave = (e: KeyboardEvent) => e.key === "Escape" && setFull(false);
    addEventListener("keydown", leave);
    return () => removeEventListener("keydown", leave);
  }, []);
  // The wheel zooms the drawing instead of scrolling the page. React's own wheel handler cannot stop that.
  const onWheel = useRef((_: WheelEvent) => {});
  onWheel.current = (e: WheelEvent) => {
    e.preventDefault();
    const at = box.current!.getBoundingClientRect();
    setView(zoomed(shown, Math.exp(-e.deltaY * (e.deltaMode ? 16 : 1) * 0.0015), e.clientX - at.left, e.clientY - at.top));
  };
  useEffect(() => {
    const b = box.current!, turn = (e: WheelEvent) => onWheel.current(e);
    b.addEventListener("wheel", turn, { passive: false });
    return () => b.removeEventListener("wheel", turn);
  }, []);

  // A redraw is over: the outline goes. If the whole sheet had to shift to make room, shift the view back.
  const before = useRef(built);
  useLayoutEffect(() => {
    const old = before.current;
    before.current = built;
    if (old === built) return;
    const steady = built.drawing.parts.map((b) => {
      const was = old.drawing.parts.find((p) => p.ref === b.ref);
      return was && `${b.x - was.x} ${b.y - was.y}`;
    });
    // The shift that most parts share; the dragged one is the exception.
    const [dx = 0, dy = 0] = (steady.sort((a, b) => steady.filter((s) => s === b).length - steady.filter((s) => s === a).length)[0] ?? "0 0").split(" ").map(Number);
    const wasFit = room.w ? Math.min(1, room.w / old.drawing.width, room.h / old.drawing.height) : 1;
    // A view that showed everything goes on showing everything; a closer one stays where it was.
    setView((v) => v && (v.s <= wasFit * 1.01 ? { s: 0, x: 0, y: 0 } : { ...v, x: v.x - dx * v.s, y: v.y - dy * v.s }));
  }, [built]);
  useEffect(() => { if (!drag?.busy) setGhost(null); }, [drag?.busy]);

  // A problem or goal was tapped in a list: go to it.
  useEffect(() => {
    const area = selection?.zoom ? boundsOf(selection.target, nets, parts) : null;
    if (!area || !room.w) return;
    const s = Math.min(LARGEST, Math.max(fit, Math.min(1.5, room.w / (area.w + 100), room.h / (area.h + 100))));
    setView(keep({ s, x: room.w / 2 - (area.x + area.w / 2 - origin[0]!) * s, y: room.h / 2 - (area.y + area.h / 2 - origin[1]!) * s }));
    box.current!.scrollIntoView({ block: "center" });
  }, [selection?.zoom]);

  const spot = (e: PointerEvent) => {
    const at = box.current!.getBoundingClientRect();
    return { x: e.clientX - at.left, y: e.clientY - at.top };
  };
  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, spot(e));
    tap.current = fingers.current.size === 1 ? spot(e) : null;
    const ref = tap.current && drag && !drag.busy && !drag.stuck.length ? partAt(parts, units(tap.current), 8 / shown.s) : null;
    held.current = ref ? { ref, ...spot(e) } : null; // a second finger lets go of the part
    if (!drag?.busy) setGhost(null);
  }
  function move(e: PointerEvent) {
    const was = fingers.current.get(e.pointerId);
    if (!was) return;
    const now = spot(e), other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    if (tap.current && Math.hypot(now.x - tap.current.x, now.y - tap.current.y) < 8) return; // a finger is never quite still
    tap.current = null;
    fingers.current.set(e.pointerId, now);
    const part = held.current;
    if (part) return setGhost({ ref: part.ref, dx: onStep((now.x - part.x) / shown.s), dy: onStep((now.y - part.y) / shown.s) });
    setView((v) => {
      const from = v ? keep(v) : shown;
      if (!other) return keep({ ...from, x: from.x + now.x - was.x, y: from.y + now.y - was.y });
      // Two fingers: the point between them follows them, and their distance sets the size.
      const moved = keep({ ...from, x: from.x + (now.x - was.x) / 2, y: from.y + (now.y - was.y) / 2 });
      return zoomed(moved, Math.hypot(now.x - other.x, now.y - other.y) / (Math.hypot(was.x - other.x, was.y - other.y) || 1), (now.x + other.x) / 2, (now.y + other.y) / 2);
    });
  }
  function up(e: PointerEvent) {
    fingers.current.delete(e.pointerId);
    // Where it was let go, not where the outline was last drawn: that can be a step behind.
    const part = held.current, dx = part ? onStep((spot(e).x - part.x) / shown.s) : 0, dy = part ? onStep((spot(e).y - part.y) / shown.s) : 0;
    if (tap.current && e.type === "pointerup") onSelect(hit(nets, parts, units(tap.current), shown.s));
    else if (part && e.type === "pointerup" && (dx || dy)) {
      setGhost({ ref: part.ref, dx, dy });
      setView(shown); // the new drawing must not move the view
      drag!.drop(part.ref, dx, dy);
    } else if (part) setGhost(null);
    tap.current = held.current = null;
  }

  const size = { width: width * shown.s, height: height * shown.s, transform: `translate(${shown.x}px, ${shown.y}px)` };
  const target = selection?.target;
  const net = target?.kind === "net" ? nets.get(target.key) : undefined;
  const area = target?.kind === "part" ? boundsOf(target, nets, parts) : null;

  const going = ghost && parts.find((b) => b.ref === ghost.ref);

  // The part that can be turned: the tapped one, if this drawing lets parts move.
  const turning = drag && built.drawing.auto && !drag.stuck.length && target?.kind === "part" &&
    turnable(built.circuit.parts.find((p) => p.ref === target.ref)?.type ?? "ic") && built.circuit.boards.length === 1 && built.circuit.boards[0]!.sheets.length === 1 ? target.ref : null;

  return (
    <div className={full ? "viewer full" : "viewer"}>
      <p>
        <button onClick={() => zoom(1.25)}>Zoom in</button>{" "}
        <button onClick={() => zoom(0.8)}>Zoom out</button>{" "}
        <button onClick={() => setView({ s: fit, x: 0, y: 0 })}>Fit</button>{" "}
        <button onClick={() => scaleTo(1)}>Full size</button>{" "}
        <button onClick={() => (setFull(!full), setView(null))}>{full ? "Close" : "Full screen"}</button>{" "}
        {drag && (
          <>
            <button onClick={drag.undo} disabled={!drag.canUndo || drag.busy}>Undo</button>{" "}
            <button onClick={drag.redo} disabled={!drag.canRedo || drag.busy}>Redo</button>{" "}
            <button onClick={drag.reset} disabled={!drag.moved || drag.busy}>Reset to automatic</button>
          </>
        )}
        {drag?.busy && <span role="status"> Updating…</span>}
      </p>
      <div className="stage">
      <div className="drawing" ref={box} style={{ height: tall }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <img src={url || undefined} alt="Schematic" draggable={false} style={size} />
        <svg className="marks" viewBox={`${origin[0]} ${origin[1]} ${width} ${height}`} style={size}>
          {net?.lines.map(([x1, y1, x2, y2], i) => <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />)}
          {net?.points.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={7} />)}
          {going && <rect className="ghost" x={going.x + ghost.dx} y={going.y + ghost.dy} width={going.w} height={going.h} rx={4} />}
          {area && <rect x={area.x - 6} y={area.y - 6} width={area.w + 12} height={area.h + 12} rx={6} />}
        </svg>
      </div>
      {/* On top of the drawing, so that it is seen where the finger is. */}
      {!!drag?.stuck.length && (
        <div id="stuck" className="notice error" role="alert">
          <strong>Your saved places cannot be used</strong>, so this is the automatic drawing:
          <ul>{drag.stuck.slice(0, 3).map((reason) => <li key={reason}>{reason}</li>)}</ul>
          <button onClick={drag.reset} disabled={drag.busy}>Reset saved places</button>
        </div>
      )}
      {drag?.refused && (
        <div id="refused" className="notice error" role="alert">
          <strong>{drag.refused.what}.</strong> The drawing is as it was, because:
          <ul>{drag.refused.reasons.slice(0, 3).map((reason) => <li key={reason}>{reason}</li>)}</ul>
        </div>
      )}
      {turning && <button className="rotate" onClick={() => drag!.rotate(turning)} disabled={drag!.busy}>Rotate {turning}</button>}
      </div>
      <Picked built={built} target={target} />
      <p>Tap a part or a wire. Drag a part to move it, or drag empty space to move around. Pinch, use the wheel or the buttons to zoom.</p>
    </div>
  );
}

// What the tapped thing is.
function Picked({ built, target }: { built: Built; target?: Target }) {
  const { parts, nets } = built.circuit;
  if (target?.kind === "net") {
    const net = nets.find((n) => `${n.board}/${n.name}` === target.key);
    if (net) return <div id="picked"><strong>Net {net.name}</strong> joins {net.pins.join(", ")}</div>;
  }
  const part = target?.kind === "part" ? parts.find((p) => p.ref === target.ref) : undefined;
  if (!part) return null;
  return (
    <div id="picked">
      <strong>{part.ref}</strong> · {part.type} · {valueText(part)}
      <ul>
        {pinsOf(part).map((pin) => (
          <li key={pin}>
            pin {pin}{part.pinTable?.[pin] ? ` (${part.pinTable[pin]})` : ""}: {nets.find((n) => n.pins.includes(`${part.ref}.${pin}`))?.name ?? "not connected"}
          </li>
        ))}
      </ul>
    </div>
  );
}
