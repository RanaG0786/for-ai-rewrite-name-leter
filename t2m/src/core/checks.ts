// Rating checks, the first part of the mistake finder: resistor power, capacitor voltage, LED current.
// A rating is only ever read from the circuit file. Without it, or without a simulation, the answer is CANNOT CHECK.
import type { Circuit, Part } from "./model.ts";
import type { SimResult } from "./sim.ts";
import { toText } from "./units.ts";

export interface Check { ref: string; status: "ERROR" | "WARNING" | "CANNOT CHECK"; problem: string; calculation: string; fix: string }
export interface Checks { findings: Check[]; passed: string[] } // passed: parts checked and within the limits

// Resistors are sold as 0.25 W, not 250 mW.
const watts = (v: number) => v >= 0.1 && v < 1000 ? `${Number(v.toPrecision(3))} W` : toText(v, "V").replace(/V$/, "W");
const volts = (v: number) => toText(v, "V");
const percent = (v: number, of: number) => Math.round((100 * v) / of);
const above = (v: number, limit: number) => v > limit * (1 + 1e-9);

// Can current run from a supply through the LED with nothing in the way that limits it?
// Only the wiring is looked at: a resistor or current source limits; a switch, fuse, coil, diode or
// transistor does not. Diodes, transistors and the LED itself are followed in the forward direction.
function unlimited(c: Circuit, led: Part): { supply: string } | { driver: string } | null {
  const net = new Map(c.nets.flatMap((n) => n.pins.map((pin) => [pin, `${n.board}/${n.name}`])));
  const at = (p: Part | string, pin: string) => net.get(`${typeof p === "string" ? p : p.ref}.${pin}`);
  const next = new Map<string, string[]>();
  const edge = (a: string | undefined, b: string | undefined, both = false) => {
    if (a === undefined || b === undefined) return;
    next.set(a, [...(next.get(a) ?? []), b]);
    if (both) next.set(b, [...(next.get(b) ?? []), a]);
  };
  for (const p of c.parts) {
    if (p === led) continue;
    if (p.type === "switch" || p.type === "fuse" || p.type === "inductor") edge(at(p, "1"), at(p, "2"), true); // a switch will be closed some time
    else if (p.type === "diode" || p.type === "led" || p.type === "zener") edge(at(p, "A"), at(p, "K"));
    else if (p.type === "npn") edge(at(p, "C"), at(p, "E"));
    else if (p.type === "pnp") edge(at(p, "E"), at(p, "C"));
    else if (p.type === "nmos") edge(at(p, "D"), at(p, "S"));
    else if (p.type === "pmos") edge(at(p, "S"), at(p, "D"));
    else if (p.type === "connector" && p.mate) for (let i = 1; i <= (p.pinCount ?? 0); i++) edge(at(p, String(i)), at(p.mate, String(i)), true);
  }
  const reaches = (from: string, to: string) => {
    const seen = new Set([from]);
    for (const here of seen) for (const n of next.get(here) ?? []) seen.add(n);
    return seen.has(to);
  };
  const anode = at(led, "A"), cathode = at(led, "K");
  if (anode === undefined || cathode === undefined) return null;
  // [name, positive net, negative net] of everything that holds a voltage.
  const supplies = c.parts.filter((p) => p.type === "vsource" && (p.value || p.acV))
    .map((p) => ({ name: p.ref, ends: [at(p, "p"), at(p, "n")], turned: (p.value ?? 0) < 0, ac: !!p.acV }));
  for (const s of supplies) {
    const [plus, minus] = s.turned ? [s.ends[1], s.ends[0]] : s.ends;
    for (const [a, b] of s.ac ? [[plus, minus], [minus, plus]] : [[plus, minus]])
      if (a !== undefined && b !== undefined && reaches(a, anode) && reaches(cathode, b)) return { supply: s.name };
  }
  // A chip's or op-amp's output drives a voltage too, but whether the chip limits the current is not known.
  const rails = supplies.flatMap((s) => s.ends.filter((n): n is string => n !== undefined));
  for (const p of c.parts) {
    const outputs = p.type === "opamp" ? ["out"] : p.type === "ic" ? Object.entries(p.pinTable!).filter(([, name]) => /^(OUT(PUT)?|Q|Y)\d*$/i.test(name)).map(([pin]) => pin) : [];
    for (const pin of outputs) {
      const out = at(p, pin);
      if (out !== undefined && rails.some((r) => (reaches(out, anode) && reaches(cathode, r)) || (reaches(r, anode) && reaches(cathode, out)))) return { driver: p.ref };
    }
  }
  return null;
}

