import test from 'node:test';
import assert from 'node:assert/strict';
import { COMPLEX_EXAMPLE, EXAMPLES, getExample } from '../src/examples.js';
import { circuitHash } from '../src/model.js';
import { validateCircuit } from '../src/validate.js';
import { makeLayout, validateLayout } from '../src/layout.js';
import { renderSchematic } from '../src/render.js';
import { roundTripSchematic } from '../src/roundtrip.js';
import { exportReport, exportSpice, netlistJson } from '../src/export.js';

function drawing(input) {
  const report = validateCircuit(input);
  assert.equal(report.ok, true, JSON.stringify(report.errors));
  const layout = makeLayout(report.circuit);
  assert.deepEqual(validateLayout(report.circuit, layout), []);
  const svg = renderSchematic(report.circuit, layout, { hash: report.hash });
  return { report, layout, svg };
}

function point(x, y) { return { x, y }; }
function terminal(ref, net, x, y, rotation = 0) {
  const part = { ref, type: 'testpoint', value: { text: ref }, pins: { 1: net }, provenance: 'W4 geometry test' };
  return { part, placement: { ref, type: 'testpoint', x: x + (rotation === 180 ? -60 : 60), y, rotation, part } };
}
function crossingFixture(sameNet = false) {
  const terminals = [
    terminal('TP1', 'A', 0, 100, 180), terminal('TP2', 'A', 200, 100),
    terminal('TP3', sameNet ? 'A' : 'B', 100, 50), terminal('TP4', sameNet ? 'A' : 'B', 100, 150),
  ];
  return {
    circuit: { title: 'W4 crossing fixture', revision: 'A', ground: 'GND', parts: terminals.map((item) => item.part) },
    layout: {
      mode: 'series', width: 300, height: 250, placements: terminals.map((item) => item.placement),
      wires: [
        { net: 'A', points: [point(0, 100), point(200, 100)] },
        { net: sameNet ? 'A' : 'B', points: [point(100, 50), point(100, 150)] },
      ], grounds: [],
    },
  };
}
function teeFixture() {
  const terminals = [terminal('TP1', 'A', 0, 100, 180), terminal('TP2', 'A', 200, 100), terminal('TP3', 'A', 100, 150)];
  return {
    circuit: { title: 'W4 tee fixture', revision: 'A', ground: 'GND', parts: terminals.map((item) => item.part) },
    layout: {
      mode: 'series', width: 300, height: 250, placements: terminals.map((item) => item.placement),
      wires: [
        { net: 'A', points: [point(0, 100), point(200, 100)] },
        { net: 'A', points: [point(100, 100), point(100, 150)] },
      ], grounds: [],
    },
  };
}
function customDrawing(fixture) {
  assert.deepEqual(validateLayout(fixture.circuit, fixture.layout), []);
  return renderSchematic(fixture.circuit, fixture.layout, { hash: circuitHash(fixture.circuit) });
}

test('[W4] independent geometry rebuilds every supplied wired and labeled-pin circuit exactly', () => {
  for (const example of [...EXAMPLES, COMPLEX_EXAMPLE]) {
    const { report, layout, svg } = drawing(example.circuit);
    const result = roundTripSchematic(svg, report.circuit);
    assert.equal(result.ok, true, `${example.id}: ${JSON.stringify(result.errors)}`);
    assert.equal(result.mode, layout.mode);
    assert.deepEqual(result.circuit, report.circuit, example.id);
  }
});

test('[W4] labeled-pin fallback is read and tampered pin net labels fail closed', () => {
  const { report, layout } = drawing(COMPLEX_EXAMPLE.circuit);
  // Keep an explicit labeled-pin drawing in the regression suite even when
  // the general router successfully wires this example by default.
  const labeled = { ...layout, mode: 'labeled-pin', wires: [], grounds: [], junctions: [] };
  assert.deepEqual(validateLayout(report.circuit, labeled), []);
  const svg = renderSchematic(report.circuit, labeled, { hash: report.hash });
  const label = svg.match(/<g class="net-label" data-net="IN"[\s\S]*?<\/g>/)?.[0];
  assert.ok(label, 'the labeled-pin drawing has an IN net label');
  const changedLabel = label.replace('data-net="IN"', 'data-net="WRONG"').replace('>IN<', '>WRONG<');
  assert.notEqual(changedLabel, label);
  const changed = roundTripSchematic(svg.replace(label, changedLabel), report.circuit);
  assert.equal(changed.ok, false);
  assert.ok(changed.errors.some((item) => item.rule.startsWith('W4-')));
  const missing = roundTripSchematic(svg.replace(label, ''), report.circuit);
  assert.equal(missing.ok, false);
  assert.ok(missing.errors.some((item) => /net label|Could not rebuild/.test(item.message)));
});

