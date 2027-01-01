import type { Circuit } from "./model.ts";

// Same circuit, same bytes: object keys are written in sorted order.
export const canonical = (value: unknown): string =>
  JSON.stringify(value, (_, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v);

// FNV-1a, 64 bit: a fingerprint to tell circuits apart, not a security feature.
export function hashOf(circuit: Circuit): string {
  let h = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(canonical(circuit)))
    h = BigInt.asUintN(64, (h ^ BigInt(byte)) * 0x100000001b3n);
  return h.toString(16).padStart(16, "0");
}
