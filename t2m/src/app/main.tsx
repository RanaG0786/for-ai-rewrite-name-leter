import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { chatbotPrompt, fixPrompt } from "../core/prompt.ts";
import { CopyButton } from "./CopyButton.tsx";
import { loadDraft, saveDraft } from "./draft.ts";
import { locate } from "./locate.ts";
import { Results, type Answer } from "./Results.tsx";
import { UpdateNotice, Version } from "./update.tsx";

const files = import.meta.glob<string>("../../examples/*.json", { query: "?raw", import: "default", eager: true });
const examples = Object.entries(files).map(([path, text]) => ({ name: path.split("/").pop()!.replace(".json", ""), text }));

function App() {
  const [draft] = useState(loadDraft);
  const [text, setText] = useState(draft?.text ?? examples[0]?.text ?? "");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const worker = useRef<Worker | null>(null);
  const file = useRef<HTMLTextAreaElement>(null);
  const [runs, setRuns] = useState(0);
  const [words, setWords] = useState(draft?.words ?? "");

  useEffect(() => { saveDraft({ text, words }); }, [text, words]);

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
    setRuns(runs + 1); // new results start with nothing selected
    setAnswer(null);
    worker.current.postMessage({ text });
  }

  // Selects the place of a problem in the circuit text and brings it into view.
  function show(where: string, message: string) {
    const box = file.current, at = locate(text, where, message);
    if (!box || !at) return;
    box.value = text.slice(0, at[0]); // measures how far down the place is, wrapped lines included
    box.style.height = "0";
    const down = box.scrollHeight;
    box.style.height = "";
    box.value = text;
    box.focus({ preventScroll: true });
    box.setSelectionRange(...at);
    box.scrollTop = down - box.clientHeight / 2;
    box.scrollIntoView({ block: "center" });
  }

  const edit = (next: string) => { setText(next); setAnswer(null); }; // old results never stay next to new text

  return (
    <main>
      <h1>Text → Circuit → Service Manual</h1>
      <p>
        Early version. It handles resistors, capacitors, coils, diodes, LEDs, zeners, transistors, op-amps,
        potentiometers, switches, fuses, sources and connectors. Chips are drawn from a pin table but not simulated. Nothing here is bench tested.
      </p>
      <details>
        <summary>Describe a circuit in your own words</summary>
        <textarea aria-label="Your description" value={words} onChange={(e) => setWords(e.target.value)} rows={3}
          placeholder="Example: an LED lamp that runs from a 9 V battery" />
        <p>
          <CopyButton label="Copy prompt for a chatbot" text={chatbotPrompt(words)} disabled={!words.trim()} />
        </p>
        <p>Paste it into any AI chatbot, then paste its answer into the circuit file box below. The app checks the answer.</p>
      </details>
      <p>
        1. Pick an example:{" "}
        {examples.map((e) => (
          <button key={e.name} onClick={() => edit(e.text)} disabled={busy}>{e.name}</button>
        ))}{" "}
        or paste a circuit file below.
      </p>
      <textarea ref={file} aria-label="Circuit file" value={text} onChange={(e) => edit(e.target.value)} disabled={busy} rows={12} spellCheck={false} />
      <p>
        2. <button id="run" onClick={run} disabled={busy}>{busy ? "Working…" : "Check and draw"}</button>
      </p>
      {answer && answer.findings.length > 0 && (
        <p><CopyButton label="Copy these problems for the chatbot" text={fixPrompt(answer.findings)} /></p>
      )}
      {answer && <Results key={runs} answer={answer} locate={show} />}
      <Version />
      {/* A failed load can mean the old files are gone, so a crash asks again. */}
      <UpdateNotice save={() => saveDraft({ text, words })} check={answer?.crash} />
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
