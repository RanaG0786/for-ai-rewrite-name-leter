import { PART_TYPES, partPinNames, pinoutEntries } from './model.js';
import { libraryLocalPins, variantForPart } from './tscircuit.js';
import { analyzeWireLayout, wireKey, WIRE_EPSILON } from './wire-semantics.js';
import { generalLayout } from './general-router.js';

const TWO_TERMINAL = new Set(['resistor', 'capacitor', 'capacitor_polar', 'inductor', 'diode', 'led', 'zener', 'battery', 'dc_source', 'ac_source', 'switch', 'fuse', 'speaker']);
const LOCAL_TWO_TERMINAL = new Set([...TWO_TERMINAL, 'current_source', 'microphone']);

// Shared geometry for user-defined IC and connector boxes. The pin names come
// from the supplied pin table; their positions are generated, not guessed.
export function boxGeometry(part) {
  const entries = pinoutEntries(part) || [];
  const leftCount = Math.ceil(entries.length / 2);
  const rightCount = Math.floor(entries.length / 2);
  const rows = Math.max(1, leftCount, rightCount);
  const width = 120;
  const height = Math.max(80, rows * 28 + 20);
  const pins = {}, edges = {};
  const place = (sideEntries, side) => {
    const externalX = side === 'left' ? -width / 2 - 20 : width / 2 + 20;
    const edgeX = side === 'left' ? -width / 2 : width / 2;
    sideEntries.forEach((entry, index) => {
      const y = (index - (sideEntries.length - 1) / 2) * 28;
      pins[entry.name] = { x: externalX, y };
      edges[entry.name] = { x: edgeX, y };
    });
  };
  place(entries.slice(0, leftCount), 'left');
  place(entries.slice(leftCount), 'right');
  return { width, height, entries, pins, edges };
}

export function localPins(type, part = null) {
  if (!PART_TYPES[type]) return {};
  const variant = part ? variantForPart(part) : null;
  if (variant) return libraryLocalPins(part, variant);
  if (PART_TYPES[type].dynamicPins) return boxGeometry(part || { type }).pins;
  if (type === 'capacitor_polar') return { '+': { x: 60, y: 0 }, '-': { x: -60, y: 0 } };
  if (LOCAL_TWO_TERMINAL.has(type)) {
    const [first, second] = PART_TYPES[type].pins;
    return { [first]: { x: -60, y: 0 }, [second]: { x: 60, y: 0 } };
  }
  if (type === 'bridge') return { ac1: { x: -75, y: 0 }, ac2: { x: 0, y: -75 }, '+': { x: 75, y: 0 }, '-': { x: 0, y: 75 } };
  if (type === 'potentiometer') return { a: { x: -60, y: 0 }, b: { x: 60, y: 0 }, w: { x: 0, y: -45 } };
  if (['npn', 'pnp', 'nmos', 'pmos', 'jfet'].includes(type)) {
    const [first, second, third] = PART_TYPES[type].pins;
    return { [first]: { x: -60, y: 0 }, [second]: { x: 45, y: -60 }, [third]: { x: 45, y: 60 } };
  }
  if (type === 'opamp') return { 'in+': { x: -75, y: 30 }, 'in-': { x: -75, y: -30 }, out: { x: 75, y: 0 }, VCC: { x: 0, y: -65 }, VEE: { x: 0, y: 65 } };
  if (type === 'transformer' || type === 'transformer_ct') {
    const pins = partPinNames(part || { type }, { includeOptional: true });
    const result = { p1: { x: -65, y: -30 }, p2: { x: -65, y: 30 }, s1: { x: 65, y: -30 }, s2: { x: 65, y: 30 } };
    if (pins.includes('CT')) result.CT = { x: 0, y: 65 };
    return result;
  }
  if (type === 'relay') return { 'coil+': { x: -65, y: -30 }, 'coil-': { x: -65, y: 30 }, sw1: { x: 65, y: -30 }, sw2: { x: 65, y: 30 } };
  if (type === 'port' || type === 'testpoint') return { 1: { x: -60, y: 0 } };
  return {};
}

export function mirrorScale(mirror = false) {
  if (mirror === undefined || mirror === null || mirror === false) return { x: 1, y: 1 };
  if (mirror === true || mirror === 'x' || mirror === 'horizontal') return { x: -1, y: 1 };
  if (mirror === 'y' || mirror === 'vertical') return { x: 1, y: -1 };
  if (mirror === 'both') return { x: -1, y: -1 };
  return null;
}

