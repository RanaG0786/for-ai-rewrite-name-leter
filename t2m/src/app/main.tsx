import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Results, type Answer } from "./Results.tsx";

const files = import.meta.glob<string>("../../examples/*.json", { query: "?raw", import: "default", eager: true });
const examples = Object.entries(files).map(([path, text]) => ({ name: path.split("/").pop()!.replace(".json", ""), text }));

function App() {
  const [text, setText] = useState(examples[0]?.text ?? "");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const worker = useRef<Worker | null>(null);

  useEffect(() => () => worker.current?.terminate(), []);

  function run() {
    worker.current ??= new Worker(new URL("./build.worker.ts", import.meta.url), { type: "module" });
    worker.current.onmessage = (event: MessageEvent<Answer>) => { setAnswer(event.data); setBusy(false); };
    worker.current.onerror = (event) => {
      setAnswer({ findings: [], built: null, crash: event.message || "could not load the simulator" });
      setBusy(false);
      worker.current = null;
    };
    setBusy(true);
    setAnswer(null);
    // Rows about 1.4 times the screen keep the text readable and the drawing not too tall.
    const room = document.querySelector("main")!.clientWidth;
    worker.current.postMessage({ text, width: Math.round(Math.min(1100, Math.max(500, room * 1.4))) });
  }

  const edit = (next: string) => { setText(next); setAnswer(null); }; // old results never stay next to new text

  return (
    <main>
      <h1>Text → Circuit → Service Manual</h1>
      <p>
        Early version (step M1). It handles resistors, capacitors, coils, sources and connectors, given as a circuit
        file. Typing in plain words comes later (step M6). Nothing here is bench tested.
      </p>
      <p>
        1. Pick an example:{" "}
        {examples.map((e) => (
          <button key={e.name} onClick={() => edit(e.text)} disabled={busy}>{e.name}</button>
        ))}{" "}
        or paste a circuit file below.
      </p>
      <textarea aria-label="Circuit file" value={text} onChange={(e) => edit(e.target.value)} disabled={busy} rows={12} spellCheck={false} />
      <p>
        2. <button id="run" onClick={run} disabled={busy}>{busy ? "Working…" : "Check and draw"}</button>
      </p>
      {answer && <Results answer={answer} />}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
