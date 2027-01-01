import test from 'node:test';
import assert from 'node:assert/strict';
import { getExample } from '../src/examples.js';
import { localPins, makeLayout, pinPosition, validateLayout } from '../src/layout.js';
import { renderPart } from '../src/symbols.js';
import { renderSchematic } from '../src/render.js';
import { validateCircuit } from '../src/validate.js';
import { catalogVariants } from '../src/tscircuit.js';

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a, b) => a.x * b.x + a.y * b.y;
const cross = (a, b) => a.x * b.y - a.y * b.x;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const centroid = (points) => ({ x: points.reduce((sum, point) => sum + point.x, 0) / points.length, y: points.reduce((sum, point) => sum + point.y, 0) / points.length });
const close = (actual, expected, tolerance = 1e-7) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);

function rotate(point, degrees) {
  const angle = degrees * Math.PI / 180, cosine = Math.cos(angle), sine = Math.sin(angle);
  return { x: point.x * cosine - point.y * sine, y: point.x * sine + point.y * cosine };
}

function mirror(point, mode) {
  if (mode === true || mode === 'x' || mode === 'horizontal') return { x: -point.x, y: point.y };
  if (mode === 'y' || mode === 'vertical') return { x: point.x, y: -point.y };
  if (mode === 'both') return { x: -point.x, y: -point.y };
  return { ...point };
}

function expectedPoint(point, item) {
  const transformed = rotate(mirror(point, item.mirror), item.rotation);
  return { x: item.x + transformed.x, y: item.y + transformed.y };
}

// Independent SVG transform reader: scale, then rotate, then translate.
function transformPoint(point, transform) {
  let result = { ...point };
  const scale = transform.match(/scale\(([-+\d.eE]+) ([-+\d.eE]+)\)/);
  if (scale) { result.x *= Number(scale[1]); result.y *= Number(scale[2]); }
  const rotation = transform.match(/rotate\(([-+\d.eE]+)\)/);
  if (rotation) result = rotate(result, Number(rotation[1]));
  const translation = transform.match(/translate\(([-+\d.eE]+) ([-+\d.eE]+)\)/);
  if (translation) { result.x += Number(translation[1]); result.y += Number(translation[2]); }
  return result;
}

function artwork(svg) {
  const match = svg.match(/<g transform="([^"]+)">([\s\S]*?)<\/g>/);
  assert.ok(match, 'missing artwork transform group');
  return { transform: match[1], body: match[2] };
}

function attributes(tag) {
  return Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((match) => [match[1], match[2]]));
}

function polygonPoints(body, direction) {
  const pattern = direction ? new RegExp(`<polygon points="([^"]+)"[^>]*data-arrow="${direction}"`) : /<polygon points="([^"]+)"/;
  const match = body.match(pattern);
  assert.ok(match, `missing polygon${direction ? ` ${direction}` : ''}`);
  return match[1].split(' ').map((pair) => {
    const [x, y] = pair.split(',').map(Number);
    return { x, y };
  });
}

function partFor(type) {
  const definitions = {
    npn: { ref: 'Q1', pins: { B: 'BASE', C: 'COLLECTOR', E: 'EMITTER' } },
    pnp: { ref: 'Q2', pins: { B: 'BASE', C: 'COLLECTOR', E: 'EMITTER' } },
    diode: { ref: 'D1', pins: { a: 'ANODE', k: 'CATHODE' } },
    capacitor_polar: { ref: 'C1', pins: { '+': 'POSITIVE', '-': 'NEGATIVE' } },
    resistor: { ref: 'R1', pins: { a: 'LEFT', b: 'RIGHT' } },
  };
  const definition = definitions[type];
  return { ref: definition.ref, type, value: { text: type }, pins: definition.pins };
}

function fixedPart(ref, type, pins, properties) {
  return { ref, type, value: { text: type }, pins, ...(properties ? { properties } : {}) };
}

