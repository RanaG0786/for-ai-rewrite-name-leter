import { PART_TYPES } from './model.js';

const TWO_TERMINAL = new Set(['resistor', 'capacitor', 'capacitor_polar', 'inductor', 'diode', 'led', 'zener', 'battery', 'dc_source', 'ac_source', 'switch', 'fuse', 'speaker']);

export function localPins(type) {
  if (type === 'capacitor_polar') return { '+': { x: 60, y: 0 }, '-': { x: -60, y: 0 } };
  if (TWO_TERMINAL.has(type)) {
    const [first, second] = PART_TYPES[type].pins;
    return { [first]: { x: -60, y: 0 }, [second]: { x: 60, y: 0 } };
  }
  if (type === 'potentiometer') return { a: { x: -60, y: 0 }, b: { x: 60, y: 0 }, w: { x: 0, y: -45 } };
  if (['npn', 'pnp', 'nmos', 'pmos'].includes(type)) {
    const [first, second, third] = PART_TYPES[type].pins;
    return { [first]: { x: -60, y: 0 }, [second]: { x: 45, y: -60 }, [third]: { x: 45, y: 60 } };
  }
  if (type === 'opamp') return { 'in+': { x: -75, y: 30 }, 'in-': { x: -75, y: -30 }, out: { x: 75, y: 0 }, VCC: { x: 0, y: -65 }, VEE: { x: 0, y: 65 } };
  if (type === 'transformer' || type === 'transformer_ct') {
    const pins = PART_TYPES[type].pins;
    const result = { p1: { x: -65, y: -30 }, p2: { x: -65, y: 30 }, s1: { x: 65, y: -30 }, s2: { x: 65, y: 30 } };
    if (pins.includes('CT')) result.CT = { x: 0, y: 65 };
    return result;
  }
  if (type === 'relay') return { 'coil+': { x: -65, y: -30 }, 'coil-': { x: -65, y: 30 }, sw1: { x: 65, y: -30 }, sw2: { x: 65, y: 30 } };
  return { 1: { x: -60, y: 0 } };
}

export function rotatePoint(point, rotation = 0) {
  const angle = ((rotation % 360) + 360) % 360;
  if (angle === 90) return { x: -point.y, y: point.x };
  if (angle === 180) return { x: -point.x, y: -point.y };
  if (angle === 270) return { x: point.y, y: -point.x };
  return { x: point.x, y: point.y };
}

export function pinPosition(placement, pin) {
  const local = localPins(placement.type)[pin];
  if (!local) return null;
  const rotated = rotatePoint(local, placement.rotation || 0);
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
    wire(sourcePositive, [{ x: 140, y: 120 }, { x: 340, y: 120 }]),
    wire(outputNet, [{ x: 460, y: 120 }, { x: 650, y: 120 }]),
  ];
  const grounds = [ground(circuit, source.ref, 'n', 140, 240), ground(circuit, capacitor.ref, otherPin(capacitor, capacitorInput), 650, 240)];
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
  const wires = [wire(supply, [{ x: 140, y: 120 }, { x: 430, y: 120 }]), wire(middle, [{ x: 430, y: 240 }, { x: 430, y: 300 }])];
  const grounds = [ground(circuit, source.ref, 'n', 140, 240), ground(circuit, lower.ref, otherPin(lower, lowerInput), 430, 420)];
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
  const wires = [];
  const grounds = [ground(circuit, source.ref, 'n', 140, 240)];
  chain.forEach((item, index) => {
    const x = 400 + index * 280;
    const leftNet = item.inputNet;
    const rightNet = item.outputNet;
    const rotation = orientForNets(item.part, leftNet, rightNet, circuit);
    placements.push(placement(item.part, x, 120, rotation));
    const previousX = index === 0 ? 140 : 400 + (index - 1) * 280 + 60;
    const thisLeft = x - 60;
    wires.push(wire(leftNet, [{ x: previousX, y: 120 }, { x: thisLeft, y: 120 }]));
    if (index === chain.length - 1) {
      const endX = x + 60;
      wires.push(wire(rightNet, [{ x: endX, y: 120 }, { x: endX, y: 180 }]));
      grounds.push(ground(circuit, item.part.ref, item.outputPin, endX, 180));
    }
  });
  const width = Math.max(590, 400 + (chain.length - 1) * 280 + 180);
  return { mode: 'series', width, height: 350, placements, wires, grounds };
}

