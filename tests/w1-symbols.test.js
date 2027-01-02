import test from 'node:test';
import assert from 'node:assert/strict';
import { PART_TYPES, partPinNames } from '../src/model.js';
import { localPins, makeLayout, validateLayout } from '../src/layout.js';
import { renderSchematic } from '../src/render.js';
import { renderPart } from '../src/symbols.js';
import { validateCircuit } from '../src/validate.js';
import { getExample } from '../src/examples.js';
import { parseDSL } from '../src/parser.js';

const fixed = (type, pins, properties) => ({ type, pins, ...(properties ? { properties } : {}) });
const dynamic = (type, pinout, properties = {}) => ({ type, pins: pinout.map((entry) => typeof entry === 'string' ? entry : entry.name), properties: { ...properties, pinout } });

const cases = [
  fixed('resistor', ['a', 'b']), fixed('potentiometer', ['a', 'b', 'w']),
  fixed('capacitor', ['a', 'b']), fixed('capacitor_polar', ['+', '-']),
  fixed('inductor', ['a', 'b']), fixed('transformer', ['p1', 'p2', 's1', 's2']),
  fixed('transformer', ['p1', 'p2', 'CT', 's1', 's2']), fixed('transformer_ct', ['p1', 'p2', 'CT', 's1', 's2']),
  fixed('diode', ['a', 'k']), fixed('zener', ['a', 'k']), fixed('led', ['a', 'k']),
  fixed('bridge', ['ac1', 'ac2', '+', '-']),
  fixed('npn', ['B', 'C', 'E']), fixed('pnp', ['B', 'C', 'E']),
  fixed('nmos', ['G', 'D', 'S']), fixed('pmos', ['G', 'D', 'S']), fixed('jfet', ['G', 'D', 'S']),
  fixed('opamp', ['in+', 'in-', 'out', 'VCC', 'VEE']),
  dynamic('ic', [{ name: '1', job: 'VCC' }, { name: '2', job: 'IN' }, '3']),
  dynamic('ic_unit', ['1', '2'], { unit: 'A' }),
  fixed('battery', ['p', 'n']), fixed('dc_source', ['p', 'n']), fixed('ac_source', ['p', 'n']),
  fixed('current_source', ['p', 'n']),
  fixed('port', ['1'], { symbol: 'ground' }), fixed('port', ['1'], { symbol: 'supply' }),
  fixed('switch', ['a', 'b']), fixed('relay', ['coil+', 'coil-', 'sw1', 'sw2']),
  fixed('speaker', ['a', 'b']), fixed('microphone', ['a', 'b']),
  dynamic('connector', ['1', '2', '3']), fixed('fuse', ['a', 'b']), fixed('testpoint', ['1']),
];

const units = { resistance: 'Ω', capacitance: 'F', inductance: 'H', voltage: 'V', current: 'A' };
function valueFor(type) {
  const dimension = PART_TYPES[type].dimension;
  return dimension ? { number: 1, unit: units[dimension] } : { text: 'W1 symbol' };
}

function pairFor(item, suffixes = ['1', '2']) {
  const spec = PART_TYPES[item.type];
  return suffixes.map((suffix) => {
    const pins = {};
    item.pins.forEach((pin, index) => { pins[pin] = index === item.pins.length - 1 ? 'GND' : `N${index + 1}`; });
    return { ref: `${spec.prefix}${suffix}`, type: item.type, value: valueFor(item.type), pins, provenance: 'W1 symbol test', ...(item.properties ? { properties: structuredClone(item.properties) } : {}) };
  });
}

function circuitFor(item) {
  return { schema: 'circuitlens/1', title: `W1 ${item.type}`, revision: 'A', ground: 'GND', parts: pairFor(item) };
}

test('[W1] required symbols have fixed or explicit pins and render without invented values', () => {
  for (const item of cases) {
    assert.ok(PART_TYPES[item.type], item.type);
    const parts = pairFor(item);
    const report = validateCircuit(circuitFor(item));
    assert.equal(report.ok, true, `${item.type}: ${JSON.stringify(report.errors)}`);
    const layout = makeLayout(report.circuit);
    assert.deepEqual(validateLayout(report.circuit, layout), [], item.type);
    const sheet = renderSchematic(report.circuit, layout, { hash: report.hash });
    assert.doesNotMatch(sheet, /NaN|undefined/, item.type);
    for (const part of parts) {
      assert.deepEqual([...partPinNames(part)].sort(), [...item.pins].sort(), item.type);
      const pins = localPins(part.type, part);
      for (const pin of item.pins) {
        assert.ok(pins[pin], `${item.type}.${pin} has no fixed position`);
        assert.ok(Number.isFinite(pins[pin].x) && Number.isFinite(pins[pin].y), `${item.type}.${pin}`);
      }
      const placement = { ref: part.ref, type: part.type, x: 250, y: 250, rotation: 0, part };
      const svg = renderPart(part, placement, { parts: [part] });
      assert.match(svg, new RegExp(`data-type="${item.type}"`), item.type);
      assert.doesNotMatch(svg, /NaN|undefined/, item.type);
      if (item.type === 'bridge') assert.equal((svg.match(/data-diode="bridge"/g) || []).length, 4);
      if (item.type === 'jfet') assert.match(svg, /data-arrow="gate"/);
      if (item.type === 'microphone') assert.match(svg, /data-symbol="microphone"/);
      if (item.type === 'current_source') {
        assert.match(svg, /data-artwork="mit-chris-pikul-electronic-symbols"/);
        assert.doesNotMatch(svg, /inkscape|\{REF\}|fill="#ff0000"/);
      }
    }
  }
});