const geometryParts = [
  partFor('npn'), partFor('pnp'), partFor('diode'), partFor('capacitor_polar'), partFor('resistor'),
  fixedPart('R2', 'resistor', { a: 'A', b: 'B' }),
  fixedPart('C2', 'capacitor', { a: 'A', b: 'B' }),
  fixedPart('L1', 'inductor', { a: 'A', b: 'B' }),
  fixedPart('D2', 'led', { a: 'A', k: 'K' }), fixedPart('D3', 'zener', { a: 'A', k: 'K' }),
  fixedPart('V1', 'battery', { p: 'P', n: 'N' }), fixedPart('V2', 'dc_source', { p: 'P', n: 'N' }),
  fixedPart('V3', 'ac_source', { p: 'P', n: 'N' }), fixedPart('I1', 'current_source', { p: 'P', n: 'N' }),
  fixedPart('MIC1', 'microphone', { a: 'A', b: 'B' }), fixedPart('S1', 'switch', { a: 'A', b: 'B' }),
  fixedPart('F1', 'fuse', { a: 'A', b: 'B' }), fixedPart('SPK1', 'speaker', { a: 'A', b: 'B' }),
  fixedPart('Q3', 'nmos', { G: 'G', D: 'D', S: 'S' }), fixedPart('Q4', 'pmos', { G: 'G', D: 'D', S: 'S' }),
  fixedPart('J1', 'jfet', { G: 'G', D: 'D', S: 'S' }),
  fixedPart('U1', 'opamp', { 'in+': 'P', 'in-': 'N', out: 'O', VCC: 'V', VEE: 'E' }),
  fixedPart('T1', 'transformer', { p1: 'P1', p2: 'P2', s1: 'S1', s2: 'S2' }),
  fixedPart('T2', 'transformer_ct', { p1: 'P1', p2: 'P2', CT: 'CT', s1: 'S1', s2: 'S2' }),
  fixedPart('K1', 'relay', { 'coil+': 'CP', 'coil-': 'CN', sw1: 'S1', sw2: 'S2' }),
  fixedPart('R3', 'potentiometer', { a: 'A', b: 'B', w: 'W' }),
  fixedPart('D4', 'bridge', { ac1: 'A1', ac2: 'A2', '+': 'P', '-': 'N' }),
  fixedPart('TP1', 'testpoint', { 1: 'P' }),
  fixedPart('J1', 'port', { 1: 'GND' }, { symbol: 'ground' }),
  fixedPart('J2', 'port', { 1: 'VCC' }, { symbol: 'supply' }),
  fixedPart('U2', 'ic', { 1: 'A', 2: 'B' }, { pinout: ['1', '2'] }),
  fixedPart('U3', 'ic_unit', { 1: 'A', 2: 'B' }, { pinout: ['1', '2'], unit: 'A' }),
  fixedPart('J3', 'connector', { 1: 'A', 2: 'B' }, { pinout: ['1', '2'] }),
];

function itemFor(part, rotation, mirrorMode) {
  return { ref: part.ref, type: part.type, x: 100, y: 120, rotation, mirror: mirrorMode, part };
}

const rotations = [0, 45, 90, 180, 270, 360, -90];
const mirrors = [false, true, 'x', 'horizontal', 'y', 'vertical', 'both'];

test('[W2] NPN arrows point out and PNP arrows point in through rotations and mirrors', () => {
  const base = { x: 0, y: 20 }, emitter = { x: 45, y: 45 };
  for (const [type, direction] of [['npn', 'away'], ['pnp', 'toward']]) {
    const part = partFor(type);
    for (const rotation of rotations) for (const mirrorMode of mirrors) {
      const item = itemFor(part, rotation, mirrorMode);
      const { transform, body } = artwork(renderPart(part, item, { parts: [part] }));
      const points = polygonPoints(body, direction).map((point) => transformPoint(point, transform));
      const basePoint = transformPoint(base, transform), emitterPoint = transformPoint(emitter, transform);
      const axis = sub(emitterPoint, basePoint), axisLength = Math.hypot(axis.x, axis.y);
      axis.x /= axisLength; axis.y /= axisLength;
      const projection = (point) => dot(sub(point, basePoint), axis);
      const tip = points.reduce((selected, point) => direction === 'away' ? (projection(point) > projection(selected) ? point : selected) : (projection(point) < projection(selected) ? point : selected));
      const center = centroid(points);
      assert.ok(direction === 'away' ? projection(tip) > projection(center) : projection(tip) < projection(center), `${type} arrow tip at rotation ${rotation}, mirror ${mirrorMode}`);
      close(cross(axis, sub(tip, basePoint)), 0, 1e-6);
      for (const point of points) assert.ok(Math.abs(cross(axis, sub(point, basePoint))) <= 8.01, `${type} arrow left emitter branch`);
    }
  }
});

test('[W2] diode triangle points from anode to cathode through rotations and mirrors', () => {
  const part = partFor('diode');
  for (const rotation of rotations) for (const mirrorMode of mirrors) {
    const item = itemFor(part, rotation, mirrorMode);
    const { transform, body } = artwork(renderPart(part, item, { parts: [part] }));
    const localPoints = polygonPoints(body);
    const tipLocal = localPoints.reduce((selected, point) => point.x > selected.x ? point : selected);
    const baseLocal = centroid(localPoints.filter((point) => point !== tipLocal));
    const bar = [...body.matchAll(/<line\b([^>]*)\/>/g)].map((match) => attributes(match[1])).find((item) => item.class === 'symbol' && item.x1 === item.x2 && Number(item.x1) === 15);
    assert.ok(bar, 'missing cathode bar');
    const barLocal = { x: Number(bar.x1), y: (Number(bar.y1) + Number(bar.y2)) / 2 };
    const tip = transformPoint(tipLocal, transform), barPoint = transformPoint(barLocal, transform), basePoint = transformPoint(baseLocal, transform);
    close(distance(tip, barPoint), 0, 1e-6);
    const anode = pinPosition(item, 'a'), cathode = pinPosition(item, 'k');
    assert.ok(dot(sub(cathode, anode), sub(tip, basePoint)) > 0, `diode direction at rotation ${rotation}, mirror ${mirrorMode}`);
  }
});

