// The short M1 manual. The full service manual (SM1 to SM4) comes in M5.
import { checkRatings } from "./checks.ts";
import { FAULT_LIMIT, type Fault } from "./faults.ts";
import { PART_TYPES, pinsOf } from "./model.ts";
import type { Circuit, Finding } from "./model.ts";
import type { GoalResult, SimResult } from "./sim.ts";
import { netKey } from "./spice.ts";
import { toText } from "./units.ts";

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const table = (head: string[], rows: string[][]) =>
  `<table><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>` +
  rows.map((r) => `<tr>${r.map((cell) => `<td>${escape(cell)}</td>`).join("")}</tr>`).join("") + "</table>";

export function manual(c: Circuit, hash: string, drawing: string, sim: SimResult, goals: GoalResult[], findings: Finding[], broken: Fault[] = []): string {
  const parts = c.parts.map((p) => {
    const base = PART_TYPES[p.type].base;
    const value = p.state ?? (p.position !== undefined ? `${p.value === null ? "UNKNOWN" : toText(p.value, "ohm")}, wiper at ${p.position}` : p.device !== undefined ? `${p.device}${p.zenerV ? `, ${toText(p.zenerV, "V")}` : ""}` : base === null ? `${pinsOf(p).length} pins` : p.value === null ? "UNKNOWN" : toText(p.value, base));
    const r = sim.parts[p.ref];
    const now = r ? `${toText(r.volts, "V")}${r.amps === null ? "" : `, ${toText(r.amps, "A")}`} SIMULATED` : "-";
    return [p.ref, p.type, value, p.purpose ?? "-", p.evidence, now];
  });
  const nets = c.nets.map((n) => {
    const v = sim.netVolts[netKey(n.board, n.name)];
    return [n.board, n.name, n.pins.join(", "), v === undefined ? "UNKNOWN: not simulated" : `${toText(v, "V")} SIMULATED`];
  });
  const goalRows = goals.map((g) => {
    const unit = g.kind === "dc_V" ? "V" : "Hz";
    const what = { dc_V: g.net, f3db_Hz: `${g.net} corner`, f_low_Hz: `${g.net} lower edge`, f_high_Hz: `${g.net} upper edge` }[g.kind];
    const show = (n: number) => `${Number(n.toPrecision(5))} ${unit}`;
    return [what, `${show(g.target)} ±${g.tolPct} % TARGET`, g.found === null ? "-" : `${show(g.found)} SIMULATED`, g.status];
  });
  // Safety: only what can be read from the numbers. It is not a safety review.
  const volts = Object.values(sim.netVolts).map(Math.abs);
  const highest = volts.length ? Math.max(...volts) : null;
  const safety = [
    highest === null ? "UNKNOWN: the voltages were not simulated."
      : `Highest simulated DC voltage: ${toText(highest, "V")}.${highest > 50 ? " DANGER: this can give a serious or fatal shock." : ""}`,
    "Mains wiring, stored charge, heat and fire risks are NOT checked.",
  ];
  const ratings = checkRatings(c, sim);
  const ratingRows = ratings.findings.map((f) => [f.ref, f.status, f.problem, f.calculation, f.fix]);
  const ratingSection = `<p>Resistor power, capacitor voltage and LED current only, from ratings in the circuit file. Only steady DC is checked, not signals or switch-on surges.${ratings.passed.length ? ` Within limits: ${escape(ratings.passed.join(", "))}.` : ""}</p>` +
    (ratingRows.length ? table(["Part", "Result", "Problem", "Calculation", "Suggested fix"], ratingRows) : "<p>Nothing to report for these parts.</p>");
  const faultRows = broken.map((f) => [f.ref, f.fault,
    f.changes === null ? "could not be simulated" : f.changes.length === 0 ? "no DC voltage changes: test the part with a meter"
      : f.changes.map((x) => `${x.net}: ${toText(x.normal, "V")} → ${toText(x.faulty, "V")}`).join("; ")]);
  const faultSection = faultRows.length ? `<p>Measure the DC voltages and look for the row that matches. Simulated, one fault at a time. Transistor faults are not covered.</p>${table(["Part", "Fault", "DC voltages that change (normal → faulty)"], faultRows)}`
    : `<p>UNKNOWN: needs a working simulation and at most ${FAULT_LIMIT} testable parts.</p>`;
  const open = [...findings.map((f) => `${f.where}: ${f.message}`), ...sim.why, ...c.questions];
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${escape(c.meta.title)} manual</title>
<style>body{font:14px/1.5 sans-serif;margin:24px;max-width:60rem}table{border-collapse:collapse;width:100%}
td,th{border:1px solid #888;padding:4px 8px;text-align:left}.d{overflow:auto}svg{max-width:100%;height:auto}</style>
<h1>${escape(c.meta.title)}</h1>
<p>Revision ${escape(c.meta.rev)}. Circuit ${hash}. <strong>NOT BENCH VERIFIED.</strong></p>
<p>Short manual: it has no theory of operation, adjustments or test procedure yet.
Do not treat this circuit as safe.</p>
<h2>Rating checks</h2>${ratingSection}
<h2>Safety (basic)</h2><ul>${safety.map((s) => `<li>${escape(s)}</li>`).join("")}</ul>
<p>First power-up: use a current-limited supply, and switch off at once if anything gets hot or smells.</p>
${sim.generic.length ? `<p><strong>Textbook (GENERIC) models were used for ${escape(sim.generic.join(", "))}.</strong> Real parts will give different numbers.</p>\n` : ""}<h2>Schematic</h2><div class="d">${drawing}</div>
<h2>Parts</h2>${table(["Part", "Type", "Value", "Job", "Evidence", "DC voltage and current"], parts)}
<h2>Nets</h2>${table(["Board", "Net", "Pins", "DC voltage"], nets)}
<h2>Targets</h2>${goalRows.length ? table(["Net", "Wanted", "Got", "Result"], goalRows) : "<p>No targets given.</p>"}
<h2>Fault finding</h2>${faultSection}
<h2>Open questions and warnings</h2>${open.length ? `<ul>${open.map((o) => `<li>${escape(o)}</li>`).join("")}</ul>` : "<p>None listed. Only the rating checks above are built; other mistake checks are not.</p>"}
</html>\n`;
}
