import test from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES, getExample } from '../src/examples.js';
import { parseQuantity, formatQuantity } from '../src/units.js';
import { parseText, parseDSL } from '../src/parser.js';
import { circuitHash } from '../src/model.js';
import { validateCircuit } from '../src/validate.js';
import { makeLayout, validateLayout } from '../src/layout.js';
import { renderSchematic } from '../src/render.js';
import { calculateCircuit } from '../src/calculations.js';
import { bomCsv, circuitJson, exportSpice, netlistJson } from '../src/export.js';
import { manualHtml, manualMarkdown, manualData } from '../src/manual.js';

const normalized = (input) => {
  const report = validateCircuit(input);
  assert.equal(report.ok, true, JSON.stringify(report.errors));
  return report;
};

test('quantities preserve units, SI values, and fail closed on ambiguity', () => {
  assert.deepEqual(parseQuantity('1kΩ', 'resistance'), { number: 1, unit: 'kΩ', si: 1000, siUnit: 'Ω', dimension: 'resistance' });
  assert.ok(Math.abs(parseQuantity('100nF', 'capacitance').si - 1e-7) < 1e-20);
  assert.equal(parseQuantity({ number: 9, unit: 'V' }, 'voltage').si, 9);
  assert.equal(formatQuantity(parseQuantity('330 ohm', 'resistance')), '330 Ω');
  assert.throws(() => parseQuantity('1M', 'resistance'), /Ambiguous/);
  assert.throws(() => parseQuantity('1V', 'resistance'), /not resistance/);
  assert.throws(() => parseQuantity('1e308TΩ', 'resistance'), /finite/);
});

test('embedded resistance notation is explicit and rejects wrong dimensions', () => {
  const cases = [
    ['4k7', 4.7, 'kΩ', 4700, '4.7 kΩ'],
    ['0R22', 0.22, 'Ω', 0.22, '0.22 Ω'],
    ['4M7', 4.7, 'MΩ', 4700000, '4.7 MΩ'],
    ['4m7', 4.7, 'mΩ', 0.0047, '4.7 mΩ'],
  ];
  for (const [text, number, unit, si, formatted] of cases) {
    const quantity = parseQuantity(text, 'resistance');
    assert.equal(quantity.number, number, text);
    assert.equal(quantity.unit, unit, text);
    assert.equal(quantity.si, si, text);
    assert.equal(formatQuantity(quantity), formatted, text);
  }
  assert.throws(() => parseQuantity('4k7', 'voltage'), /not voltage/);
  assert.throws(() => parseQuantity('4k7', 'capacitance'), /not capacitance/);
  assert.throws(() => parseQuantity('4k7x', 'resistance'), /Cannot parse/);
  assert.throws(() => parseQuantity('4M', 'resistance'), /Ambiguous/);
});

test('plain-text embedded values validate, lay out, and render', () => {
  for (const [text, expected] of [
    ['A 12V voltage divider with a 4k7 resistor and a 0R22 resistor.', [4700, 0.22]],
    ['A 12V voltage divider with a 4M7 resistor and a 4m7 resistor.', [4700000, 0.0047]],
  ]) {
    const parsed = parseText(text);
    assert.equal(parsed.ok, true, JSON.stringify(parsed.errors));
    const report = normalized(parsed.circuit);
    assert.deepEqual(report.circuit.parts.slice(1).map((part) => part.value.si), expected);
    const layout = makeLayout(report.circuit);
    assert.deepEqual(validateLayout(report.circuit, layout), []);
    const svg = renderSchematic(report.circuit, layout, { hash: report.hash });
    assert.doesNotMatch(svg, /NaN|undefined/);
  }
});

test('all built-in examples validate, lay out, and render', () => {
  for (const example of EXAMPLES) {
    const report = normalized(example.circuit);
    const layout = makeLayout(report.circuit);
    assert.deepEqual(validateLayout(report.circuit, layout), [], example.id);
    const svg = renderSchematic(report.circuit, layout, { hash: report.hash });
    assert.match(svg, /<svg/);
    assert.match(svg, new RegExp(example.circuit.parts[0].ref));
    assert.doesNotMatch(svg, /NaN|undefined/);
  }
});

test('plain-text and DSL inputs produce explicit circuits or questions', () => {
  for (const example of EXAMPLES) {
    const parsed = parseText(example.text);
    assert.equal(parsed.ok, true, example.id);
    assert.equal(parsed.circuit.parts.length, 3);
    normalized(parsed.circuit);
  }
  const dsl = parseDSL('title: Test\nV1 dc_source "5V" p=VCC n=GND\nR1 resistor "1k" a=VCC b=OUT\nR2 resistor "1k" a=OUT b=GND');
  assert.equal(dsl.errors.length, 0);
  assert.equal(normalized(dsl.circuit).circuit.parts[1].value.si, 1000);
  const ambiguous = parseText('a circuit with a resistor');
  assert.equal(ambiguous.ok, false);
  assert.match(ambiguous.errors[0].message, /unambiguous/);
});

