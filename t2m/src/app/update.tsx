// Which build this is, and a notice when a newer one has been published. Nothing ever reloads by itself.
import { useEffect, useState } from "react";

declare const __COMMIT__: string;
declare const __BUILT__: string;

const built = new Date(__BUILT__).toLocaleString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export const Version = () => <footer id="version">Version {__COMMIT__.slice(0, 7)} · built {built} UTC</footer>;

// "save" stores what the user typed and says whether that worked.
export function UpdateNotice({ save, check }: { save: () => boolean; check: unknown }) {
  const [newer, setNewer] = useState(false);
  const [unsaved, setUnsaved] = useState(false);

  useEffect(() => {
    const look = () => {
      if (document.visibilityState !== "visible") return;
      fetch(`version.json?t=${Date.now()}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((v) => v?.commit && setNewer(v.commit !== __COMMIT__))
        .catch(() => {}); // offline: ask again later
    };
    look();
    const timer = setInterval(look, 5 * 60 * 1000);
    document.addEventListener("visibilitychange", look);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", look); };
  }, [check]);

  async function reload() {
    if (!save() && !unsaved) return setUnsaved(true); // warn once, reload on the second tap
    await fetch(location.href, { cache: "reload" }).catch(() => {}); // replaces the browser's old copy of the page
    location.reload();
  }

  if (!newer) return null;
  return (
    <div className="update" role="alert">
      {unsaved && <p>This browser could not save your text. Copy it first, then tap again.</p>}
      <button onClick={reload}>New version: tap to reload</button>
    </div>
  );
}