export function mirrorPoint(point, mirror = false) {
  const scale = mirrorScale(mirror);
  return scale ? { x: point.x * scale.x, y: point.y * scale.y } : { x: NaN, y: NaN };
}

export function rotatePoint(point, rotation = 0) {
  const numeric = Number(rotation);
  if (!Number.isFinite(numeric)) return { x: NaN, y: NaN };
  const angle = ((numeric % 360) + 360) % 360;
  if (angle === 90) return { x: -point.y, y: point.x };
  if (angle === 180) return { x: -point.x, y: -point.y };
  if (angle === 270) return { x: point.y, y: -point.x };
  if (angle === 0) return { x: point.x, y: point.y };
  const radians = angle * Math.PI / 180;
  const cosine = Math.cos(radians), sine = Math.sin(radians);
  return { x: point.x * cosine - point.y * sine, y: point.x * sine + point.y * cosine };
}

export function pinPosition(placement, pin) {
  const local = localPins(placement.type, placement.part)[pin];
  if (!local) return null;
  const rotated = rotatePoint(mirrorPoint(local, placement.mirror), placement.rotation ?? 0);
  if (!Number.isFinite(rotated.x) || !Number.isFinite(rotated.y)) return null;
  return { x: placement.x + rotated.x, y: placement.y + rotated.y };
}

function placement(part, x, y, rotation = 0) {
  return { ref: part.ref, type: part.type, x, y, rotation, part };
}

function netOf(part, pin) { return part.pins?.[pin]; }
function isGround(circuit, net) { return net === circuit.ground; }
function otherPin(part, pin) { return PART_TYPES[part.type].pins.find((candidate) => candidate !== pin); }
function sourcePart(parts) { return parts.find((part) => ['battery', 'dc_source', 'ac_source'].includes(part.type)); }

function wire(net, points) { return { net, points }; }
function ground(circuit, ref, pin, x, y) { return { net: circuit.ground, ref, pin, x, y }; }

function pinPoint(placements, part, pin) {
  const item = placements.find((candidate) => candidate.ref === part.ref);
  return item ? pinPosition({ ...item, part }, pin) : null;
}

function orthogonalPoints(a, b) {
  if (a.x === b.x || a.y === b.y) return [a, b];
  return [a, { x: b.x, y: a.y }, b];
}

function route(placements, fromPart, fromPin, toPart, toPin) {
  const a = pinPoint(placements, fromPart, fromPin), b = pinPoint(placements, toPart, toPin);
  if (!a || !b) return null;
  return wire(netOf(fromPart, fromPin), orthogonalPoints(a, b));
}

function groundAt(placements, circuit, part, pin) {
  const point = pinPoint(placements, part, pin);
  return point ? ground(circuit, part.ref, pin, point.x, point.y) : null;
}

function orientForNets(part, leftNet, rightNet, circuit) {
  const [first, second] = PART_TYPES[part.type].pins;
  if (isGround(circuit, leftNet) && !isGround(circuit, rightNet)) return 180;
  if (netOf(part, first) === leftNet && netOf(part, second) === rightNet) return 0;
  if (netOf(part, second) === leftNet && netOf(part, first) === rightNet) return 180;
  return 0;
}

function tryRc(circuit, parts) {
  if (parts.length !== 3) return null;
  const source = sourcePart(parts);
  const resistor = parts.find((part) => part.type === 'resistor');
  const capacitor = parts.find((part) => part.type === 'capacitor');
  if (!source || !resistor || !capacitor) return null;
  const sourcePositive = netOf(source, 'p');
  const resistorInput = PART_TYPES.resistor.pins.find((pin) => netOf(resistor, pin) === sourcePositive);
  if (!resistorInput) return null;
  const resistorOutput = otherPin(resistor, resistorInput);
  const outputNet = netOf(resistor, resistorOutput);
  const capacitorInput = PART_TYPES.capacitor.pins.find((pin) => netOf(capacitor, pin) === outputNet);
  if (!capacitorInput || capacitorInput !== 'a' || resistorInput !== 'a' || !isGround(circuit, netOf(capacitor, otherPin(capacitor, capacitorInput))) || !isGround(circuit, netOf(source, 'n'))) return null;
  const placements = [
    placement(source, 140, 180, 90), placement(resistor, 400, 120, 0), placement(capacitor, 650, 180, 90),
  ];
  const wires = [
    route(placements, source, 'p', resistor, resistorInput),
    route(placements, resistor, resistorOutput, capacitor, capacitorInput),
  ];
  const grounds = [groundAt(placements, circuit, source, 'n'), groundAt(placements, circuit, capacitor, otherPin(capacitor, capacitorInput))];
  if (wires.some((item) => !item) || grounds.some((item) => !item)) return null;
  return { mode: 'rc', width: 790, height: 410, placements, wires, grounds };
}

