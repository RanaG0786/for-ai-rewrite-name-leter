import test from 'node:test';
import assert from 'node:assert/strict';
import { getExample } from '../src/examples.js';
import { validateCircuit } from '../src/validate.js';
import { runSimulation } from '../src/simulation.js';

test('local engine returns actual OP, AC, and transient evidence', { timeout: 120000 }, async () => {
  const report = validateCircuit(getExample('rc').circuit);
  assert.equal(report.ok, true);
  const expectedPoints = { op: 1, ac: 401, tran: 226 };
  for (const analysis of ['op', 'ac', 'tran']) {
    const result = await runSimulation(report.circuit, analysis);
    assert.equal(result.ok, true, `${analysis}: ${JSON.stringify(result.errors)}`);
    assert.equal(result.status, 'SIMULATED');
    assert.equal(result.analysis, analysis);
    assert.equal(result.circuitHash, report.hash);
    assert.equal(result.traces[0].values.length, expectedPoints[analysis]);
    assert.ok(result.raw?.data?.length >= (analysis === 'op' ? 3 : 4));
    assert.ok(result.raw?.header.includes('ngspice'));
    if (analysis === 'ac') {
      const output = result.traces.find((trace) => trace.name === 'v(OUT)');
      assert.ok(output);
      assert.ok(output.values[0] > 0.99);
      assert.ok(output.values.at(-1) < 0.02);
    }
  }
});

test('unsupported analyses and missing source evidence return NOT RUN', async () => {
  const report = validateCircuit(getExample('divider').circuit);
  const missingWaveform = await runSimulation(report.circuit, 'tran');
  assert.equal(missingWaveform.ok, false);
  assert.equal(missingWaveform.status, 'NOT RUN');
  assert.match(missingWaveform.errors.join(' '), /waveform/i);
  const invalid = await runSimulation(report.circuit, 'not-an-analysis');
  assert.equal(invalid.ok, false);
  assert.match(invalid.errors.join(' '), /Unknown analysis/);
});
