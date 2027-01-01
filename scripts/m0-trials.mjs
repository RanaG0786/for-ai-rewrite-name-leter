import assert from 'node:assert/strict';
import ELK from 'elkjs/lib/elk.bundled.js';
import { getExample } from '../src/examples.js';
import { validateCircuit } from '../src/validate.js';
import { runSimulation } from '../src/simulation.js';

const elk = new ELK();
const layout = await elk.layout({
  id: 'root',
  layoutOptions: { 'elk.algorithm': 'layered' },
  children: [
    { id: 'source', width: 80, height: 40 },
    { id: 'load', width: 80, height: 40 },
  ],
  edges: [{ id: 'source-load', sources: ['source'], targets: ['load'] }],
});
assert.equal(layout.children.length, 2);
assert.ok(layout.children.every((item) => Number.isFinite(item.x) && Number.isFinite(item.y)));

const report = validateCircuit(getExample('rc').circuit);
assert.equal(report.ok, true, JSON.stringify(report.errors));
const simulations = {};
for (const [analysis, points] of [['op', 1], ['ac', 401]]) {
  const result = await runSimulation(report.circuit, analysis);
  assert.equal(result.ok, true, `${analysis}: ${JSON.stringify(result.errors)}`);
  assert.equal(result.status, 'SIMULATED');
  assert.equal(result.circuitHash, report.hash);
  assert.equal(result.traces[0].values.length, points);
  simulations[analysis] = { engine: result.engine, points };
}

console.log(JSON.stringify({
  elkjs: { version: '0.12.2', layout: 'ok', nodes: layout.children.map((item) => item.id) },
  ngspice: simulations,
}, null, 2));
