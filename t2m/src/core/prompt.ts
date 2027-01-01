// The free path (T1): the user's words go into a prompt for any chatbot; the answer is pasted back and checked.
import { GOAL_KINDS, PART_TYPES } from "./model.ts";
import type { Finding } from "./model.ts";

export const EXAMPLE = `{"meta": {"title": "LED on 5 V", "rev": "A"},
 "boards": [{"id": "main", "sheets": ["1"]}],
 "parts": [
  {"ref": "V1", "board": "main", "sheet": "1", "type": "vsource", "value": "5 V", "evidence": "USER"},
  {"ref": "R1", "board": "main", "sheet": "1", "type": "resistor", "value": "330", "rating": {"power_W": 0.25}, "evidence": "UNCONFIRMED"},
  {"ref": "D1", "board": "main", "sheet": "1", "type": "led", "value": "red 5 mm", "model": "generic", "evidence": "UNCONFIRMED"}],
 "nets": [
  {"name": "+5V", "board": "main", "pins": ["V1.p", "R1.1"], "evidence": "UNCONFIRMED"},
  {"name": "A", "board": "main", "pins": ["R1.2", "D1.A"], "evidence": "UNCONFIRMED"},
  {"name": "GND", "board": "main", "pins": ["V1.n", "D1.K"], "evidence": "UNCONFIRMED"}],
 "goals": [{"net": "A", "dc_V": 1.9, "tol_pct": 10}],
 "questions": []}`;

export function chatbotPrompt(words: string): string {
  const pins = Object.entries(PART_TYPES).map(([type, t]) => `${type}: ${t.pins.join(" ") || (type === "ic" ? "the numbers in its pin_table" : "1 2 3 ... (give pin_count)")}`).join("; ");
  return `Turn my description into a circuit file. Reply with ONLY the JSON, nothing else.

Rules:
- Use only these part types and pin names: ${pins}. No other types.
- A chip is type "ic": "value" is the part number and "pin_table" is {"1": "GND", "2": "TRIG", ...} with every pin, copied from its datasheet. If you are not sure of the pinout, ask me.
- Every pin is in exactly one net, or in "no_connect": ["R1.2"]. Name the ground net GND.
- Name supply nets like +5V or +12V. Every circuit needs its sources (vsource). A signal input is a vsource with "ac_V": 1.
- Values: "4k7", "100n", "10u", "9 V", "2 mA". Write "UNKNOWN" if you cannot tell. Never invent part numbers.
- diode, zener, led, npn, pnp, nmos, pmos: "value" is the part name, and "model": "generic". A zener also needs "zener_V": "5.1 V".
- opamp: "value" is the part name, "model": "generic", and its supply pins v+ and v- must be in nets. potentiometer: "value" in ohms and "position" 0 to 1. switch: "state" is "open" or "closed" and no "value". fuse: "value" is its current rating, like "2 A".
- Connectors have "pin_count" and no "value". "mate" is optional: it is only the ref of another connector that plugs into this one, such as "J2". Leave it out if nothing plugs in. Put descriptions in "purpose".
- "evidence" is "USER" for what I said, "UNCONFIRMED" for what you chose yourself.
- "goals": what the circuit should do, with "tol_pct"; each goal has one of ${GOAL_KINDS.join(", ")}.
- If something important is missing (supply voltage, load, signal level), ask me first instead of guessing.

Example:
${EXAMPLE}

My description:
${words.trim()}
`;
}

export const fixPrompt = (findings: Finding[]): string =>
  `Your circuit file has these mistakes. Send the whole corrected JSON and nothing else.\n${findings.map((f) => `- ${f.where}: ${f.message}. Fix: ${f.fix}.`).join("\n")}\n`;
