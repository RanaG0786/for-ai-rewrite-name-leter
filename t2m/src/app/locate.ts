// Where in the circuit text a problem sits, so that tapping it can select that place.
type Range = [number, number];

// The span of the JSON value at a path such as parts[1].value. Missing steps give the nearest thing above.
function atPath(text: string, start: number, path: (string | number)[]): Range | null {
  let i = start;
  const space = () => { while (/\s/.test(text[i] ?? "")) i++; };
  const string = () => { for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === "\\") i++; i++; };
  const value = () => {
    space();
    if (text[i] === '"') return string();
    if (text[i] !== "{" && text[i] !== "[") { while (i < text.length && !/[,}\]\s]/.test(text[i]!)) i++; return; }
    for (let depth = 0; i < text.length;) {
      if (text[i] === '"') { string(); continue; }
      if (text[i] === "{" || text[i] === "[") depth++;
      if (text[i] === "}" || text[i] === "]") depth--;
      i++;
      if (!depth) return;
    }
  };
  space();
  const from = i;
  const [step, ...rest] = path;
  if (step !== undefined && (text[i] === "{" || text[i] === "[")) {
    const list = text[i] === "[";
    i++;
    for (let n = 0; i < text.length; n++) {
      space();
      if (text[i] === "}" || text[i] === "]") break;
      let key: string | number = n;
      if (!list) {
        const at = i;
        string();
        key = text.slice(at + 1, i - 1);
        space();
        i++; // the colon
      }
      space();
      if (key === step) return atPath(text, i, rest);
      value();
      space();
      if (text[i] === ",") i++;
    }
    i = from;
  }
  value();
  return [from, i];
}

export function locate(text: string, where: string, message = ""): Range | null {
  if (where === "file") {
    const at = /position (\d+)/.exec(message);
    const fence = /^\s*```[a-z]*\s*\n/i.exec(text)?.[0].length ?? 0;
    return at ? [fence + Number(at[1]), fence + Number(at[1]) + 1] : null;
  }
  const path = [...where.matchAll(/([A-Za-z_]+)|\[(\d+)\]/g)].map((m) => (m[2] === undefined ? m[1]! : Number(m[2])));
  const start = text.indexOf("{");
  if (/^(meta|boards|parts|nets|goals|no_connect|questions)\b/.test(where) && start >= 0) return atPath(text, start, path);
  const name = where.split("/").pop()!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // A pin as written in a net, then the part or net with that name, then the name anywhere.
  const ref = name.split("\\.")[0];
  // A part or net asked for by name gives its whole entry.
  const entry = name.includes(".") ? null : new RegExp(`\\{[^{}]*"(?:ref|name)"\\s*:\\s*"${name}"`).exec(text);
  if (entry) return atPath(text, entry.index, []);
  for (const pattern of [`"${name}"(?=\\s*[,\\]])`, `"(?:ref|name)"\\s*:\\s*"${name}"`, `"ref"\\s*:\\s*"${ref}"`, `"${name}"`]) {
    const found = new RegExp(pattern).exec(text);
    if (found) return [found.index, found.index + found[0].length];
  }
  return null;
}
