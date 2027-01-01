#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { ALL_EXAMPLES, getExample } from './src/examples.js';
import { parseText } from './src/parser.js';
import { validateCircuit } from './src/validate.js';
import { makeLayout, validateLayout } from './src/layout.js';
import { renderSchematic } from './src/render.js';
import { calculateCircuit } from './src/calculations.js';
import { bomCsv, circuitJson, exportReport, netlistJson, roundTripMatchesCircuit } from './src/export.js';
import { manualHtml, manualMarkdown } from './src/manual.js';
import { runSimulation } from './src/simulation.js';
import { roundTripSchematic } from './src/roundtrip.js';

function usage() {
  console.log(`CircuitLens CLI / t2m

  t2m validate <example|file.json> [--json]
  t2m check <example|file.json> [--json]
  t2m draw <example|file.json> [--out sheet.svg] [--json]
  t2m sim <example|file.json> [--analysis op|ac|tran] [--json]
  t2m manual <example|file.json> [--out manual.md] [--simulate op] [--json]
  t2m inspect <example|file.json> [--json]
  t2m build <example|file.json> --out <directory> [--simulate op]

Examples: led, rc, divider, complex-rc. Use - to read JSON from stdin.`);
}

function parseArgs(argv) {
  const [command = 'help', ...rest] = argv;
  const options = { json: false, out: null, analysis: 'op', simulate: null };
  const positional = [];
  for (let index = 0; index < rest.length; index++) {
    const arg = rest[index];
    if (arg === '--json') options.json = true;
    else if (arg === '--out') {
      if (!rest[index + 1] || rest[index + 1].startsWith('--')) throw new Error('--out needs a path.');
      options.out = rest[++index];
    } else if (arg === '--analysis') {
      if (!rest[index + 1] || rest[index + 1].startsWith('--')) throw new Error('--analysis needs op, ac, or tran.');
      options.analysis = rest[++index];
    } else if (arg === '--simulate') {
      const next = rest[index + 1];
      if (next && !next.startsWith('--')) options.simulate = rest[++index];
      else options.simulate = 'op';
    } else if (arg === '--help') options.help = true;
    else if (arg.startsWith('--')) throw new Error(`Unknown option “${arg}”.`);
    else positional.push(arg);
  }
  if (positional.length > 1) throw new Error('Only one circuit input is allowed.');
  return { command, input: positional[0], options };
}

function inputFrom(argument) {
  // Keep the original CLI's led default for existing invocations.
  if (!argument) return getExample('led').circuit;
  if (getExample(argument)) return getExample(argument).circuit;
  const text = argument === '-' ? fs.readFileSync(0, 'utf8') : argument.trim().startsWith('{') ? argument : fs.readFileSync(argument, 'utf8');
  return JSON.parse(text);
}

function print(value) { console.log(JSON.stringify(value, null, 2)); }
function fail(value, code = 1) { print(value); process.exitCode = code; }

function evaluate(input) {
  const report = validateCircuit(input);
  const layout = report.ok ? makeLayout(report.circuit) : null;
  const layoutErrors = layout ? validateLayout(report.circuit, layout) : [];
  const calculations = report.ok ? calculateCircuit(report.circuit) : [];
  const calculationWarnings = calculations.filter((item) => item.warning || item.status === 'WARNING');
  let ok = report.ok && layoutErrors.length === 0, svg = '', roundTrip = null;
  if (ok) {
    try {
      svg = renderSchematic(report.circuit, layout, { hash: report.hash });
      roundTrip = roundTripSchematic(svg, report.circuit);
      ok = roundTripMatchesCircuit(roundTrip, report.circuit);
    } catch (error) {
      roundTrip = { ok: false, circuit: null, errors: [{ rule: 'W4-001', severity: 'error', message: `Could not render or read the schematic: ${error.message}`, where: 'svg', fix: 'Regenerate the drawing; do not export it.' }] };
      ok = false;
    }
  }
  const roundTripErrors = roundTrip?.errors || [];
  return {
    report, circuit: report.circuit, layout, layoutErrors, calculations, calculationWarnings, svg, roundTrip, roundTripErrors, ok,
    status: !ok ? 'BLOCKED' : calculationWarnings.length ? 'REVIEW' : 'READY',
    reviewRequired: calculationWarnings.length > 0,
  };
}

function checkResult(e) {
  return {
    ...e.report, ok: e.ok, status: e.status, reviewRequired: e.reviewRequired,
    layout: e.layout?.mode, layoutErrors: e.layoutErrors, calculations: e.calculations,
    calculationWarnings: e.calculationWarnings,
    roundTrip: e.roundTrip ? { ok: e.roundTrip.ok, mode: e.roundTrip.mode, errors: e.roundTrip.errors } : null,
    roundTripErrors: e.roundTripErrors,
  };
}

