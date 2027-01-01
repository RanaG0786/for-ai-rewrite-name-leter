import test from 'node:test';
import assert from 'node:assert/strict';
import { getExample } from '../src/examples.js';
import { makeLayout, validateLayout } from '../src/layout.js';
import { renderSchematic } from '../src/render.js';
import { validateCircuit } from '../src/validate.js';

test('[W1] layout part coverage fails closed instead of dropping or crashing on parts', () => {
  const report = validateCircuit(structuredClone(getExample('divider').circuit));
  assert.equal(report.ok, true, JSON.stringify(report.errors));
  const layout = makeLayout(report.circuit);

  const missing = {
    ...layout,
    mode: 'labeled-pin',
    placements: layout.placements.filter((item) => item.ref !== 'R2'),
    wires: [],
    grounds: [],
  };
  assert.ok(validateLayout(report.circuit, missing).some((error) => error.rule === 'LAY-007'));
  assert.throws(() => renderSchematic(report.circuit, missing), /invalid part coverage/);

  const extra = {
    ...layout,
    mode: 'labeled-pin',
    placements: [...layout.placements, { ref: 'R9', type: 'resistor', x: 900, y: 900, rotation: 0 }],
    wires: [],
    grounds: [],
  };
  assert.ok(validateLayout(report.circuit, extra).some((error) => error.rule === 'LAY-005'));
  assert.throws(() => renderSchematic(report.circuit, extra), /invalid part coverage/);

  const duplicate = { ...layout, placements: [...layout.placements, layout.placements[0]] };
  assert.ok(validateLayout(report.circuit, duplicate).some((error) => error.rule === 'LAY-006'));
  assert.throws(() => renderSchematic(report.circuit, duplicate), /invalid part coverage/);

  assert.deepEqual(validateLayout(report.circuit, layout), []);
  const svg = renderSchematic(report.circuit, layout);
  for (const part of report.circuit.parts) assert.match(svg, new RegExp(`data-ref="${part.ref}"`));
});

test('[W1] labeled-pin net labels are complete and false wiring claims are blocked', () => {
  const report = validateCircuit(structuredClone(getExample('divider').circuit));
  const base = makeLayout(report.circuit);
  const labeled = { ...base, mode: 'labeled-pin', wires: [], grounds: [] };
  assert.deepEqual(validateLayout(report.circuit, labeled), []);
  const svg = renderSchematic(report.circuit, labeled);
  for (const part of report.circuit.parts) {
    for (const net of Object.values(part.pins)) assert.match(svg, new RegExp(`data-net="${net}"`));
  }

  const injectedWire = {
    ...labeled,
    wires: [{ net: 'VCC', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }] }],
  };
  assert.ok(validateLayout(report.circuit, injectedWire).some((error) => error.rule === 'LAY-008'));
  assert.throws(() => renderSchematic(report.circuit, injectedWire), /invalid layout/);

  const unknownNet = { ...base, wires: base.wires.map((wire, index) => index === 0 ? { ...wire, net: 'NOT_A_CIRCUIT_NET' } : wire) };
  assert.ok(validateLayout(report.circuit, unknownNet).some((error) => error.rule === 'LAY-009'));
  assert.throws(() => renderSchematic(report.circuit, unknownNet), /invalid layout/);

  const wrongKnownNet = { ...base, wires: base.wires.map((wire, index) => index === 0 ? { ...wire, net: 'OUT' } : wire) };
  assert.ok(validateLayout(report.circuit, wrongKnownNet).some((error) => error.rule === 'LAY-011'));
  assert.throws(() => renderSchematic(report.circuit, wrongKnownNet), /invalid layout/);

  const badGround = { ...base, grounds: base.grounds.map((ground, index) => index === 0 ? { ...ground, ref: 'R1', pin: 'a' } : ground) };
  assert.ok(validateLayout(report.circuit, badGround).some((error) => error.rule === 'LAY-010'));
  assert.throws(() => renderSchematic(report.circuit, badGround), /invalid layout/);

  const malformed = { ...base, wires: null };
  assert.ok(validateLayout(report.circuit, malformed).some((error) => error.rule === 'LAY-008'));
  assert.throws(() => renderSchematic(report.circuit, malformed), /invalid layout/);
});
