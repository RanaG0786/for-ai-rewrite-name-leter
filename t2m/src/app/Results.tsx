import { useEffect, useState } from "react";
import type { Finding } from "../core/model.ts";
import type { Built } from "../core/project.ts";
import { toText } from "../core/units.ts";
import { Viewer } from "./Viewer.tsx";

export interface Answer { findings: Finding[]; built: Built | null; crash?: string; blocked?: string[] }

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
  const drawing = useFile(built.drawing.svg, "image/svg+xml");
  const manual = useFile(built.manual, "text/html");
  const spice = useFile(built.spice, "text/plain");
  return (
    <>
      <h2>Drawing</h2>
      <Viewer url={drawing} width={built.drawing.width} height={built.drawing.height} />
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
      {answer.blocked && (
        <div id="blocked" className="error">
          <h2>Drawing blocked</h2>
          <p>
            The app drew your circuit, read the drawing back, and found that it does not connect the parts the way your file says.
            Nothing was exported: no drawing, manual or SPICE file. Your circuit file was not changed. This is a fault in the app's drawing.
          </p>
          <ul>{answer.blocked.map((reason) => <li key={reason}>{reason}</li>)}</ul>
        </div>
      )}
      {answer.crash && <p className="error">The app failed: {answer.crash}</p>}
      {answer.findings.length > 0 && (
        <>
          <h2>{answer.built || answer.blocked ? "Warnings" : "Problems to fix"}</h2>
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
