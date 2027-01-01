import test from 'node:test';
import assert from 'node:assert/strict';
import { getExample } from '../src/examples.js';
import { deriveNets } from '../src/model.js';
import { validateCircuit } from '../src/validate.js';
import { parseQuantity } from '../src/units.js';

const copy = (value) => structuredClone(value);
const divider = () => copy(getExample('divider').circuit);
const hasRule = (report, rule, where) => report.errors.some((error) => error.rule === rule && (!where || error.where === where));

test('[D1] schema rejects unknown fields, part types, and pins with a location and fix', () => {
  const unknownField = divider();
  unknownField.unexpected = true;
  let report = validateCircuit(unknownField);
  assert.equal(report.ok, false);
  assert.ok(hasRule(report, 'JSON-002', 'unexpected'));
  assert.ok(report.errors.find((error) => error.rule === 'JSON-002').fix);

  const unknownType = divider();
  unknownType.parts[1].type = 'mystery';
  report = validateCircuit(unknownType);
  assert.ok(hasRule(report, 'TYPE-001', 'R1'));
  assert.ok(report.errors.find((error) => error.rule === 'TYPE-001').fix);

  const unknownPin = divider();
  unknownPin.parts[1].pins.extra = 'OUT';
  report = validateCircuit(unknownPin);
  assert.ok(hasRule(report, 'PIN-002', 'R1.extra'));
  assert.ok(report.errors.find((error) => error.rule === 'PIN-002').fix);
});

test('[D2] required quantity spellings preserve their SI values', () => {
  const cases = [
    ['4k7', 'resistance', 4700], ['0R22', 'resistance', 0.22],
    ['47uF', 'capacitance', 47e-6], ['47µF', 'capacitance', 47e-6],
    ['130Ω', 'resistance', 130], ['4M7', 'resistance', 4700000],
    ['4m7', 'resistance', 0.0047],
  ];
  for (const [text, dimension, expected] of cases) {
    const quantity = parseQuantity(text, dimension);
    assert.ok(Math.abs(quantity.si - expected) <= Math.max(1e-12, expected * 1e-12), `${text}: ${quantity.si}`);
  }
  assert.throws(() => parseQuantity('1M', 'resistance'), /Ambiguous/);
});

test('[D3] duplicate refs, duplicate nets, missing nets/values, and no_connect are enforced', () => {
  const duplicateRef = divider();
  duplicateRef.parts[2].ref = 'R1';
  let report = validateCircuit(duplicateRef);
  assert.ok(hasRule(report, 'REF-002', 'R1'));
  assert.ok(report.errors.find((error) => error.rule === 'REF-002').fix);

  const duplicateNet = divider();
  const nets = deriveNets(duplicateNet.parts).map((net) => ({ name: net.name, pins: [...net.endpoints] }));
  nets.find((net) => net.name === 'GND').pins.push('R2.a');
  duplicateNet.nets = nets;
  report = validateCircuit(duplicateNet);
  assert.ok(hasRule(report, 'NET-003') || hasRule(report, 'NET-004'));
  assert.ok(report.errors.some((error) => error.rule.startsWith('NET-') && error.fix));

  const missingNet = divider();
  delete missingNet.parts[2].pins.b;
  report = validateCircuit(missingNet);
  assert.ok(hasRule(report, 'PIN-001', 'R2'));
  const missingValue = divider();
  delete missingValue.parts[1].value;
  report = validateCircuit(missingValue);
  assert.ok(hasRule(report, 'VALUE-001', 'R1'));
  assert.ok(report.errors.find((error) => error.rule === 'VALUE-001').fix);

  const intentional = divider();
  delete intentional.parts[2].pins.b;
  intentional.no_connect = ['R2.b'];
  report = validateCircuit(intentional);
  assert.equal(hasRule(report, 'PIN-001', 'R2'), false);
  assert.equal(report.ok, true);
  const connected = divider();
  connected.no_connect = ['R2.b'];
  report = validateCircuit(connected);
  assert.ok(hasRule(report, 'NC-007', 'no_connect[0]'));
});
