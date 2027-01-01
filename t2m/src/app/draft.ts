// What the user typed, kept through reloads. This tab's own copy wins; the shared one survives closing the tab.
const key = "t2m-draft";
export interface Draft { text: string; words: string }

export function loadDraft(): Draft | null {
  for (const store of [() => sessionStorage, () => localStorage]) {
    try {
      const draft = JSON.parse(store().getItem(key) ?? "null");
      if (typeof draft?.text === "string" && typeof draft?.words === "string") return draft;
    } catch { /* storage is blocked or the entry is damaged */ }
  }
  return null;
}

export function saveDraft(draft: Draft): boolean {
  let saved = false;
  for (const store of [() => sessionStorage, () => localStorage]) {
    try { store().setItem(key, JSON.stringify(draft)); saved = true; } catch { /* blocked or full */ }
  }
  return saved;
}
