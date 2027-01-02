import test from 'node:test';
import assert from 'node:assert/strict';
import { COMPLEX_EXAMPLE, getExample } from '../src/examples.js';
import { validateCircuit } from '../src/validate.js';
import { generalLayout } from '../src/general-router.js';
import { makeLayout, pinPosition, validateLayout } from '../src/layout.js';
import { renderSchematic } from '../src/render.js';
import { roundTripSchematic } from '../src/roundtrip.js';
import { segmentHitsBody } from '../src/part-geometry.js';

function verify(circuit, expectedMode = null) {
  const report = validateCircuit(circuit);
  assert.equal(report.ok, true, JSON.stringify(report.errors));
  const layout = makeLayout(report.circuit);
  if (expectedMode) assert.equal(layout.mode, expectedMode);
  assert.deepEqual(validateLayout(report.circuit, layout), []);
  const svg = renderSchematic(report.circuit, layout, { hash: report.hash });
  const roundTrip = roundTripSchematic(svg, report.circuit);
  assert.equal(roundTrip.ok, true, JSON.stringify(roundTrip.errors));
  assert.deepEqual(roundTrip.circuit, report.circuit);
  return { report, layout, svg, roundTrip };
}

function resistor(ref, a, b) {
  return { ref, type: 'resistor', value: { number: 1, unit: 'kΩ' }, pins: { a, b }, provenance: 'general router test' };
}
function circuit(parts) {
  return { schema: 'circuitlens/1', title: 'general router fixture', revision: 'A', ground: 'GND', parts };
}
function source() {
  return { ref: 'V1', type: 'dc_source', value: { number: 9, unit: 'V' }, pins: { p: 'VCC', n: 'GND' }, provenance: 'general router test' };
}
function amplifierCircuit() {
  const part = (ref, type, value, pins) => ({ ref, type, value, pins, provenance: 'amplifier placement regression' });
  return circuit([
    part('V1', 'dc_source', { number: 12, unit: 'V' }, { p: 'VCC', n: 'GND' }),
    part('V2', 'ac_source', { number: 1, unit: 'V' }, { p: 'IN', n: 'GND' }),
    part('Q1', 'npn', { text: 'NPN transistor' }, { B: 'BASE', C: 'COLLECTOR', E: 'EMITTER' }),
    part('R1', 'resistor', { number: 47, unit: 'kΩ' }, { a: 'VCC', b: 'BASE' }),
    part('R2', 'resistor', { number: 4.7, unit: 'kΩ' }, { a: 'VCC', b: 'COLLECTOR' }),
    part('R3', 'resistor', { number: 1, unit: 'kΩ' }, { a: 'EMITTER', b: 'GND' }),
    part('C1', 'capacitor', { number: 10, unit: 'µF' }, { a: 'IN', b: 'BASE' }),
    part('C2', 'capacitor', { number: 10, unit: 'µF' }, { a: 'COLLECTOR', b: 'OUT' }),
    part('R4', 'resistor', { number: 100, unit: 'kΩ' }, { a: 'OUT', b: 'GND' }),
  ]);
}

const bridge = () => circuit([
  source(),
  { ref: 'D1', type: 'bridge', value: { text: 'bridge' }, pins: { ac1: 'AC1', ac2: 'AC2', '+': 'P', '-': 'GND' }, provenance: 'general router test' },
  resistor('R1', 'VCC', 'AC1'), resistor('R2', 'AC2', 'P'), resistor('R3', 'P', 'GND'), resistor('R4', 'AC1', 'AC2'),
]);
const opamp = () => circuit([
  source(),
  { ref: 'U1', type: 'opamp', value: { text: 'opamp' }, pins: { 'in+': 'INP', 'in-': 'INN', out: 'OUT', VCC: 'VCC', VEE: 'GND' }, provenance: 'general router test' },
  resistor('R1', 'INP', 'GND'), resistor('R2', 'INN', 'OUT'), resistor('R3', 'OUT', 'GND'), resistor('R4', 'INP', 'OUT'),
]);