function tryDivider(circuit, parts) {
  if (parts.length !== 3) return null;
  const source = sourcePart(parts);
  const resistors = parts.filter((part) => part.type === 'resistor');
  if (!source || resistors.length !== 2 || !isGround(circuit, netOf(source, 'n'))) return null;
  const supply = netOf(source, 'p');
  const upper = resistors.find((part) => PART_TYPES.resistor.pins.some((pin) => netOf(part, pin) === supply));
  if (!upper) return null;
  const upperInput = PART_TYPES.resistor.pins.find((pin) => netOf(upper, pin) === supply);
  if (upperInput !== 'a') return null;
  const middle = netOf(upper, otherPin(upper, upperInput));
  const lower = resistors.find((part) => part !== upper && PART_TYPES.resistor.pins.some((pin) => netOf(part, pin) === middle));
  if (!lower) return null;
  const lowerInput = PART_TYPES.resistor.pins.find((pin) => netOf(lower, pin) === middle);
  if (lowerInput !== 'a' || !isGround(circuit, netOf(lower, otherPin(lower, lowerInput)))) return null;
  const placements = [placement(source, 140, 180, 90), placement(upper, 430, 180, 90), placement(lower, 430, 360, 90)];
  const wires = [
    route(placements, source, 'p', upper, upperInput),
    route(placements, upper, otherPin(upper, upperInput), lower, lowerInput),
  ];
  const grounds = [groundAt(placements, circuit, source, 'n'), groundAt(placements, circuit, lower, otherPin(lower, lowerInput))];
  if (wires.some((item) => !item) || grounds.some((item) => !item)) return null;
  return { mode: 'divider', width: 590, height: 525, placements, wires, grounds };
}

function trySeries(circuit, parts) {
  const source = sourcePart(parts);
  if (!source || parts.length < 3 || !isGround(circuit, netOf(source, 'n'))) return null;
  const chain = [];
  const used = new Set([source.ref]);
  let currentNet = netOf(source, 'p');
  while (currentNet && !isGround(circuit, currentNet)) {
    const next = parts.find((part) => !used.has(part.ref) && TWO_TERMINAL.has(part.type) && PART_TYPES[part.type].pins.some((pin) => netOf(part, pin) === currentNet));
    if (!next) return null;
    const inputPin = PART_TYPES[next.type].pins.find((pin) => netOf(next, pin) === currentNet);
    const outputPin = otherPin(next, inputPin);
    if (inputPin !== PART_TYPES[next.type].pins[0] || outputPin !== PART_TYPES[next.type].pins[1]) return null;
    chain.push({ part: next, inputPin, outputPin, inputNet: currentNet, outputNet: netOf(next, outputPin) });
    used.add(next.ref); currentNet = netOf(next, outputPin);
  }
  if (!isGround(circuit, currentNet) || used.size !== parts.length) return null;
  const placements = [placement(source, 140, 180, 90)];
  chain.forEach((item, index) => {
    const rotation = orientForNets(item.part, item.inputNet, item.outputNet, circuit);
    placements.push(placement(item.part, 400 + index * 280, 120, rotation));
  });
  const wires = [], grounds = [groundAt(placements, circuit, source, 'n')];
  let previous = { part: source, pin: 'p' }, valid = Boolean(grounds[0]);
  chain.forEach((item, index) => {
    const connection = route(placements, previous.part, previous.pin, item.part, item.inputPin);
    if (connection) wires.push(connection); else valid = false;
    if (index === chain.length - 1) {
      const output = pinPoint(placements, item.part, item.outputPin);
      if (output) {
        const target = { x: output.x, y: output.y + 60 };
        wires.push(wire(item.outputNet, [output, target]));
        grounds.push(ground(circuit, item.part.ref, item.outputPin, target.x, target.y));
      } else valid = false;
    }
    previous = { part: item.part, pin: item.outputPin };
  });
  if (!valid) return null;
  const width = Math.max(590, 400 + (chain.length - 1) * 280 + 180);
  return { mode: 'series', width, height: 350, placements, wires, grounds };
}