test('[W4] wired geometry changes are not silently repaired from router connections', () => {
  const { report, svg } = drawing(getExample('divider').circuit);
  const wire = svg.match(/<polyline class="wire"[\s\S]*?<\/polyline>/)?.[0];
  assert.ok(wire);
  const points = wire.match(/points="([^"]+)"/)?.[1];
  assert.ok(points);
  const coordinates = points.split(' ');
  const last = coordinates.at(-1).split(',');
  last[0] = String(Number(last[0]) - 10);
  coordinates[coordinates.length - 1] = last.join(',');
  const changedWire = wire.replace(`points="${points}"`, `points="${coordinates.join(' ')}"`);
  const changed = roundTripSchematic(svg.replace(wire, changedWire), report.circuit);
  assert.equal(changed.ok, false);
  assert.ok(changed.errors.some((item) => /not connected|Could not rebuild|different net/.test(item.message)), JSON.stringify(changed.errors));

  const retitled = svg.replace(wire, wire.replace('data-net="VCC"', 'data-net="WRONG"').replace('<title class="wire-net-name">VCC</title>', '<title class="wire-net-name">WRONG</title>'));
  assert.notEqual(retitled, svg);
  assert.equal(roundTripSchematic(retitled, report.circuit).ok, false);
});

test('[W4] wired reader honors dots and does not join an undotted crossing', () => {
  const different = crossingFixture(false);
  const differentSvg = customDrawing(different);
  assert.equal(roundTripSchematic(differentSvg, different.circuit).ok, true);

  const same = crossingFixture(true);
  same.layout.junctions = [{ x: 100, y: 100 }];
  assert.equal(roundTripSchematic(customDrawing(same), same.circuit).ok, true);
  const tee = teeFixture();
  assert.equal(roundTripSchematic(customDrawing(tee), tee.circuit).ok, true);

  // Start with a valid different-net crossing, then make both drawn wires and
  // the source record say A without adding a dot. The reader must see two
  // separate same-net components rather than borrowing the old router net.
  const sameCircuit = structuredClone(different.circuit);
  for (const part of sameCircuit.parts) if (['TP3', 'TP4'].includes(part.ref)) part.pins[1] = 'A';
  const oldHash = circuitHash(different.circuit), newHash = circuitHash(sameCircuit);
  let changedSvg = differentSvg.replace(`data-circuit-hash="${oldHash}"`, `data-circuit-hash="${newHash}"`);
  changedSvg = changedSvg.replace('data-net="B"', 'data-net="A"').replace('<title class="wire-net-name">B</title>', '<title class="wire-net-name">A</title>');
  assert.notEqual(changedSvg, differentSvg);
  const disconnected = roundTripSchematic(changedSvg, sameCircuit);
  assert.equal(disconnected.ok, false);
  assert.ok(disconnected.errors.some((item) => /separate undotted components|separate wire components/.test(item.message)), JSON.stringify(disconnected.errors));
});