test('[W1] IC and connector pin numbers come from the supplied table and fail closed', () => {
  const item = cases.find((candidate) => candidate.type === 'ic');
  const valid = circuitFor(item);
  assert.equal(validateCircuit(valid).ok, true);
  assert.ok(valid.parts[0].pins['1']);

  const missing = structuredClone(valid);
  delete missing.parts[0].properties.pinout;
  assert.ok(validateCircuit(missing).errors.some((error) => error.rule === 'IC-001'));

  const duplicate = structuredClone(valid);
  duplicate.parts[0].properties.pinout = ['1', '1'];
  assert.ok(validateCircuit(duplicate).errors.some((error) => error.rule === 'IC-001'));

  const unknown = structuredClone(valid);
  unknown.parts[0].pins['9'] = 'N9';
  assert.ok(validateCircuit(unknown).errors.some((error) => error.rule === 'PIN-002'));

  const parsed = parseDSL('title: Bridge\nD1 bridge "test" ac1=A ac2=B +=P -=N');
  assert.equal(parsed.errors.length, 0, JSON.stringify(parsed.errors));
  const tapped = parseDSL('title: Transformer\nT1 transformer "test" p1=A p2=B CT=C s1=D s2=E');
  assert.equal(tapped.errors.length, 0, JSON.stringify(tapped.errors));

  const unitItem = cases.find((candidate) => candidate.type === 'ic_unit');
  const units = pairFor(unitItem, ['1A', '1B']);
  units.forEach((part, index) => { part.properties.unit = index ? 'B' : 'A'; part.properties.ic = 'U1'; });
  const multiInput = { ...circuitFor(unitItem), parts: units };
  const multiReport = validateCircuit(multiInput);
  assert.equal(multiReport.ok, true, JSON.stringify(multiReport.errors));
  const multiSvg = renderSchematic(multiReport.circuit, makeLayout(multiReport.circuit), { hash: multiReport.hash });
  assert.match(multiSvg, /data-ref="U1A"/);
  assert.match(multiSvg, /data-ref="U1B"/);
  assert.match(multiSvg, />A</);
  assert.match(multiSvg, />B</);

  const noConnect = structuredClone(valid);
  for (const part of noConnect.parts) delete part.pins['2'];
  noConnect.no_connect = ['U1.2', 'U2.2'];
  const noConnectReport = validateCircuit(noConnect);
  assert.equal(noConnectReport.ok, true, JSON.stringify(noConnectReport.errors));
  const noConnectSvg = renderSchematic(noConnectReport.circuit, makeLayout(noConnectReport.circuit), { hash: noConnectReport.hash });
  assert.match(noConnectSvg, /data-ref="U1" data-pin="2"/);
  assert.match(noConnectSvg, /data-ref="U2" data-pin="2"/);
});

test('[W1] ground, supply-label, and no-connect markers are rendered', () => {
  const ground = cases.find((item) => item.type === 'port' && item.properties?.symbol === 'ground');
  const supply = cases.find((item) => item.type === 'port' && item.properties?.symbol === 'supply');
  for (const [item, marker] of [[ground, 'data-symbol="ground"'], [supply, 'data-symbol="supply"']]) {
    const part = pairFor(item)[0];
    const placement = { ref: part.ref, type: part.type, x: 200, y: 200, rotation: 0, part };
    assert.match(renderPart(part, placement, { parts: [part] }), new RegExp(marker));
  }

  const input = structuredClone(getExample('divider').circuit);
  delete input.parts[2].pins.b;
  input.no_connect = ['R2.b'];
  const report = validateCircuit(input);
  assert.equal(report.ok, true, JSON.stringify(report.errors));
  const svg = renderSchematic(report.circuit, makeLayout(report.circuit), { hash: report.hash });
  assert.match(svg, /class="no-connect"/);
  assert.match(svg, /data-ref="R2" data-pin="b"/);
});

test('[W1] leads and wires share a stroke width for seamless zoomed joins', () => {
  const report = validateCircuit(structuredClone(getExample('divider').circuit));
  assert.equal(report.ok, true, JSON.stringify(report.errors));
  const svg = renderSchematic(report.circuit, makeLayout(report.circuit), { hash: report.hash });
  const strokeWidth = (className) => svg.match(new RegExp(`\\.${className}\\{[^}]*stroke-width:([0-9.]+)`))?.[1];
  assert.ok(strokeWidth('wire'), 'wire stroke width must be present');
  assert.ok(strokeWidth('lead'), 'lead stroke width must be present');
  assert.equal(strokeWidth('lead'), strokeWidth('wire'));
});