function labeledLayout(circuit, parts) {
  const columns = Math.min(3, Math.max(1, parts.length));
  const placements = parts.map((part, index) => placement(part, 190 + (index % columns) * 330, 170 + Math.floor(index / columns) * 290, 0));
  const rows = Math.ceil(parts.length / columns);
  return { mode: 'labeled-pin', width: Math.max(650, columns * 330 + 100), height: Math.max(360, rows * 290 + 100), placements, wires: [], grounds: [] };
}

export function makeLayout(circuit) {
  const parts = circuit.parts;
  const candidates = [tryRc(circuit, parts), tryDivider(circuit, parts), trySeries(circuit, parts)].filter(Boolean);
  // A recognized topology is not enough: only use it if every pin is landed.
  // Otherwise retain the explicit labeled-pin fallback instead of drawing false wires.
  return candidates.find((candidate) => validateLayout(circuit, candidate).length === 0) || labeledLayout(circuit, parts);
}

function pointKey(point) { return `${point.x},${point.y}`; }
function samePoint(a, b) { return Math.abs(a.x - b.x) < 0.001 && Math.abs(a.y - b.y) < 0.001; }

export function validateLayout(circuit, layout) {
  const errors = [];
  const placements = new Map(layout.placements.map((item) => [item.ref, item]));
  const pinPoints = new Map();
  for (const item of layout.placements) {
    for (const pin of PART_TYPES[item.type]?.pins || []) {
      const point = pinPosition(item, pin);
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) errors.push({ rule: 'LAY-001', message: `Cannot locate ${item.ref}.${pin}.`, where: `${item.ref}.${pin}` });
      else pinPoints.set(`${item.ref}.${pin}`, point);
    }
  }
  const adjacency = new Map();
  const connect = (a, b) => {
    const ka = pointKey(a), kb = pointKey(b);
    if (!adjacency.has(ka)) adjacency.set(ka, new Set());
    if (!adjacency.has(kb)) adjacency.set(kb, new Set());
    adjacency.get(ka).add(kb); adjacency.get(kb).add(ka);
  };
  for (const item of layout.wires) {
    for (let i = 0; i < item.points.length; i++) {
      const point = item.points[i];
      if (i > 0) {
        const previous = item.points[i - 1];
        if (previous.x !== point.x && previous.y !== point.y) errors.push({ rule: 'LAY-002', message: `Non-orthogonal wire on ${item.net}.`, where: item.net });
        connect(previous, point);
      }
    }
  }
  const groundPoints = new Set(layout.grounds.map((item) => pointKey({ x: item.x, y: item.y })));
  for (const [endpoint, point] of pinPoints) {
    const [ref, pin] = endpoint.split('.');
    const part = circuit.parts.find((candidate) => candidate.ref === ref);
    const net = part?.pins?.[pin];
    if (layout.mode === 'labeled-pin') continue;
    if (net === circuit.ground && groundPoints.has(pointKey(point))) continue;
    if (!adjacency.has(pointKey(point))) errors.push({ rule: 'LAY-003', message: `Pin ${endpoint} is not landed on a wire or ground symbol.`, where: endpoint });
  }
  if (layout.mode !== 'labeled-pin') {
    const nets = new Map();
    for (const part of circuit.parts) for (const [pin, net] of Object.entries(part.pins)) {
      if (!nets.has(net)) nets.set(net, []);
      nets.get(net).push({ endpoint: `${part.ref}.${pin}`, point: pinPoints.get(`${part.ref}.${pin}`) });
    }
    for (const [net, endpoints] of nets) {
      if (net === circuit.ground) continue;
      const start = pointKey(endpoints[0].point);
      const visited = new Set([start]); const queue = [start];
      while (queue.length) { const current = queue.shift(); for (const next of adjacency.get(current) || []) if (!visited.has(next)) { visited.add(next); queue.push(next); } }
      for (const endpoint of endpoints) if (!visited.has(pointKey(endpoint.point))) errors.push({ rule: 'LAY-004', message: `Net ${net} is not fully connected in the drawing.`, where: endpoint.endpoint });
    }
  }
  return errors;
}