test('[W4] supplied netlist records are checked against rebuilt geometry', () => {
  const base = drawing(getExample('divider').circuit);
  const exported = JSON.parse(netlistJson(base.report.circuit));
  const source = { ...base.report.circuit, nets: exported.nets };
  const layout = makeLayout(source);
  assert.deepEqual(validateLayout(source, layout), []);
  const svg = renderSchematic(source, layout, { hash: circuitHash(source) });
  assert.ok(source.nets.length > 0);
  const result = roundTripSchematic(svg, source);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.deepEqual(result.circuit, source);
  assert.equal(layout.mode, 'divider');

  const pinsSource = { ...source, nets: source.nets.map((net) => ({ name: net.name, pins: [...net.endpoints] })) };
  const pinsSvg = svg.replace(`data-circuit-hash="${circuitHash(source)}"`, `data-circuit-hash="${circuitHash(pinsSource)}"`);
  assert.notEqual(pinsSvg, svg);
  const pinsResult = roundTripSchematic(pinsSvg, pinsSource);
  assert.equal(pinsResult.ok, true, JSON.stringify(pinsResult.errors));
  assert.deepEqual(pinsResult.circuit, pinsSource);

  const altered = structuredClone(source);
  altered.nets[0].endpoints = altered.nets[0].endpoints.slice(1);
  const alteredSvg = svg.replace(`data-circuit-hash="${circuitHash(source)}"`, `data-circuit-hash="${circuitHash(altered)}"`);
  assert.notEqual(alteredSvg, svg);
  const alteredResult = roundTripSchematic(alteredSvg, altered);
  assert.equal(alteredResult.ok, false);
  assert.ok(alteredResult.errors.some((item) => /Supplied net/.test(item.message)), JSON.stringify(alteredResult.errors));

  const missing = structuredClone(source);
  missing.nets = missing.nets.slice(1);
  const missingSvg = svg.replace(`data-circuit-hash="${circuitHash(source)}"`, `data-circuit-hash="${circuitHash(missing)}"`);
  assert.notEqual(missingSvg, svg);
  const missingResult = roundTripSchematic(missingSvg, missing);
  assert.equal(missingResult.ok, false);
  assert.ok(missingResult.errors.some((item) => /missing from circuit.json.nets/.test(item.message)), JSON.stringify(missingResult.errors));
});

test('[W4] SPICE export refuses a tampered SVG instead of emitting a deck', () => {
  const { report, svg } = drawing(getExample('divider').circuit);
  const good = exportSpice(report.circuit, 'op', { svg });
  assert.equal(good.ok, true, JSON.stringify(good.errors));
  const tampered = svg.replace(`data-circuit-hash="${report.hash}"`, 'data-circuit-hash="fnv1a-00000000"');
  assert.notEqual(tampered, svg);
  const blocked = exportSpice(report.circuit, 'op', { svg: tampered });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.deck, undefined);
  assert.ok(blocked.roundTripErrors.some((item) => item.rule === 'W4-002'));

  for (const supplied of [{ svg: '' }, '', { svg: null }, { svg: '   ' }]) {
    const empty = exportSpice(report.circuit, 'op', supplied);
    assert.equal(empty.ok, false, JSON.stringify(supplied));
    assert.equal(empty.deck, undefined);
    assert.ok(empty.roundTripErrors.some((item) => item.rule.startsWith('W4-')), JSON.stringify(empty));
  }
  // Omitting the drawing is still the supported default-render path.
  const generated = exportSpice(report.circuit, 'op');
  assert.equal(generated.ok, true, JSON.stringify(generated.errors));
});

test('[W4] report and export status are blocked without a matching round trip', () => {
  const { report, layout } = drawing(getExample('divider').circuit);
  const good = exportReport(report, layout, [], [], { ok: true, circuit: report.circuit, mode: layout.mode, errors: [] });
  assert.equal(good.ok, true);
  const failed = exportReport(report, layout, [], [], { ok: false, mode: layout.mode, errors: [{ rule: 'W4-002', message: 'changed geometry' }] });
  assert.equal(failed.ok, false);
  assert.equal(failed.status, 'BLOCKED');
  assert.equal(failed.roundTripErrors[0].rule, 'W4-002');
  const stale = exportReport(report, layout, [], [], { ok: true, circuit: { ...report.circuit, title: 'stale circuit' }, mode: layout.mode, errors: [] });
  assert.equal(stale.ok, false);
  assert.equal(stale.roundTripErrors.at(-1).rule, 'W4-002');
  const missing = exportReport(report, layout, [], []);
  assert.equal(missing.ok, false);
  assert.equal(missing.status, 'BLOCKED');
  assert.equal(missing.roundTripErrors[0].rule, 'W4-001');
  const missingCircuit = exportReport(report, layout, [], [], { ok: true, mode: layout.mode, errors: [] });
  assert.equal(missingCircuit.ok, false);
  assert.equal(missingCircuit.status, 'BLOCKED');
  assert.equal(missingCircuit.roundTrip.ok, false);
  const malformedSuccess = exportReport(report, layout, [], [], { ok: true, circuit: report.circuit, mode: layout.mode, errors: [{ rule: 'W4-002', message: 'changed geometry' }] });
  assert.equal(malformedSuccess.ok, false);
  assert.equal(malformedSuccess.status, 'BLOCKED');
  assert.equal(malformedSuccess.roundTrip.ok, false);
  assert.ok(malformedSuccess.roundTripErrors.some((item) => item.rule === 'W4-002'));
});