function evaluationFailure(e) {
  return { ok: false, errors: e.report.errors, layoutErrors: e.layoutErrors, roundTripErrors: e.roundTripErrors };
}

async function simulationFor(e, analysis) {
  if (!analysis) return null;
  const result = await runSimulation(e.circuit, analysis);
  if (!result.ok) {
    fail({ report: e.report, simulation: result });
    return null;
  }
  return result;
}

function writeFile(filename, content) {
  const out = path.resolve(filename);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, content);
  return out;
}

async function main() {
  const { command, input: argument, options } = parseArgs(process.argv.slice(2));
  if (command === 'help' || command === '--help' || options.help) { usage(); return; }
  if (command === 'examples') { print(ALL_EXAMPLES.map(({ id, label, text }) => ({ id, label, text }))); return; }
  if (command === 'parse') { print(parseText(argument || '')); return; }

  const input = inputFrom(argument);
  if (command === 'validate') {
    const report = validateCircuit(input);
    print(report);
    if (!report.ok) process.exitCode = 1;
    return;
  }
  if (command === 'check') {
    const e = evaluate(input);
    print(checkResult(e));
    if (!e.ok) process.exitCode = 1;
    return;
  }
  if (command === 'inspect') {
    const e = evaluate(input);
    print({ ok: e.ok, circuit: e.circuit, report: e.report, layout: e.layout, layoutErrors: e.layoutErrors, calculations: e.calculations, roundTrip: e.roundTrip });
    if (!e.ok) process.exitCode = 1;
    return;
  }
  if (command === 'draw') {
    const e = evaluate(input);
    if (!e.ok) { fail(evaluationFailure(e)); return; }
    const result = { ok: true, circuitHash: e.report.hash, layout: e.layout.mode, layoutRecord: e.layout, svg: e.svg, roundTrip: { ok: e.roundTrip.ok, mode: e.roundTrip.mode } };
    if (options.out) {
      result.out = writeFile(options.out, e.svg);
      if (options.json) print(result); else console.log(`Wrote ${result.out}`);
    } else if (options.json) print(result);
    else process.stdout.write(e.svg);
    return;
  }
  if (command === 'sim' || command === 'simulate') {
    const result = await runSimulation(input, options.analysis);
    print(result);
    if (!result.ok) process.exitCode = 1;
    return;
  }
  if (command === 'manual') {
    const e = evaluate(input);
    if (!e.ok) { fail(evaluationFailure(e)); return; }
    const simulation = await simulationFor(e, options.simulate);
    if (options.simulate && !simulation) return;
    const layout = { ...e.layout, errors: e.layoutErrors };
    const markdown = manualMarkdown(e.circuit, e.report, layout, e.calculations, simulation);
    const html = manualHtml(e.circuit, e.report, layout, e.calculations, simulation, e.svg, { full: true });
    const result = { ok: true, circuitHash: e.report.hash, markdown, html, simulation: simulation?.status || 'NOT RUN' };
    if (options.out) {
      const isHtml = options.out.toLowerCase().endsWith('.html');
      result.out = writeFile(options.out, isHtml ? html : markdown);
      result.format = isHtml ? 'html' : 'markdown';
      if (options.json) print(result); else console.log(`Wrote ${result.out}`);
    } else if (options.json) print(result);
    else process.stdout.write(markdown);
    return;
  }
  if (command === 'build') {
    const e = evaluate(input);
    if (!e.ok) { fail({ ...evaluationFailure(e), report: e.report }); return; }
    const simulation = await simulationFor(e, options.simulate);
    if (options.simulate && !simulation) return;
    const out = path.resolve(options.out || 'build/circuit');
    fs.mkdirSync(out, { recursive: true });
    const layout = { ...e.layout, errors: e.layoutErrors };
    const files = {
      'circuit.json': circuitJson(e.circuit), 'sheet.svg': e.svg, 'bom.csv': bomCsv(e.circuit), 'netlist.json': netlistJson(e.circuit),
      'manual.md': manualMarkdown(e.circuit, e.report, layout, e.calculations, simulation),
      'manual.html': manualHtml(e.circuit, e.report, layout, e.calculations, simulation, e.svg, { full: true }),
      'report.json': JSON.stringify(exportReport(e.report, e.layout, e.layoutErrors, e.calculations, e.roundTrip), null, 2),
    };
    if (simulation) files['results.json'] = JSON.stringify(simulation, null, 2);
    for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(out, name), content);
    print({ ok: true, out, files: Object.keys(files), circuitHash: e.report.hash, simulation: simulation?.status || 'NOT RUN', reviewRequired: e.reviewRequired });
    return;
  }
  fail({ ok: false, error: `Unknown command “${command}”.` }, 2);
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: error.message }, null, 2));
  process.exitCode = 1;
});