test('DSL parse errors never return a partial circuit', () => {
  const parsed = parseText('title: Bad test point\nTP1 testpoint "OUT" 1=OUT');
  assert.equal(parsed.ok, false);
  assert.equal(parsed.circuit, null);
  assert.match(parsed.errors[0].message, /Could not read pin assignments on TP1/);
});

test('validation rejects duplicate refs, missing pins, shorts, and non-positive passives', () => {
  const base = structuredClone(getExample('divider').circuit);
  const duplicate = structuredClone(base); duplicate.parts[1].ref = 'V1';
  assert.match(validateCircuit(duplicate).errors.map((error) => error.rule).join(','), /REF-002/);
  const missing = structuredClone(base); delete missing.parts[1].pins.b;
  assert.match(validateCircuit(missing).errors.map((error) => error.rule).join(','), /PIN-001/);
  const shorted = structuredClone(base); shorted.parts[1].pins.b = 'VCC';
  assert.match(validateCircuit(shorted).errors.map((error) => error.rule).join(','), /SHORT-001/);
  const zero = structuredClone(base); zero.parts[1].value = { number: 0, unit: 'Ω' };
  assert.match(validateCircuit(zero).errors.map((error) => error.rule).join(','), /VALUE-005/);
});

test('validation fails closed for wrong-dimension and ambiguous values', () => {
  const wrongDimension = structuredClone(getExample('rc').circuit);
  wrongDimension.parts[2].value = '4k7';
  const wrongReport = validateCircuit(wrongDimension);
  assert.equal(wrongReport.ok, false);
  assert.match(wrongReport.errors.map((error) => error.message).join(' '), /not capacitance/);

  const ambiguous = structuredClone(getExample('divider').circuit);
  ambiguous.parts[1].value = '1M';
  const ambiguousReport = validateCircuit(ambiguous);
  assert.equal(ambiguousReport.ok, false);
  assert.match(ambiguousReport.errors.map((error) => error.message).join(' '), /Ambiguous/);
});

test('supplied net arrays are checked for completeness instead of silently losing nets', () => {
  const input = structuredClone(getExample('divider').circuit);
  const derived = validateCircuit(input).nets;
  input.nets = derived.map((net) => ({ name: net.name, pins: net.endpoints }));
  assert.equal(validateCircuit(input).ok, true);
  const empty = structuredClone(input); empty.nets.push({ name: 'SPARE', pins: [] });
  assert.match(validateCircuit(empty).errors.map((error) => error.rule).join(','), /NET-008/);
  const partial = structuredClone(input); partial.nets = partial.nets.filter((net) => net.name !== 'OUT');
  assert.match(validateCircuit(partial).errors.map((error) => error.rule).join(','), /NET-010/);
  const metadata = structuredClone(input); metadata.nets[0].notes = 'must not be dropped';
  assert.match(validateCircuit(metadata).errors.map((error) => error.rule).join(','), /JSON-004/);
});

test('general router handles a valid extra part and labeled-pin fallback stays available', () => {
  const input = structuredClone(getExample('divider').circuit);
  input.parts.push({ ref: 'TP1', type: 'testpoint', value: { text: 'OUT' }, pins: { 1: 'OUT' }, provenance: 'test' });
  const report = normalized(input);
  const layout = makeLayout(report.circuit);
  assert.equal(layout.mode, 'wired');
  assert.deepEqual(validateLayout(report.circuit, layout), []);
  assert.ok(layout.wires.length > 0);
  const svg = renderSchematic(report.circuit, layout, { hash: report.hash });
  assert.match(svg, /data-layout="wired"/);
  assert.match(svg, /data-net="OUT"/);

  const labeled = { ...layout, mode: 'labeled-pin', wires: [], grounds: [], junctions: [] };
  assert.deepEqual(validateLayout(report.circuit, labeled), []);
  const labeledSvg = renderSchematic(report.circuit, labeled, { hash: report.hash });
  assert.match(labeledSvg, /data-layout="labeled-pin"/);
  assert.match(labeledSvg, /data-net="OUT"/);
});