function labeledLayout(circuit, parts) {
  const columns = Math.min(3, Math.max(1, parts.length));
  const placements = parts.map((part, index) => placement(part, 190 + (index % columns) * 330, 170 + Math.floor(index / columns) * 290, 0));
  const rows = Math.ceil(parts.length / columns);
  return { mode: 'labeled-pin', width: Math.max(650, columns * 330 + 100), height: Math.max(360, rows * 290 + 100), placements, wires: [], grounds: [] };
}

function routerCompatible(part) {
  const variant = variantForPart(part);
  if (!variant) return true;
  const pins = PART_TYPES[part.type]?.pins || [];
  if (pins.length !== 2) return false;
  const local = libraryLocalPins(part, variant);
  const a = local[pins[0]], b = local[pins[1]];
  if (!a || !b || !(a.x < 0 && b.x > 0)) return false;
  // The existing candidates are horizontal left-to-right drawings. Reject
  // vertical, reversed, and same-edge terminal layouts rather than routing
  // them as though they had the old fixed geometry.
  return Math.abs(a.y - b.y) < 1 && Math.abs(a.y) <= Math.abs(a.x) + 0.001 && Math.abs(b.y) <= Math.abs(b.x) + 0.001;
}

export function makeLayout(circuit) {
  const parts = circuit.parts;
  const candidates = [tryRc(circuit, parts), tryDivider(circuit, parts), trySeries(circuit, parts)]
    .filter((candidate) => candidate && candidate.placements.every((item) => routerCompatible(item.part)));
  // A recognized topology is not enough: only use it if every pin is landed.
  // The general candidate is also validated before it can replace the fallback.
  const specialized = candidates.find((candidate) => validateLayout(circuit, candidate).length === 0);
  if (specialized) return specialized;
  const general = generalLayout(circuit, (item, pin) => pinPosition(item, pin), (candidate) => validateLayout(circuit, candidate));
  return general || labeledLayout(circuit, parts);
}

function pointKey(point) { return wireKey(point); }

export function layoutCoverageErrors(circuit, layout) {
  if (!layout || !Array.isArray(layout.placements)) {
    return [{ rule: 'LAY-005', message: 'Layout placements must be an array.', where: 'layout.placements' }];
  }
  const errors = [];
  const circuitRefs = new Set((circuit.parts || []).map((part) => part.ref));
  const placedRefs = new Set();
  layout.placements.forEach((item, index) => {
    const ref = item?.ref;
    if (typeof ref !== 'string' || !circuitRefs.has(ref)) {
      errors.push({ rule: 'LAY-005', message: `Layout placement ${index} does not name a circuit part.`, where: `layout.placements[${index}].ref` });
      return;
    }
    if (placedRefs.has(ref)) errors.push({ rule: 'LAY-006', message: `Circuit part ${ref} is placed more than once.`, where: `layout.placements[${index}].ref` });
    placedRefs.add(ref);
  });
  for (const part of circuit.parts || []) {
    if (!placedRefs.has(part.ref)) errors.push({ rule: 'LAY-007', message: `Circuit part ${part.ref} has no layout placement.`, where: 'layout.placements' });
  }
  return errors;
}

