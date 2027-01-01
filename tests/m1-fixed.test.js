import test from 'node:test';
import assert from 'node:assert/strict';
import { getExample } from '../src/examples.js';
import { validateCircuit } from '../src/validate.js';
import { calculateCircuit } from '../src/calculations.js';
import { runSimulation } from '../src/simulation.js';
import { exportSpice } from '../src/export.js';
import { parseQuantity } from '../src/units.js';

const copy = (value) => structuredClone(value);
const close = (actual, expected, tolerance, label) => {
  assert.ok(Math.abs(actual - expected) <= Math.abs(expected) * tolerance, `${label}: ${actual} vs ${expected}`);
};

test('[G1] 9 V across 1 kΩ over 2 kΩ gives 6.000 V and 3.00 mA', async () => {
  const input = copy(getExample('divider').circuit);
  input.parts[0].value = { number: 9, unit: 'V' };
  input.parts[1].value = '1k';
  input.parts[2].value = '2k';
  const report = validateCircuit(input);
  assert.equal(report.ok, true, JSON.stringify(report.errors));
  const calculations = calculateCircuit(report.circuit);
  close(calculations.find((item) => item.id === 'calc-divider-output').value, 6, 0.005, 'formula voltage');
  close(calculations.find((item) => item.id === 'calc-divider-current').value, 0.003, 0.005, 'formula current');
  const result = await runSimulation(report.circuit, 'op');
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  const output = result.traces.find((trace) => trace.name === 'v(OUT)');
  const current = result.traces.find((trace) => trace.name === 'i(v1)');
  close(output.values[0], 6, 0.005, 'simulated voltage');
  close(Math.abs(current.values[0]), 0.003, 0.005, 'simulated current');
});

test('[G2] 1 kΩ and 100 nF RC has its simulated −3 dB point at 1591.5 Hz', async () => {
  const input = copy(getExample('rc').circuit);
  input.simulation.ac = { start_Hz: 1000, stop_Hz: 10000, points_per_decade: 1000 };
  const report = validateCircuit(input);
  assert.equal(report.ok, true, JSON.stringify(report.errors));
  const cutoff = calculateCircuit(report.circuit).find((item) => item.id === 'calc-rc-cutoff');
  close(cutoff.value, 1591.5, 0.01, 'formula cutoff');
  const result = await runSimulation(report.circuit, 'ac');
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  const trace = result.traces.find((item) => item.name === 'v(OUT)');
  const target = 1 / Math.sqrt(2);
  let index = result.x.findIndex((_, i) => trace.values[i] >= target && trace.values[i + 1] <= target);
  assert.ok(index >= 0, 'AC sweep did not cross −3 dB');
  const fraction = (target - trace.values[index]) / (trace.values[index + 1] - trace.values[index]);
  const frequency = result.x[index] + fraction * (result.x[index + 1] - result.x[index]);
  close(frequency, 1591.5, 0.01, 'simulated cutoff');
});

test('[G5] 4M7 is 4,700,000 ohms and SPICE uses 4.7MEG; 4m7 is milli', () => {
  const mega = parseQuantity('4M7', 'resistance');
  const milli = parseQuantity('4m7', 'resistance');
  assert.equal(mega.si, 4700000);
  assert.equal(milli.si, 0.0047);
  const input = copy(getExample('divider').circuit);
  input.parts[1].value = '4M7';
  const report = validateCircuit(input);
  assert.equal(report.ok, true, JSON.stringify(report.errors));
  const spice = exportSpice(report.circuit, 'op');
  assert.equal(spice.ok, true, JSON.stringify(spice.errors));
  assert.match(spice.deck, /R1\s+\S+\s+\S+\s+4\.7MEG(?:\s|$)/);
  assert.doesNotMatch(spice.deck, /R1\s+\S+\s+\S+\s+4\.7M(?:\s|$)/);
});
