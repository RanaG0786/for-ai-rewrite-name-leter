// Values: text like "4k7" or {n, unit} to a plain SI number, and back.
export type Base = "ohm" | "F" | "H" | "V" | "A";
export type Parsed = { ok: true; value: number } | { ok: false; why: string };

const SCALE: Record<string, number> = {
  "": 1, p: 1e-12, n: 1e-9, u: 1e-6, "µ": 1e-6, "μ": 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9,
};
const UNIT_WORD: Record<string, Base> = { ohm: "ohm", ohms: "ohm", "Ω": "ohm", F: "F", H: "H", V: "V", A: "A" };
const PATTERN = /^\s*([+-]?\d+(?:\.\d+)?)\s*([pnuµμmkKMGR]?)(\d*)\s*(ohms?|Ω|F|H|V|A)?\s*$/;

const bad = (why: string): Parsed => ({ ok: false, why });

export function parseValue(input: unknown, base: Base): Parsed {
  if (typeof input === "object" && input !== null && !Array.isArray(input)) {
    const { n, unit, ...rest } = input as Record<string, unknown>;
    if (Object.keys(rest).length) return bad(`unknown field "${Object.keys(rest)[0]}" in value`);
    if (typeof n !== "number" || !Number.isFinite(n)) return bad("value.n must be a number");
    const m = typeof unit === "string" ? /^([pnuµμmkKMG]?)(ohms?|Ω|F|H|V|A)$/.exec(unit.normalize("NFKC")) : null;
    if (!m) return bad(`value.unit "${String(unit)}" is not a unit`);
    if (UNIT_WORD[m[2]!] !== base) return bad(`unit "${String(unit)}" does not fit; expected ${base}`);
    return finish(n * SCALE[m[1]!]!, m[1]!, base);
  }
  if (typeof input !== "string") return bad('write the value in quotes, for example "1k", or as {n, unit}');
  const m = PATTERN.exec(input.normalize("NFKC")); // look-alike Ω and µ become the usual ones
  if (!m) return bad(`cannot read "${input}"`);
  const [, whole, prefix, decimals, word] = m as unknown as [string, string, string, string, string?];
  if (word && UNIT_WORD[word] !== base) return bad(`"${input}" has the wrong unit; expected ${base}`);
  if (decimals && (!prefix || whole.includes("."))) return bad(`cannot read "${input}"`);
  if (prefix === "R" && base !== "ohm") return bad(`"R" is only for resistance: "${input}"`);
  if (!prefix && !word && (base === "F" || base === "H"))
    return bad(`"${input}" has no unit; write for example 100n or 10u`);
  const digits = decimals ? `${whole}.${decimals}` : whole;
  const sign = whole.startsWith("-") ? -1 : 1;
  const magnitude = Math.abs(Number(digits));
  const p = prefix === "R" ? "" : prefix;
  return finish(sign * magnitude * SCALE[p]!, p, base);
}

function finish(value: number, prefix: string, base: Base): Parsed {
  if ((base === "F" || base === "H") && ["k", "K", "M", "G"].includes(prefix))
    return bad(`prefix "${prefix}" makes no sense for ${base === "F" ? "a capacitor" : "an inductor"}`);
  return Number.isFinite(value) ? { ok: true, value: Number(value.toPrecision(12)) } : bad("number too large");
}

const STEPS: [number, string, string][] = [
  [1e9, "G", "G"], [1e6, "M", "MEG"], [1e3, "k", "k"], [1, "", ""],
  [1e-3, "m", "m"], [1e-6, "µ", "u"], [1e-9, "n", "n"], [1e-12, "p", "p"],
];

function split(value: number, digits: number): [string, string, string] {
  if (value === 0) return ["0", "", ""];
  const rounded = Number(value.toPrecision(digits));
  const step = STEPS.find(([s]) => Math.abs(rounded) >= s) ?? STEPS[STEPS.length - 1]!;
  return [String(Number((rounded / step[0]).toPrecision(digits))), step[1], step[2]];
}

// SPICE reads "M" as milli, so mega is written MEG.
export function toSpice(value: number): string {
  const [n, , suffix] = split(value, 12);
  return n + suffix;
}

export function toText(value: number, base: Base, digits = 4): string {
  const [n, prefix] = split(value, digits);
  return `${n} ${prefix}${base === "ohm" ? "Ω" : base}`;
}
