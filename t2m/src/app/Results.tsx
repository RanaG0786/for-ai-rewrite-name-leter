import { useEffect, useState } from "react";
import type { Finding } from "../core/model.ts";
import type { Built } from "../core/project.ts";
import { toText } from "../core/units.ts";

export interface Answer { findings: Finding[]; built: Built | null; crash?: string }

function useFile(content: string, type: string): string {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const next = URL.createObjectURL(new Blob([content], { type }));
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [content, type]);
  return url;
}

function Circuit({ built }: { built: Built }) {
  const [zoom, setZoom] = useState(1);
  const [room, setRoom] = useState(0);
  // "Fit" shrinks a wide drawing to the screen but never blows a small one up.
  const fit = room ? Math.min(1, room / built.screen.width) : 1;
  const shown = useFile(built.screen.svg, "image/svg+xml");
  const drawing = useFile(built.drawing.svg, "image/svg+xml");
  const manual = useFile(built.manual, "text/html");
  const spice = useFile(built.spice, "text/plain");
  return (
    <>
      <h2>Drawing</h2>
      <p>
        <button onClick={() => setZoom(zoom * 1.25)}>Zoom in</button>{" "}
        <button onClick={() => setZoom(zoom / 1.25)}>Zoom out</button>{" "}
        <button onClick={() => setZoom(1)}>Fit</button>{" "}
        <button onClick={() => setZoom(1 / fit)}>Full size</button>
      </p>
      <div className="drawing" ref={(box) => { if (box && box.clientWidth !== room) setRoom(box.clientWidth); }}>
        <img src={shown || undefined} alt="Schematic" style={{ width: built.screen.width * fit * zoom, maxWidth: "none" }} />
      </div>
      <h2>Simulation</h2>
      {built.sim.generic.length > 0 && (
        <p className="error">Textbook (generic) models were used for {built.sim.generic.join(", ")}. Real parts will give different numbers.</p>
      )}
      {built.sim.status === "NOT RUN" ? (
        <p className="error">NOT RUN: {built.sim.why.join("; ")}</p>
      ) : (
        <ul id="voltages">
          {Object.entries(built.sim.netVolts).map(([net, volts]) => (
            <li key={net}>{net}: {toText(volts, "V")} (DC, simulated)</li>
          ))}
        </ul>
      )}
      <ul id="goals">
        {built.goals.map((g) => (
          <li key={g.net + g.kind} className={g.status === "PASS" ? "ok" : "error"}>
            {g.status}: {g.net}{{ dc_V: "", f3db_Hz: " corner", f_low_Hz: " lower edge", f_high_Hz: " upper edge" }[g.kind]} wanted {Number(g.target.toPrecision(5))} {g.kind === "dc_V" ? "V" : "Hz"}, got{" "}
            {g.found === null ? "nothing" : Number(g.found.toPrecision(5))}
          </li>
        ))}
      </ul>
      <h2>Files</h2>
      <p>
        <a href={manual || undefined} download="manual.html">Download manual</a> ·{" "}
        <a href={drawing || undefined} download="drawing.svg">Download drawing</a> ·{" "}
        <a href={spice || undefined} download="circuit.cir">Download SPICE file</a>
      </p>
    </>
  );
}

export function Results({ answer }: { answer: Answer }) {
  return (
    <section id="results">
      {answer.crash && <p className="error">The app failed: {answer.crash}</p>}
      {answer.findings.length > 0 && (
        <>
          <h2>{answer.built ? "Warnings" : "Problems to fix"}</h2>
          <ul id="findings">
            {answer.findings.map((f, i) => (
              <li key={i} className={f.severity === "error" ? "error" : ""}>
                <strong>{f.where}</strong>: {f.message}. Fix: {f.fix}.
              </li>
            ))}
          </ul>
        </>
      )}
      {answer.built && <Circuit built={answer.built} />}
    </section>
  );
}
