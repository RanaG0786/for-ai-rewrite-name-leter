// Command line: node cli/t2m.ts <command> <circuit.json> [--json]
import { readFileSync, writeFileSync } from "node:fs";
import { drawAny } from "../src/core/flow.ts";
import { build, load } from "../src/core/project.ts";
import { checkDrawing, DrawingError } from "../src/core/roundtrip.ts";
import { netKey } from "../src/core/spice.ts";
import { ngspice } from "../src/engine.ts";

const USAGE = `usage: node cli/t2m.ts <command> <circuit.json> [--json]
  validate FILE            is the file complete and correct?
  check FILE               validate, simulate and compare with the goals
  draw FILE [-o x.svg]     drawing
  sim FILE                 simulation results
  manual FILE [-o x.html]  short manual
  inspect FILE NAME        where a part or net is in the drawing
exit code: 0 ok, 1 errors or a failed goal, 2 wrong usage`;

// Write everything, then exit (the simulator keeps Node alive).
function finish(code: number, data: unknown, text: string): void {
  process.stdout.write((json ? JSON.stringify(data, null, 2) : text) + "\n", () => process.exit(code));
}

const args = process.argv.slice(2);
const json = args.includes("--json");
const o = args.indexOf("-o");
const output = o >= 0 ? args[o + 1] : undefined;
const [command, file, target] = args.filter((a, i) => a !== "--json" && (o < 0 || (i !== o && i !== o + 1)));

async function main(): Promise<void> {
  const known = ["validate", "check", "draw", "sim", "manual", "inspect"];
  if (!command || !known.includes(command) || !file || (command === "inspect" && !target) || (o >= 0 && !output))
    return finish(2, { error: "usage", usage: USAGE }, USAGE);
  let source: string;
  try {
    source = readFileSync(file, "utf8");
  } catch {
    return finish(2, { error: `cannot read ${file}` }, `cannot read ${file}`);
  }
  const { circuit, findings } = load(source);
  const lines = findings.map((f) => `${f.severity.toUpperCase()} ${f.code} at ${f.where}: ${f.message}. Fix: ${f.fix}.`);
  if (!circuit) return finish(1, { ok: false, findings }, lines.join("\n"));
  if (command === "validate") return finish(0, { ok: true, findings }, [...lines, "OK"].join("\n"));

  const save = (content: string) => {
    if (output) writeFileSync(output, content);
    return finish(0, { ok: true, findings, ...(output ? { file: output } : { content }) }, output ? `written ${output}` : content);
  };
  if (command === "draw") {
    const svg = (await drawAny(circuit)).svg;
    const wrong = checkDrawing(circuit, svg);
    return wrong.length ? finish(1, { ok: false, wrong }, wrong.join("\n")) : save(svg);
  }
  if (command === "inspect") {
    const d = await drawAny(circuit);
    const parts = d.parts.filter((p) => p.ref === target);
    const nets = d.nets.filter((n) => n.net === target || netKey(n.board, n.net) === target);
    const found = parts.length + nets.length > 0;
    const data = { ok: found, parts, nets, findings: findings.filter((f) => f.where.startsWith(target!)) };
    return finish(found ? 0 : 1, data, found ? JSON.stringify(data, null, 2) : `no part or net named ${target}`);
  }

  const built = await build(circuit, findings, ngspice());
  if (command === "manual") return save(built.manual);
  const ok = built.sim.status === "SIMULATED" && built.goals.every((g) => g.status === "PASS");
  const report = [
    ...lines, `simulation: ${built.sim.status}`, ...built.sim.why,
    ...Object.entries(built.sim.netVolts).map(([k, v]) => `${k}: ${Number(v.toPrecision(5))} V`),
    ...built.goals.map((g) => `${g.status}: ${g.net} ${g.kind} wanted ${Number(g.target.toPrecision(5))}, got ${g.found === null ? "-" : Number(g.found.toPrecision(5))}`),
  ].join("\n");
  const { ac, ...sim } = built.sim;
  return finish(ok ? 0 : 1, { ok, hash: built.hash, findings, sim: command === "sim" ? { ...sim, ac } : sim, goals: built.goals }, report);
}

await main().catch((error) => {
  if (!(error instanceof DrawingError)) throw error;
  finish(1, { ok: false, wrong: error.reasons }, ["BLOCKED: the drawing does not match the circuit, so nothing is exported.", ...error.reasons].join("\n"));
});
