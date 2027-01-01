import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { getExample } from '../src/examples.js';

const cli = fileURLToPath(new URL('../cli.js', import.meta.url));
const t2m = fileURLToPath(new URL('../t2m', import.meta.url));
const input = JSON.stringify(getExample('divider').circuit);
function run(args, stdin) {
  return spawnSync(process.execPath, [cli, ...args], { input: stdin, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
}
function json(result) {
  assert.equal(result.stderr, '', result.stderr);
  assert.ok(result.stdout.trim(), 'CLI did not write JSON');
  return JSON.parse(result.stdout);
}

test('[A1] t2m validate, check, draw, sim, manual, and inspect provide JSON', () => {
  for (const command of ['validate', 'check', 'draw', 'manual', 'inspect']) {
    const result = run([command, 'divider', '--json']);
    assert.equal(result.status, 0, `${command}: ${result.stderr || result.stdout}`);
    const output = json(result);
    assert.equal(output.ok, true, command);
  }
  const simulation = run(['sim', 'divider', '--analysis', 'op', '--json']);
  assert.equal(simulation.status, 0, simulation.stderr || simulation.stdout);
  assert.equal(json(simulation).status, 'SIMULATED');
  const withSimulation = run(['manual', 'divider', '--simulate', 'op', '--json']);
  assert.equal(withSimulation.status, 0, withSimulation.stderr || withSimulation.stdout);
  assert.equal(json(withSimulation).simulation, 'SIMULATED');
  const direct = spawnSync(t2m, ['check', 'divider', '--json'], { encoding: 'utf8' });
  assert.equal(direct.status, 0, direct.stderr || direct.stdout);
  assert.equal(json(direct).ok, true);
});

test('[A1] CLI errors are JSON and exit non-zero', () => {
  const bad = { ...JSON.parse(input), unexpected: true };
  for (const command of ['validate', 'check', 'draw']) {
    const result = run([command, '-', '--json'], JSON.stringify(bad));
    assert.notEqual(result.status, 0, command);
    assert.equal(json(result).ok, false, command);
  }
  const unknown = run(['not-a-command', 'divider', '--json']);
  assert.notEqual(unknown.status, 0);
  assert.equal(json(unknown).ok, false);
});

test('[D4] identical input produces byte-identical draw and build output', (t) => {
  const first = run(['draw', '-', '--json'], input);
  const second = run(['draw', '-', '--json'], input);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(second.status, 0, second.stderr);
  assert.equal(first.stdout, second.stdout);
  const simulationFirst = run(['sim', 'divider', '--analysis', 'op', '--json']);
  const simulationSecond = run(['sim', 'divider', '--analysis', 'op', '--json']);
  assert.equal(simulationFirst.status, 0, simulationFirst.stderr);
  assert.equal(simulationSecond.status, 0, simulationSecond.stderr);
  assert.equal(simulationFirst.stdout, simulationSecond.stdout);

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'circuitlens-m1-d4-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const outputs = [];
  for (const name of ['one', 'two']) {
    const out = path.join(root, name);
    const result = run(['build', '-', '--out', out], input);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    outputs.push(fs.readdirSync(out).sort().map((file) => [file, fs.readFileSync(path.join(out, file))]));
  }
  assert.deepEqual(outputs[0].map(([name]) => name), outputs[1].map(([name]) => name));
  for (let index = 0; index < outputs[0].length; index++) {
    assert.equal(outputs[0][index][0], outputs[1][index][0]);
    assert.ok(outputs[0][index][1].equals(outputs[1][index][1]), outputs[0][index][0]);
  }
});