export function validateLayout(circuit, layout) {
  const coverageErrors = layoutCoverageErrors(circuit, layout);
  if (coverageErrors.length) return coverageErrors;
  const errors = [];
  if (!Array.isArray(layout.wires) || !Array.isArray(layout.grounds)) {
    return [...errors, { rule: 'LAY-008', message: 'Layout wires and grounds must be arrays.', where: 'layout' }];
  }
  if (layout.junctions !== undefined && !Array.isArray(layout.junctions)) {
    errors.push({ rule: 'LAY-013', message: 'Layout junctions must be an array of dot coordinates.', where: 'layout.junctions' });
  }
  for (const [index, item] of layout.placements.entries()) {
    if (!mirrorScale(item.mirror) || !Number.isFinite(Number(item.rotation ?? 0))) {
      errors.push({ rule: 'LAY-012', message: `Placement ${index} has an invalid rotation or mirror.`, where: `layout.placements[${index}]` });
    }
  }
  if (errors.length) return errors;

  const pinPoints = new Map(), pins = [];
  for (const item of layout.placements) {
    const part = circuit.parts.find((candidate) => candidate.ref === item.ref) || item.part;
    for (const pin of partPinNames(part)) {
      const endpoint = `${item.ref}.${pin}`;
      const point = pinPosition({ ...item, part }, pin);
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
        errors.push({ rule: 'LAY-001', message: `Cannot locate ${endpoint}.`, where: endpoint });
        continue;
      }
      pinPoints.set(endpoint, point);
      const net = part?.pins?.[pin];
      if (net !== undefined) pins.push({ endpoint, net, point });
    }
  }
  if (layout.mode === 'labeled-pin') {
    if (layout.wires.length || layout.grounds.length || layout.junctions?.length) {
      errors.push({ rule: 'LAY-008', message: 'Labeled-pin fallback must not contain inferred wires, grounds, or junction dots.', where: 'layout' });
    }
    return errors;
  }

  const knownNets = new Set([circuit.ground]);
  for (const part of circuit.parts) for (const net of Object.values(part.pins || {})) knownNets.add(net);
  for (const [index, item] of layout.wires.entries()) {
    if (!item || !Array.isArray(item.points) || item.points.length < 2) {
      errors.push({ rule: 'LAY-008', message: `Wire ${index} needs at least two points.`, where: `layout.wires[${index}]` });
      continue;
    }
    if (!knownNets.has(item.net)) errors.push({ rule: 'LAY-009', message: `Wire ${index} uses unknown net ${item.net}.`, where: `layout.wires[${index}].net` });
    for (let i = 0; i < item.points.length; i++) {
      const point = item.points[i];
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
        errors.push({ rule: 'LAY-008', message: `Wire ${index} has an invalid point.`, where: `layout.wires[${index}].points[${i}]` });
      }
    }
    for (let i = 1; i < item.points.length; i++) {
      const previous = item.points[i - 1], point = item.points[i];
      if (!previous || !point || !Number.isFinite(previous.x) || !Number.isFinite(previous.y) || !Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
      const dx = Math.abs(previous.x - point.x), dy = Math.abs(previous.y - point.y);
      if (dx <= WIRE_EPSILON && dy <= WIRE_EPSILON) {
        errors.push({ rule: 'LAY-008', message: `Wire ${index} has a zero-length segment.`, where: `layout.wires[${index}].points[${i}]` });
      } else if (dx > WIRE_EPSILON && dy > WIRE_EPSILON) {
        errors.push({ rule: 'LAY-002', message: `Non-orthogonal wire on ${item.net}.`, where: `layout.wires[${index}].points[${i}]` });
      }
    }
  }

  const groundPoints = new Set();
  for (const [index, item] of layout.grounds.entries()) {
    const part = item && circuit.parts.find((candidate) => candidate.ref === item.ref);
    if (!item || !part || item.net !== circuit.ground || part.pins?.[item.pin] !== circuit.ground || !Number.isFinite(item.x) || !Number.isFinite(item.y)) {
      errors.push({ rule: 'LAY-010', message: `Ground ${index} does not identify a pin on the declared ground net.`, where: `layout.grounds[${index}]` });
      continue;
    }
    groundPoints.add(pointKey(item));
  }
  // Do not build a graph from malformed geometry or unknown nets. The located
  // structural errors are the useful failure; no partial drawing is accepted.
  if (errors.length) return errors;

  const analysis = analyzeWireLayout(layout, pins, { groundNet: circuit.ground, groundPoints });
  errors.push(...analysis.errors);
  const nets = new Map();
  for (const part of circuit.parts) for (const [pin, net] of Object.entries(part.pins || {})) {
    const endpoint = `${part.ref}.${pin}`, point = pinPoints.get(endpoint);
    if (!point) continue;
    if (!nets.has(net)) nets.set(net, []);
    nets.get(net).push({ endpoint, point });
  }
  for (const [net, endpoints] of nets) {
    if (net === circuit.ground || endpoints.length < 2) continue;
    const landed = endpoints.filter((endpoint) => analysis.landed.has(endpoint.endpoint));
    if (landed.length < 2) continue;
    const first = landed[0];
    for (const endpoint of landed.slice(1)) {
      if (!analysis.connected(first.endpoint, endpoint.endpoint)) {
        errors.push({ rule: 'LAY-004', message: `Net ${net} is not fully connected in the drawing.`, where: endpoint.endpoint });
      }
    }
  }
  return errors;
}
