// The short M1 manual. The full service manual (SM1 to SM4) comes in M5.
import { PART_TYPES, pinsOf } from "./model.ts";
import type { Circuit, Finding } from "./model.ts";
import type { GoalResult, SimResult } from "./sim.ts";
import { netKey } from "./spice.ts";
import { toText } from "./units.ts";

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const table = (head: string[], rows: string[][]) =>
  `<table><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>` +
  rows.map((r) => `<tr>${r.map((cell) => `<td>${escape(cell)}</td>`).join("")}</tr>`).join("") + "</table>";

export function manual(c: Circuit, hash: string, drawing: string, sim: SimResult, goals: GoalResult[], findings: Finding[]): string {
  const parts = c.parts.map((p) => {
    const base = PART_TYPES[p.type].base;
    const value = p.device !== undefined ? `${p.device}${p.zenerV ? `, ${toText(p.zenerV, "V")}` : ""}` : base === null ? `${pinsOf(p).length} pins` : p.value === null ? "UNKNOWN" : toText(p.value, base);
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
  const open = [...findings.map((f) => `${f.where}: ${f.message}`), ...sim.why, ...c.questions];
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${escape(c.meta.title)} manual</title>
<style>body{font:14px/1.5 sans-serif;margin:24px;max-width:60rem}table{border-collapse:collapse;width:100%}
td,th{border:1px solid #888;padding:4px 8px;text-align:left}.d{overflow:auto}svg{max-width:100%;height:auto}</style>
<h1>${escape(c.meta.title)}</h1>
<p>Revision ${escape(c.meta.rev)}. Circuit ${hash}. <strong>NOT BENCH VERIFIED.</strong></p>
<p>Short manual: safety, fault finding and test procedures are not written yet.
Dangerous voltages have not been checked. Do not treat this circuit as safe.</p>
${sim.generic.length ? `<p><strong>Textbook (GENERIC) models were used for ${escape(sim.generic.join(", "))}.</strong> Real parts will give different numbers.</p>\n` : ""}<h2>Schematic</h2><div class="d">${drawing}</div>
<h2>Parts</h2>${table(["Part", "Type", "Value", "Job", "Evidence", "DC voltage and current"], parts)}
<h2>Nets</h2>${table(["Board", "Net", "Pins", "DC voltage"], nets)}
<h2>Targets</h2>${goalRows.length ? table(["Net", "Wanted", "Got", "Result"], goalRows) : "<p>No targets given.</p>"}
<h2>Open questions and warnings</h2>${open.length ? `<ul>${open.map((o) => `<li>${escape(o)}</li>`).join("")}</ul>` : "<p>None listed. Mistake checks are not built yet.</p>"}
</html>\n`;
}