test('[W3] general router wires complex and multi-pin circuits with orthogonal wires and explicit junctions', () => {
  for (const input of [COMPLEX_EXAMPLE.circuit, bridge(), opamp()]) {
    const { layout, svg } = verify(input, 'wired');
    assert.ok(layout.wires.length > 0);
    for (const wire of layout.wires) {
      for (let index = 1; index < wire.points.length; index++) {
        const a = wire.points[index - 1], b = wire.points[index];
        assert.ok(a.x === b.x || a.y === b.y, `${wire.net} contains a diagonal segment`);
      }
    }
    assert.match(svg, /data-layout="wired"/);
    assert.match(svg, /class="wire"/);
  }
  const complex = verify(COMPLEX_EXAMPLE.circuit, 'wired');
  assert.ok(complex.layout.junctions.length > 0, 'the multi-pin fixture exercises explicit junctions');
  assert.match(complex.svg, /class="junction"/);
});

test('[W4] general router preserves no-connect markers without inventing wires', () => {
  const input = structuredClone(getExample('divider').circuit);
  delete input.parts[2].pins.b;
  input.no_connect = ['R2.b'];
  const { layout, svg } = verify(input, 'wired');
  assert.match(svg, /class="no-connect"/);
  assert.match(svg, /data-ref="R2" data-pin="b"/);
  assert.ok(layout.wires.every((wire) => wire.net !== undefined));
});

test('[W4] general router is deterministic and refuses candidates rejected by validation', () => {
  const report = validateCircuit(COMPLEX_EXAMPLE.circuit);
  const first = makeLayout(report.circuit), second = makeLayout(report.circuit);
  assert.deepEqual(first, second);
  assert.equal(renderSchematic(report.circuit, first, { hash: report.hash }), renderSchematic(report.circuit, second, { hash: report.hash }));
  let validations = 0;
  const rejected = generalLayout(report.circuit, (item, pin) => pinPosition(item, pin), () => { validations++; return [{ rule: 'TEST-REJECT' }]; });
  assert.equal(rejected, null);
  assert.ok(validations > 0);
  assert.equal(generalLayout(report.circuit, () => null, () => []), null, 'unresolved pin geometry must fail closed');
});

// A small deterministic sample keeps the test suite fast while exercising
// branches, feedback-like net fan-out, and labeled-pin fallback. It is evidence
// for this prototype, not a claim that every possible circuit is routed.
function generatedCircuit(seed, count) {
  let state = seed >>> 0;
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 2 ** 32; };
  const types = [
    ['resistor', 'R', () => ({ number: 1, unit: 'kΩ' })],
    ['capacitor', 'C', () => ({ number: 100, unit: 'nF' })],
    ['inductor', 'L', () => ({ number: 10, unit: 'mH' })],
  ];
  for (let attempt = 0; attempt < 500; attempt++) {
    const nets = ['VCC', 'GND', ...Array.from({ length: Math.max(2, Math.ceil(count / 2)) }, (_, index) => `N${index + 1}`)];
    const parts = [source()];
    const degree = new Map(nets.map((net) => [net, 0]));
    degree.set('VCC', 1); degree.set('GND', 1);
    for (let index = 0; index < count; index++) {
      const [type, prefix, value] = types[Math.floor(random() * types.length)];
      let a = nets[Math.floor(random() * nets.length)], b = nets[Math.floor(random() * nets.length)];
      if (a === b) b = nets[(nets.indexOf(a) + 1 + Math.floor(random() * (nets.length - 1))) % nets.length];
      parts.push({ ref: `${prefix}${index + 1}`, type, value: value(), pins: { a, b }, provenance: 'generated router test' });
      degree.set(a, degree.get(a) + 1); degree.set(b, degree.get(b) + 1);
    }
    if (nets.some((net) => !['GND', 'VCC'].includes(net) && degree.get(net) < 2)) continue;
    const input = circuit(parts);
    if (validateCircuit(input).ok) return input;
  }
  throw new Error('Could not generate a valid router fixture');
}

test('[W4] generated valid netlists never emit an unverified wired drawing', () => {
  let wired = 0, labeled = 0;
  for (let index = 0; index < 12; index++) {
    const input = generatedCircuit(0x51f15e + index * 7919, 5 + (index % 6));
    const { layout } = verify(input);
    if (layout.mode === 'wired') wired++; else { assert.equal(layout.mode, 'labeled-pin'); labeled++; }
  }
  assert.ok(wired > 0, 'the sample must exercise the general router');
  assert.ok(labeled > 0, 'the sample must exercise labeled-pin fallback');
  assert.equal(wired + labeled, 12);
});