test('[W2] polarized capacitor plus remains beside the positive pin and is not mirrored', () => {
  const part = partFor('capacitor_polar');
  for (const rotation of rotations) for (const mirrorMode of mirrors) {
    const item = itemFor(part, rotation, mirrorMode);
    const { transform, body } = artwork(renderPart(part, item, { parts: [part] }));
    const tag = body.match(/<text\b([^>]*)>\+<\/text>/);
    assert.ok(tag, 'missing capacitor plus mark');
    const attrs = attributes(tag[1]);
    const local = { x: Number(attrs.x), y: Number(attrs.y) };
    const finalPoint = transformPoint(transformPoint(local, attrs.transform || ''), transform);
    const positive = pinPosition(item, '+'), negative = pinPosition(item, '-');
    assert.ok(distance(finalPoint, positive) < distance(finalPoint, negative), `plus mark at rotation ${rotation}, mirror ${mirrorMode}`);
    const outerScale = transform.match(/scale\(([-+\d.eE]+) ([-+\d.eE]+)\)/), innerScale = (attrs.transform || '').match(/scale\(([-+\d.eE]+) ([-+\d.eE]+)\)/);
    if (outerScale && innerScale) {
      assert.ok(Number(outerScale[1]) * Number(innerScale[1]) > 0 && Number(outerScale[2]) * Number(innerScale[2]) > 0, 'plus glyph was mirrored');
    }
  }
});

test('[W2] all fixed symbol families keep pin and artwork coordinates together through rotations and mirrors', () => {
  for (const part of geometryParts) {
    for (const rotation of rotations) for (const mirrorMode of mirrors) {
      const item = itemFor(part, rotation, mirrorMode);
      const { transform } = artwork(renderPart(part, item, { parts: [part] }));
      for (const pin of Object.keys(part.pins)) {
        const local = localPins(part.type, part)[pin], expected = expectedPoint(local, item), actual = pinPosition(item, pin);
        close(actual.x, expected.x); close(actual.y, expected.y);
        const rendered = transformPoint(local, transform);
        close(rendered.x, actual.x); close(rendered.y, actual.y);
      }
    }
  }
});

test('[W2] pinned catalog artwork survives rotations and mirrors', () => {
  const variants = catalogVariants();
  assert.equal(variants.length, 445);
  for (const variant of variants) {
    const part = {
      ref: 'X1', type: 'library_symbol', value: { text: 'catalog test' },
      pins: Object.fromEntries(variant.ports.map((port, index) => [`p${index + 1}`, `N${index + 1}`])),
      properties: {
        symbol_variant: variant.name,
        pinout: variant.ports.map((port, index) => ({ name: `p${index + 1}`, port: port.labels[0] })),
      },
      provenance: 'W2 geometry test',
    };
    for (const rotation of [0, 45, 90, 180, 270]) for (const mirrorMode of [false, 'x', 'y', 'both']) {
      const svg = renderPart(part, itemFor(part, rotation, mirrorMode), { parts: [part] });
      assert.doesNotMatch(svg, /NaN|undefined|Infinity/, `${variant.name} ${rotation} ${mirrorMode}`);
      assert.match(svg, new RegExp(`data-symbol-variant="${variant.name}"`), variant.name);
    }
  }
});

test('[W2] invalid rotation and mirror transforms fail closed', () => {
  const report = validateCircuit(structuredClone(getExample('divider').circuit));
  const layout = makeLayout(report.circuit);
  for (const [field, value] of [['mirror', 'diagonal'], ['rotation', 'not-a-number']]) {
    const invalid = { ...layout, placements: layout.placements.map((item, index) => index === 0 ? { ...item, [field]: value } : item) };
    assert.ok(validateLayout(report.circuit, invalid).some((error) => error.rule === 'LAY-012'));
    assert.throws(() => renderSchematic(report.circuit, invalid), /invalid layout/);
  }
  const mirroredWithoutRoutes = { ...layout, placements: layout.placements.map((item, index) => index === 0 ? { ...item, mirror: 'x' } : item) };
  assert.ok(validateLayout(report.circuit, mirroredWithoutRoutes).length > 0);
  assert.throws(() => renderSchematic(report.circuit, mirroredWithoutRoutes), /invalid layout/);
});