test('calculations are formula evidence and rating exceedances remain visible', () => {
  const divider = calculateCircuit(getExample('divider').circuit);
  assert.equal(divider.find((item) => item.id === 'calc-divider-output').value, 8);
  assert.equal(divider.find((item) => item.id === 'calc-divider-current').value, 0.0004);
  const rc = calculateCircuit(getExample('rc').circuit);
  assert.ok(Math.abs(rc[0].value - 1591.5494309189535) < 1e-9);
  const led = calculateCircuit(getExample('led').circuit);
  assert.equal(led[0].status, 'WARNING');
  assert.equal(led[0].warning, true);
  assert.match(led[0].limitations, /exceeds/);
  assert.deepEqual(calculateCircuit({ ...getExample('divider').circuit, parts: [] }), []);
});

test('exports retain quantities, net records, BOM fields, and canonical JSON', () => {
  const report = normalized(getExample('rc').circuit);
  const deck = exportSpice(report.circuit, 'ac');
  assert.equal(deck.ok, true, JSON.stringify(deck.errors));
  assert.doesNotMatch(deck.deck, /UNKNOWN/);
  assert.match(deck.deck, /R1 N_IN N_OUT 1000/);
  assert.match(deck.deck, /C1 N_OUT 0 1e-7/);
  assert.match(deck.deck, /\.ac dec 100 10 100000/);
  const csv = bomCsv(report.circuit);
  assert.match(csv, /provenance/);
  assert.match(csv, /User-supplied example value/);
  const netlist = JSON.parse(netlistJson(report.circuit));
  assert.equal(netlist.nets.length, 3);
  assert.equal(validateCircuit(netlist).ok, true, 'exported netlist JSON should round-trip');
  assert.equal(JSON.parse(circuitJson(report.circuit)).parts.length, 3);
  assert.equal(circuitHash(report.circuit), circuitHash(structuredClone(report.circuit)));
});

test('SPICE export uses MEG for mega-ohm embedded values', () => {
  const input = structuredClone(getExample('rc').circuit);
  input.parts[1].value = '4M7';
  const megaReport = normalized(input);
  const mega = exportSpice(megaReport.circuit, 'ac');
  assert.equal(mega.ok, true, JSON.stringify(mega.errors));
  assert.match(mega.deck, /R1 N_IN N_OUT 4\.7MEG/);
  assert.doesNotMatch(mega.deck, /R1 N_IN N_OUT 4\.7M\s/);

  input.parts[1].value = '4m7';
  const milliReport = normalized(input);
  const milli = exportSpice(milliReport.circuit, 'ac');
  assert.equal(milli.ok, true, JSON.stringify(milli.errors));
  assert.match(milli.deck, /R1 N_IN N_OUT 0\.0047/);
});

test('unsupported SPICE parts are rejected instead of receiving invented models', () => {
  const report = normalized(getExample('led').circuit);
  const result = exportSpice(report.circuit, 'op');
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /model|SPICE export/i);
});

test('manuals retain supplied details and mark missing evidence UNKNOWN', () => {
  const input = structuredClone(getExample('divider').circuit);
  input.parts[0].notes = 'Supplied note: bench lead color';
  input.parts[0].properties = { custom: { supplied: true } };
  const report = normalized(input);
  const layout = { ...makeLayout(report.circuit), errors: [] };
  const calculations = calculateCircuit(report.circuit);
  const data = manualData(report.circuit, report, layout, calculations);
  assert.equal(data.parts[0].notes, 'Supplied note: bench lead color');
  assert.match(data.parts[0].properties, /supplied/);
  assert.equal(data.parts[1].datasheet, 'UNKNOWN');
  const html = manualHtml(report.circuit, report, layout, calculations, null, '', { full: true });
  assert.match(html, /Supplied note: bench lead color/);
  assert.match(html, /UNKNOWN/);
  const markdown = manualMarkdown(report.circuit, report, layout, calculations);
  assert.match(markdown, /Complete source record/);
  assert.match(markdown, /Supplied note: bench lead color/);
});

test('manual simulation evidence distinguishes matching, stale, and failed runs', () => {
  const report = normalized(getExample('rc').circuit);
  const layout = { ...makeLayout(report.circuit), errors: [] };
  const calculations = calculateCircuit(report.circuit);
  const stale = { status: 'SIMULATED', circuitHash: 'old', analysis: 'ac', traces: [] };
  const staleHtml = manualHtml(report.circuit, report, layout, calculations, stale);
  assert.match(staleHtml, /hash does not match/);
  const failed = { status: 'NOT RUN', circuitHash: report.hash, analysis: 'ac', errors: ['engine unavailable'] };
  assert.match(manualHtml(report.circuit, report, layout, calculations, failed), /engine unavailable/);
});
