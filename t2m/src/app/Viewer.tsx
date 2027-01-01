// The drawing is never cut up to suit the screen. It is shown whole, at a size that can be read, and the
// reader moves around it: drag, pinch, zoom buttons and full screen.
import { useEffect, useLayoutEffect, useRef, useState, type TouchEvent } from "react";

const READABLE = 0.8; // 13 px lettering is still about 10 px

export function Viewer({ url, width, height }: { url: string; width: number; height: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  const [scale, setScale] = useState<number | null>(null); // null: the starting size
  const [full, setFull] = useState(false);
  const pinch = useRef<{ apart: number; scale: number } | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const before = useRef(0);

  const fit = room ? Math.min(1, room / width) : 1;
  const shown = scale ?? Math.max(fit, READABLE);
  const zoom = (next: number) => setScale(Math.min(4, Math.max(fit, next)));

  useEffect(() => {
    const measure = () => box.current && setRoom(box.current.clientWidth);
    measure();
    addEventListener("resize", measure);
    return () => removeEventListener("resize", measure);
  }, [full]);
  useEffect(() => {
    const leave = (e: KeyboardEvent) => e.key === "Escape" && setFull(false);
    addEventListener("keydown", leave);
    return () => removeEventListener("keydown", leave);
  }, []);
  // Zooming keeps the middle of the view where it was.
  useLayoutEffect(() => {
    const b = box.current;
    if (b && before.current && before.current !== shown) {
      const ratio = shown / before.current;
      b.scrollLeft = (b.scrollLeft + b.clientWidth / 2) * ratio - b.clientWidth / 2;
      b.scrollTop = (b.scrollTop + b.clientHeight / 2) * ratio - b.clientHeight / 2;
    }
    before.current = shown;
  }, [shown]);

  const apart = (e: TouchEvent) => Math.hypot(e.touches[0]!.clientX - e.touches[1]!.clientX, e.touches[0]!.clientY - e.touches[1]!.clientY);

  return (
    <div className={full ? "viewer full" : "viewer"}>
      <p>
        <button onClick={() => zoom(shown * 1.25)}>Zoom in</button>{" "}
        <button onClick={() => zoom(shown / 1.25)}>Zoom out</button>{" "}
        <button onClick={() => setScale(fit)}>Whole circuit</button>{" "}
        <button onClick={() => setScale(1)}>Full size</button>{" "}
        <button onClick={() => (setFull(!full), setScale(null))}>{full ? "Close" : "Full screen"}</button>
      </p>
      <div
        className="drawing" ref={box}
        onTouchStart={(e) => { if (e.touches.length === 2) pinch.current = { apart: apart(e), scale: shown }; }}
        onTouchMove={(e) => { if (e.touches.length === 2 && pinch.current) zoom((pinch.current.scale * apart(e)) / pinch.current.apart); }}
        onTouchEnd={() => (pinch.current = null)}
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse") return; // fingers already scroll
          drag.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          e.currentTarget.scrollBy(drag.current.x - e.clientX, drag.current.y - e.clientY);
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={() => (drag.current = null)}
      >
        <img src={url || undefined} alt="Schematic" draggable={false} style={{ width: width * shown, height: height * shown, maxWidth: "none" }} />
      </div>
      <p>Drag to move around. Pinch or use the buttons to zoom. On a phone, turning it sideways shows more.</p>
    </div>
  );
}
