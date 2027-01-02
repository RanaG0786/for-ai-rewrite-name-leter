import { useEffect, useState } from "react";
import skin from "netlistsvg/lib/analog.svg?raw";
import type { Circuit } from "../core/model.ts";
import { drawWith, ENGINES, type OtherEngine } from "./engines.ts";

type State = { url: string; missing: string[] } | { error: string } | null;

// The same circuit drawn by another project's engine, to look at and compare.
export function OtherDrawing({ engine, circuit }: { engine: OtherEngine; circuit: Circuit }) {
  const [state, setState] = useState<State>(null);
  const [full, setFull] = useState(false);

  useEffect(() => {
    let url = "", gone = false;
    setState(null);
    const started = performance.now();
    drawWith(engine, circuit, skin).then(({ svg, missing }) => {
      if (gone) return;
      url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      setState({ url, missing });
      console.debug(engine, Math.round(performance.now() - started), "ms");
    }, (error: unknown) => gone || setState({ error: error instanceof Error ? error.message : String(error) }));
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, [engine, circuit]);

  return (
    <div id="other">
      <p className="note">
        Experiment: drawn by {ENGINES[engine]}, another open-source project. The wiring in this picture is not checked by the app,
        and tapping and moving work only with Ours. Downloads and the manual always use Ours.
      </p>
      {!state && <p>Drawing…</p>}
      {state && "error" in state && <p className="error">{ENGINES[engine]} could not draw this circuit: {state.error}. Choose Ours.</p>}
      {state && "url" in state && (
        <>
          {state.missing.length > 0 && <p className="error">This picture may not show: {state.missing.join(", ")}.</p>}
          <p><button onClick={() => setFull(!full)}>{full ? "Fit to screen" : "Full size"}</button></p>
          <div style={{ overflow: "auto", maxHeight: "80vh", border: "1px solid #888", background: "#fff" }}>
            <img src={state.url} alt={`${ENGINES[engine]} drawing`} style={full ? { maxWidth: "none" } : { width: "100%" }} />
          </div>
        </>
      )}
    </div>
  );
}
