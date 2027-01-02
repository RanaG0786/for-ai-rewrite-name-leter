import { useEffect, useRef, useState } from "react";
import type { Finding } from "../core/model.ts";
import type { Move } from "../core/layout.ts";
import { checkRatings } from "../core/checks.ts";
import type { Built } from "../core/project.ts";
import { toText } from "../core/units.ts";
import { Viewer, type Drag, type Selection } from "./Viewer.tsx";
import { targetOf, type Target } from "./pick.ts";
import { ENGINES, type Engine } from "./engines.ts";
import { OtherDrawing } from "./OtherDrawing.tsx";

let chosen: Engine = "ours"; // kept while the page is open, so redrawing does not switch back

export interface Answer {
  findings: Finding[]; built: Built | null; crash?: string; blocked?: string[];
  moves?: Move[]; stuck?: string[]; // saved places that were applied, or why they could not be
}

function useFile(content: string, type: string): string {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const next = URL.createObjectURL(new Blob([content], { type }));
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [content, type]);
  return url;
}

function Ratings({ built, show }: { built: Built; show: (where: string) => void }) {
  const { findings, passed } = checkRatings(built.circuit, built.sim);
  const count = (status: string) => findings.filter((f) => f.status === status).length;
  const many = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  return (
    <section id="checks">
      <h2>Rating checks</h2>
      <p><strong>{many(count("ERROR"), "error")}, {many(count("WARNING"), "warning")}, {count("CANNOT CHECK")} cannot be checked.</strong> {passed.length > 0 && `Within limits: ${passed.join(", ")}.`}</p>
      <ul>
        {findings.map((f) => (
          <li key={f.ref} className={f.status === "ERROR" ? "error" : f.status === "WARNING" ? "warning" : ""}>
            <Line onClick={() => show(f.ref)}>
              <strong>{f.status} · {f.ref}</strong>: {f.problem}.<br />{f.calculation}<br />Fix: {f.fix}.
            </Line>
          </li>
        ))}
      </ul>
      <p className="note">Checks resistor power, capacitor voltage and LED current. Only steady DC is checked, not signals or switch-on surges. An LED is checked with every potentiometer at either end of its travel. Transistors, diodes, coils, fuses, sources and the potentiometers' own power are not checked yet.</p>
    </section>
  );
}

// A line of a list that can be tapped to show what it is about.
const Line = ({ onClick, children }: { onClick: () => void; children: React.ReactNode }) => <button className="line" onClick={onClick}>{children}</button>;

function Circuit({ built, selection, onSelect, show, drag }: {
  drag?: Drag; built: Built; selection: Selection | null; onSelect: (target: Target | null) => void; show: (where: string) => void;
}) {
  const drawing = useFile(built.drawing.svg, "image/svg+xml");
  const manual = useFile(built.manual, "text/html");
  const spice = useFile(built.spice, "text/plain");
  const [engine, setEngine] = useState(chosen);
  return (
    <>
      <h2>Drawing</h2>
      <p>
        <label>Drawing engine:{" "}
          <select id="engine" value={engine} onChange={(e) => setEngine((chosen = e.target.value as Engine))}>
            {Object.entries(ENGINES).map(([id, name]) => <option key={id} value={id}>{id === "ours" ? `${name} (checked)` : `${name} (experiment)`}</option>)}
          </select>
        </label>
      </p>
      {engine === "ours"
        ? <Viewer url={drawing} built={built} selection={selection} onSelect={onSelect} drag={drag} />
        : <OtherDrawing engine={engine} circuit={built.circuit} />}
      <h2>Simulation</h2>
      {built.sim.generic.length > 0 && (
        <p className="error">Textbook (generic) models were used for {built.sim.generic.join(", ")}. Real parts will give different numbers.</p>
      )}
      {built.sim.status === "NOT RUN" ? (
        <p className="error">NOT RUN: {built.sim.why.join("; ")}</p>
      ) : (
        <ul id="voltages">
          {Object.entries(built.sim.netVolts).map(([net, volts]) => (
            <li key={net}><Line onClick={() => show(net)}>{net}: {toText(volts, "V")} (DC, simulated)</Line></li>
          ))}
        </ul>
      )}
      <ul id="goals">
        {built.goals.map((g) => (
          <li key={g.net + g.kind} className={g.status === "PASS" ? "ok" : "error"}><Line onClick={() => show(g.net)}>
            {g.status}: {g.net}{{ dc_V: "", f3db_Hz: " corner", f_low_Hz: " lower edge", f_high_Hz: " upper edge" }[g.kind]} wanted {Number(g.target.toPrecision(5))} {g.kind === "dc_V" ? "V" : "Hz"}, got{" "}
            {g.found === null ? "nothing" : Number(g.found.toPrecision(5))}</Line>
          </li>
        ))}
      </ul>
      <Ratings built={built} show={show} />
      <h2>Files</h2>
      <p>
        <a href={manual || undefined} download="manual.html">Download manual</a> ·{" "}
        <a href={drawing || undefined} download="drawing.svg">Download drawing</a> ·{" "}
        <a href={spice || undefined} download="circuit.cir">Download SPICE file</a>
      </p>
    </>
  );
}

// "locate" selects the place of a problem in the circuit text.
export function Results({ answer, locate, drag }: { drag?: Drag; answer: Answer; locate?: (where: string, message: string) => void }) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const times = useRef(0);
  const onSelect = (target: Target | null) => setSelection(target && { target, zoom: 0 });
  // On the drawing if there is one and it shows the thing; otherwise in the text.
  function show(where: string, message = "") {
    const target = answer.built && targetOf(answer.built.circuit, where);
    if (target) setSelection({ target, zoom: ++times.current });
    else locate?.(where, message);
  }
  return (
    <section id="results">
      {answer.blocked && (
        <div id="blocked" className="error">
          <h2>Drawing blocked</h2>
          <p>
            The app drew your circuit, read the drawing back, and found that it does not connect the parts the way your file says.
            Nothing was exported: no drawing, manual or SPICE file. Your circuit file was not changed. This is a fault in the app's drawing.
          </p>
          <ul>
            {answer.blocked.map((reason) => (
              <li key={reason}><Line onClick={() => locate?.(/[\w+-]+\.[\w+-]+/.exec(reason)?.[0] ?? /net (\S+?)(:|$)/.exec(reason)?.[1] ?? "", "")}>{reason}</Line></li>
            ))}
          </ul>
        </div>
      )}
      {answer.crash && <p className="error">The app failed: {answer.crash}</p>}
      {answer.findings.length > 0 && (
        <>
          <h2>{answer.built || answer.blocked ? "Warnings" : "Problems to fix"}</h2>
          <ul id="findings">
            {answer.findings.map((f, i) => (
              <li key={i} className={f.severity === "error" ? "error" : ""}>
                <Line onClick={() => show(f.where, f.message)}><strong>{f.where}</strong>: {f.message}. Fix: {f.fix}.</Line>
              </li>
            ))}
          </ul>
        </>
      )}
      {answer.built && <Circuit built={answer.built} selection={selection} onSelect={onSelect} show={show} drag={drag} />}
    </section>
  );
}
