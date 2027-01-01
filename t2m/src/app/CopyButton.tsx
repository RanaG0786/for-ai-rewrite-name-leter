import { useEffect, useState } from "react";

// Copies text. Where the browser forbids that (some embedded pages), shows it to copy by hand.
export function CopyButton({ label, text, disabled }: { label: string; text: string; disabled?: boolean }) {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  useEffect(() => setState("idle"), [text]);
  const copy = () =>
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(text))
      .then(() => setState("copied"), () => setState("manual"));
  return (
    <>
      <button onClick={copy} disabled={disabled}>{label}</button> {state === "copied" && <span role="status">Copied.</span>}
      {state === "manual" && (
        <textarea aria-label="Text to copy" readOnly value={text} rows={8} onFocus={(e) => e.currentTarget.select()} />
      )}
    </>
  );
}
