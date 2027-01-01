#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { EXAMPLES, getExample } from './src/examples.js';
import { parseText } from './src/parser.js';
import { validateCircuit } from './src/validate.js';
import { makeLayout, validateLayout } from './src/layout.js';
import { renderSchematic } from './src/render.js';
import { calculateCircuit } from './src/calculations.js';
import { bomCsv, circuitJson, exportReport, exportSpice, netlistJson } from './src/export.js';
import { manualHtml, manualMarkdown } from './src/manual.js';
import { runSimulation } from './src/simulation.js';

function inputFrom(argument) {
  if (!argument || getExample(argument)) return getExample(argument || 'led').circuit;
  if (argument.trim().startsWith('{')) return JSON.parse(argument);
  return JSON.parse(fs.readFileSync(argument, 'utf8'));
}
function print(value) { console.log(JSON.stringify(value, null, 2)); }
function option(name, fallback = null) { const index = process.argv.indexOf(name); return index >= 0 ? process.argv[index + 1] : fallback; }

async function main() {
  const [command = 'help', argument] = process.argv.slice(2);
  if (command === 'examples') { print(EXAMPLES.map(({ id, label, text }) => ({ id, label, text }))); return; }
  if (command === 'parse') { print(parseText(argument || '')); return; }
  if (command === 'help' || command === '--help') {
    console.log('CircuitLens CLI\n\n  node cli.js examples\n  node cli.js parse "A 9V battery ..."\n  node cli.js check led|file.json\n  node cli.js build led --out /tmp/circuitlens-build [--simulate op|ac|tran]\n  node cli.js simulate led --analysis op\n');
    return;
  }
  const input = inputFrom(argument);
  if (command === 'check') {
    const report = validateCircuit(input);
    const layout = report.ok ? makeLayout(report.circuit) : null;
    const layoutErrors = layout ? validateLayout(report.circuit, layout) : [];
    const calculations = report.ok ? calculateCircuit(report.circuit) : [];
    const calculationWarnings = calculations.filter((item) => item.warning || item.status === 'WARNING');
    const ok = report.ok && layoutErrors.length === 0;
    print({ ...report, ok, status: !ok ? 'BLOCKED' : calculationWarnings.length ? 'REVIEW' : 'READY', reviewRequired: calculationWarnings.length > 0, layout: layout?.mode, layoutErrors, calculations, calculationWarnings });
    if (!ok) process.exitCode = 1;
    return;
  }
  if (command === 'simulate') {
    const analysis = option('--analysis', 'op');
    const result = await runSimulation(input, analysis);
    print(result);
    if (!result.ok) process.exitCode = 1;
    return;
  }
  if (command === 'build') {
    const report = validateCircuit(input);
    if (!report.ok) { print(report); process.exitCode = 1; return; }
    const circuit = report.circuit, layout = makeLayout(circuit), layoutErrors = validateLayout(circuit, layout);
    if (layoutErrors.length) { print({ report, layoutErrors }); process.exitCode = 1; return; }
    const calculations = calculateCircuit(circuit), svg = renderSchematic(circuit, layout, { hash: report.hash });
    let simulation = null;
    const analysis = option('--simulate');
    if (analysis) {
      simulation = await runSimulation(circuit, analysis);
      if (!simulation.ok) { print({ report, simulation }); process.exitCode = 1; return; }
    }
    const out = path.resolve(option('--out', 'build/circuit'));
    fs.mkdirSync(out, { recursive: true });
    const files = {
      'circuit.json': circuitJson(circuit), 'sheet.svg': svg, 'bom.csv': bomCsv(circuit), 'netlist.json': netlistJson(circuit),
      'manual.md': manualMarkdown(circuit, report, { ...layout, errors: layoutErrors }, calculations, simulation),
      'manual.html': manualHtml(circuit, report, { ...layout, errors: layoutErrors }, calculations, simulation, svg, { full: true }),
      'report.json': JSON.stringify(exportReport(report, layout, layoutErrors, calculations), null, 2),
    };
    if (simulation) files['results.json'] = JSON.stringify(simulation, null, 2);
    for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(out, name), content);
    print({ ok: true, out, files: Object.keys(files), circuitHash: report.hash, simulation: simulation?.status || 'NOT RUN', reviewRequired: calculations.some((item) => item.warning || item.status === 'WARNING') });
    return;
  }
  print({ error: `Unknown command “${command}”.` }); process.exitCode = 2;
}

main().catch((error) => { console.error(error.stack || error); process.exitCode = 1; });