export function checkRatings(c: Circuit, sim: SimResult): Checks {
  const findings: Check[] = [], passed: string[] = [];
  const noSim = (ref: string) => sim.status === "NOT RUN" ? `the circuit was not simulated: ${sim.why[0]}` : `${ref} was not simulated (a pin is not connected)`;
  const model = sim.generic.length ? " (textbook models)" : "";
  for (const part of c.parts) {
    const { ref, type, rating } = part, result = sim.parts[ref];
    const add = (status: Check["status"], problem: string, calculation: string, fix: string) => findings.push({ ref, status, problem, calculation, fix });

    if (type === "resistor") {
      const rated = rating.power_W, p = result?.watts;
      const sum = p == null ? "Power not known." : `P = V × V / R = ${volts(Math.abs(result!.volts))} × ${volts(Math.abs(result!.volts))} / ${toText(part.value!, "ohm")} = ${watts(p)}${model}`;
      if (p == null) add("CANNOT CHECK", noSim(ref), rated === undefined ? sum : `${sum} Rating: ${watts(rated)}.`, "make the circuit simulate, or work out the power by hand");
      else if (rated === undefined) add("CANNOT CHECK", `${ref} has no power rating in the circuit file`, sum, `read the part's rating and add "rating": {"power_W": …}; ${p > 0 ? `it has to be at least ${watts(p / 0.6)}` : "no steady DC power was found, so check the signal power too"}`);
      else if (above(p, rated * 0.6)) {
        const over = above(p, rated);
        add(over ? "ERROR" : "WARNING", over ? `${ref} gets more power than it is rated for` : `${ref} runs hot: above 60 % of its rating`,
          `${sum}, ${percent(p, rated)} % of its ${watts(rated)} rating`, `use a resistor rated at least ${watts(p / 0.6)}, or change the circuit so it takes less power`);
      } else passed.push(ref);
    }

    if (type === "capacitor") {
      const rated = rating.voltage_V, v = result === undefined ? undefined : Math.abs(result.volts);
      const sum = v === undefined ? "Voltage not known." : `V = ${volts(v)} DC across it${model}`;
      if (v === undefined) add("CANNOT CHECK", noSim(ref), rated === undefined ? sum : `${sum} Rating: ${volts(rated)}.`, "make the circuit simulate, or work out the voltage by hand");
      else if (rated === undefined) add("CANNOT CHECK", `${ref} has no voltage rating in the circuit file`, sum, `read the part's rating and add "rating": {"voltage_V": …}; ${v > 0 ? `it has to be at least ${volts(v / 0.7)}` : "no steady DC voltage was found, so check the signal voltage too"}`);
      else if (above(v, rated * 0.7)) {
        const over = above(v, rated);
        add(over ? "ERROR" : "WARNING", over ? `${ref} gets more voltage than it is rated for` : `${ref} is close to its limit: above 70 % of its rating`,
          `${sum}, ${percent(v, rated)} % of its ${volts(rated)} rating`, `use a capacitor rated at least ${volts(v / 0.7)}`);
      } else passed.push(ref);
    }

    if (type === "led") {
      const path = unlimited(c, part), rated = rating.current_A;
      // The LED's current is what flows in the resistors on it; the simulator does not report it directly.
      const amps = ledAmps(c, sim, part);
      if (path && "supply" in path)
        add("ERROR", `${ref} has no current limit`, `From ${path.supply}, current can run through ${ref} without passing a resistor.`, `put a resistor in series with ${ref}`);
      else if (path && "driver" in path)
        add("CANNOT CHECK", `${ref} has no resistor; only ${path.driver}'s output could limit its current, and that is not known`, `No resistor between ${path.driver} and ${ref}.`, `put a resistor in series with ${ref}`);
      else if (amps === undefined) add("CANNOT CHECK", sim.status === "NOT RUN" ? noSim(ref) : `the current of ${ref} could not be worked out`, "Current not known.", "work out the current by hand");
      else if (rated === undefined) add("CANNOT CHECK", `${ref} has no current rating in the circuit file`, `I = ${toText(amps, "A")}${model}`, `read the LED's rating and add "rating": {"current_A": …}`);
      else if (above(amps, rated)) add("ERROR", `${ref} gets more current than it is rated for`, `I = ${toText(amps, "A")}${model}, ${percent(amps, rated)} % of its ${toText(rated, "A")} rating`, "use a larger series resistor");
      else passed.push(ref);
    }
  }
  const order = { ERROR: 0, WARNING: 1, "CANNOT CHECK": 2 };
  return { findings: findings.sort((a, b) => order[a.status] - order[b.status]), passed };
}

// The current through an LED, read from a resistor in series with it: one of the LED's nets holds just the LED and that resistor.
function ledAmps(c: Circuit, sim: SimResult, led: Part): number | undefined {
  for (const pin of ["A", "K"]) {
    const net = c.nets.find((n) => n.pins.includes(`${led.ref}.${pin}`));
    if (net?.pins.length !== 2) continue;
    const other = net.pins.find((p) => p !== `${led.ref}.${pin}`)!.split(".")[0]!;
    const amps = sim.parts[other]?.amps;
    if (amps != null && c.parts.find((p) => p.ref === other)!.type === "resistor") return Math.abs(amps);
  }
  return undefined;
}