test('[W3] automatic wired routes avoid single-pin terminal artwork without changing the circuit', () => {
  for (const [type, ref] of [['testpoint', 'TP1'], ['port', 'J1']]) {
    const input = circuit([
      source(),
      resistor('R1', 'VCC', 'OUT'),
      resistor('R2', 'VCC', 'OUT'),
      { ref, type, value: { text: ref }, pins: { 1: 'OUT' }, provenance: 'terminal body regression' },
    ]);
    const report = validateCircuit(input);
    assert.equal(report.ok, true, JSON.stringify(report.errors));
    const before = structuredClone(report.circuit);
    const layout = makeLayout(report.circuit);
    assert.deepEqual(report.circuit, before, 'routing must not rewrite the circuit');
    assert.deepEqual(validateLayout(report.circuit, layout), []);
    if (layout.mode !== 'wired') continue; // labeled-pin fallback is safe.
    const terminal = layout.placements.find((item) => item.ref === ref);
    assert.ok(terminal, 'the terminal must remain in the automatic layout');
    // The general router uses unrotated terminal artwork. Its circle has a
    // 12 px radius; this independent check deliberately does not use the
    // validator's body-crossing implementation.
    const body = { minX: terminal.x - 12, maxX: terminal.x + 12, minY: terminal.y - 12, maxY: terminal.y + 12 };
    for (const [index, wire] of layout.wires.entries()) {
      for (let point = 1; point < wire.points.length; point++) {
        assert.equal(segmentHitsBody(wire.points[point - 1], wire.points[point], body), false,
          `${type} ${ref} is crossed by wire ${index} on ${wire.net}`);
      }
    }
  }
});

test('[W3] general placement follows amplifier signal flow and reduces wire length', () => {
  const { layout } = verify(amplifierCircuit(), 'wired');
  const at = (ref) => layout.placements.find((item) => item.ref === ref);
  assert.ok(at('V2').x < at('C1').x, 'the input source must be left of the input coupling capacitor');
  assert.ok(at('C2').x > at('Q1').x, 'the output coupling capacitor must be right of the transistor');
  const length = layout.wires.reduce((total, wire) => total + wire.points.slice(1).reduce((sum, point, index) => {
    const previous = wire.points[index];
    return sum + Math.abs(point.x - previous.x) + Math.abs(point.y - previous.y);
  }, 0), 0);
  assert.ok(length < 6000, `amplifier routing should be shorter than the grid baseline; got ${length}`);
});

test('[W3] rail-style placement uses vertical roles and shared supply and ground buses', () => {
  const input = amplifierCircuit(), { layout } = verify(input, 'wired');
  const at = (ref) => layout.placements.find((item) => item.ref === ref);
  for (const ref of ['V1', 'V2', 'R1', 'R2', 'R3', 'R4']) {
    assert.equal(at(ref).rotation, 90, `${ref} should use the reference-style vertical orientation`);
  }
  for (const ref of ['C1', 'C2']) assert.equal(at(ref).rotation, 0, `${ref} should remain horizontal`);
  assert.ok(at('R1').y < at('Q1').y && at('R2').y < at('Q1').y, 'supply resistors belong above the signal nodes');
  assert.ok(at('R3').y > at('Q1').y && at('R4').x > at('C2').x, 'emitter and load resistors belong below the signal path');
  assert.equal(layout.grounds.length, 1, 'the rail candidate uses one ground terminal and a wired ground bus');

  const ground = input.ground, supply = input.parts.find((part) => part.type === 'dc_source').pins.p;
  const horizontalAt = (net, y) => layout.wires.filter((wire) => wire.net === net).flatMap((wire) =>
    wire.points.slice(1).map((point, index) => [wire.points[index], point]))
    .filter(([a, b]) => a.y === y && b.y === y);
  const groundY = layout.grounds[0].y;
  assert.ok(horizontalAt(ground, groundY).some(([a, b]) => Math.abs(a.x - b.x) > 300), 'ground pins must share a horizontal bus');
  const supplyY = Math.min(...layout.wires.filter((wire) => wire.net === supply).flatMap((wire) => wire.points.map((point) => point.y)));
  assert.ok(horizontalAt(supply, supplyY).some(([a, b]) => Math.abs(a.x - b.x) > 300), 'supply pins must share a horizontal bus');
});
