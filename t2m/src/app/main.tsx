// M0 trial page only: no circuit features yet.
import ELK from "elkjs/lib/elk.bundled.js";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

const netlist = `divider trial
V1 in 0 9
R1 in out 1k
R2 out 0 2k
.op
.end`;

function App() {
  const [spice, setSpice] = useState("running…");
  const [layout, setLayout] = useState("running…");

  useEffect(() => {
    const worker = new Worker(new URL("./trial.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<{ ok: boolean; text: string }>) =>
      setSpice((event.data.ok ? "OK: " : "FAILED: ") + event.data.text);
    worker.onerror = (event) => setSpice("FAILED: " + event.message);
    worker.postMessage(netlist);
    const node = (id: string) => ({ id, width: 60, height: 20 });
    new ELK()
      .layout({
        id: "root",
        layoutOptions: { "elk.algorithm": "layered", "elk.direction": "RIGHT" },
        children: [node("a"), node("b")],
        edges: [{ id: "e", sources: ["a"], targets: ["b"] }],
      })
      .then((g) => setLayout("OK: " + g.children?.map((c) => `${c.id} at x=${c.x}`).join(", ")))
      .catch((error: unknown) => setLayout("FAILED: " + String(error)));
    return () => worker.terminate();
  }, []);

  return (
    <main>
      <h1>Text → Circuit → Service Manual</h1>
      <p>Setup trial (M0). The app is not built yet.</p>
      <ul>
        <li id="spice">ngspice, 9 V over 1 kΩ and 2 kΩ: {spice}</li>
        <li id="elk">elkjs layout: {layout}</li>
      </ul>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
