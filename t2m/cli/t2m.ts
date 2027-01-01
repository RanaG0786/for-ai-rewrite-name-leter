// Command line: node cli/t2m.ts <command> <circuit.json> [--json]
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { drawAny } from "../src/core/flow.ts";
import { onStep, parseLayout } from "../src/core/layout.ts";
import { build, load } from "../src/core/project.ts";
import { checkDrawing, DrawingError } from "../src/core/roundtrip.ts";
import { netKey } from "../src/core/spice.ts";
import { ngspice } from "../src/engine.ts";

const USAGE = `usage: node cli/t2m.ts <command> <circuit.json> [--json]
  validate FILE            is the file complete and correct?
  check FILE               validate, simulate and compare with the goals
  draw FILE [-o x.svg]     drawing
  positions FILE           where each part is, in the layout file's format
                           draw and positions take --layout layout.json to move parts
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
const l = args.indexOf("--layout");
const layout = l >= 0 ? args[l + 1] : undefined;
const taken = [o, l].flatMap((i) => (i < 0 ? [] : [i, i + 1]));
const [command, file, target] = args.filter((a, i) => a !== "--json" && !taken.includes(i));

async function main(): Promise<void> {
  const known = ["validate", "check", "draw", "positions", "sim", "manual", "inspect"];
  if (!command || !known.includes(command) || !file || (command === "inspect" && !target) || (o >= 0 && !output) || (l >= 0 && (!layout || !["draw", "positions"].includes(command))))
    return finish(2, { error: "usage", usage: USAGE }, USAGE);
  // The circuit and layout files are only read. Never write over them.
  if (output && [file, layout].some((input) => input && resolve(input) === resolve(output)))
    return finish(2, { error: "-o must not be an input file" }, "-o must not be an input file");
  let moves: ReturnType<typeof parseLayout> = [];
  if (layout) {
    let placing: string;
    try {
      placing = readFileSync(layout, "utf8");
    } catch {
      return finish(2, { error: `cannot read ${layout}` }, `cannot read ${layout}`);
    }
    moves = parseLayout(placing);
  }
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
    const svg = (await drawAny(circuit, undefined, moves)).svg;
    const wrong = checkDrawing(circuit, svg);
    return wrong.length ? finish(1, { ok: false, wrong }, wrong.join("\n")) : save(svg);
  }
  if (command === "positions") {
    const { spots } = await drawAny(circuit, undefined, moves);
    if (!spots) return finish(1, { ok: false }, "parts cannot be moved in this kind of drawing yet");
    const positions = [...spots].map(([ref, s]) => ({ ref, x: onStep(s.x), y: onStep(s.y) }));
    return save(JSON.stringify({ positions }, null, 1));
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
  finish(1, { ok: false, wrong: error.reasons }, ["Drawing blocked. Nothing was written.", ...error.reasons.map((r) => `- ${r}`)].join("\n"));
});
