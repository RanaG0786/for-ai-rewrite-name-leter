import { partPinNames } from './model.js';
import { placementBody, pointInBody, segmentHitsBody, isSchematicMarker } from './part-geometry.js';

// A deliberately small, deterministic prototype router. It uses a 5 px grid,
// one placement per grid cell, and a shortest-path search for each net. It does
// not import the renderer or the independent SVG reader.
const GRID = 5;
const ROUTE_MARGIN = 120;
const MAX_PARTS = 40;
const MAX_GRID_NODES = 250_000;
const MAX_EXPANSIONS = 120_000;
const DIRECTIONS = [
  { dx: 1, dy: 0, direction: 1 },
  { dx: -1, dy: 0, direction: 2 },
  { dx: 0, dy: 1, direction: 3 },
  { dx: 0, dy: -1, direction: 4 },
];
const NO_DIRECTION = 0;

function ceilGrid(value) { return Math.ceil(value / GRID) * GRID; }
function floorGrid(value) { return Math.floor(value / GRID) * GRID; }
function aligned(value) { return Math.abs(value / GRID - Math.round(value / GRID)) <= 1e-6; }
function compareText(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

function placementExtents(parts, pinPosition) {
  const extents = [];
  for (const part of parts) {
    const item = { ref: part.ref, type: part.type, x: 0, y: 0, rotation: 0, part };
    const points = [];
    for (const pin of partPinNames(part)) {
      const point = pinPosition(item, pin);
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
      points.push(point);
    }
    extents.push({
      left: Math.max(0, ...points.map((point) => -point.x)),
      right: Math.max(0, ...points.map((point) => point.x)),
      top: Math.max(0, ...points.map((point) => -point.y)),
      bottom: Math.max(0, ...points.map((point) => point.y)),
    });
  }
  return extents;
}

function makePlacements(circuit, pinPosition) {
  const parts = circuit.parts;
  if (!Array.isArray(parts) || parts.length === 0 || parts.length > MAX_PARTS) return null;
  const extents = placementExtents(parts, pinPosition);
  if (!extents) return null;
  const maxLeft = Math.max(...extents.map((item) => item.left));
  const maxRight = Math.max(...extents.map((item) => item.right));
  const maxTop = Math.max(...extents.map((item) => item.top));
  const maxBottom = Math.max(...extents.map((item) => item.bottom));
  const cellWidth = ceilGrid(Math.max(360, maxLeft + maxRight + 160));
  const cellHeight = ceilGrid(Math.max(300, maxTop + maxBottom + 160));
  const columns = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(parts.length))));
  const rows = Math.ceil(parts.length / columns);
  const marginX = ceilGrid(Math.max(240, maxLeft + 100));
  const marginY = ceilGrid(Math.max(220, maxTop + 100));
  const placements = parts.map((part, index) => ({
    ref: part.ref,
    type: part.type,
    x: marginX + (index % columns) * cellWidth,
    y: marginY + Math.floor(index / columns) * cellHeight,
    rotation: 0,
    part,
  }));
  return {
    placements,
    width: Math.max(650, marginX + (columns - 1) * cellWidth + maxRight + 180),
    height: Math.max(420, marginY + (rows - 1) * cellHeight + maxBottom + 180),
  };
}

// Build an additional placement for signal-flow netlists. AC sources provide
// input ranks, DC sources define supply rails, and parts are grouped by graph
// distance. No reference designator or circuit-specific name is used here.
function signalRankedPlacements(circuit, pinPosition) {
  const parts = circuit.parts;
  const supplyRefs = new Set(), railNets = new Set([circuit.ground]);
  for (const part of parts) {
    if (!['battery', 'dc_source'].includes(part.type)) continue;
    supplyRefs.add(part.ref);
    for (const net of Object.values(part.pins || {})) {
      if (typeof net === 'string' && net !== circuit.ground) railNets.add(net);
    }
  }
  const signalNets = new Set();
  for (const part of parts) for (const net of Object.values(part.pins || {})) {
    if (typeof net === 'string' && !railNets.has(net)) signalNets.add(net);
  }
  const ranks = new Map(), queue = [];
  for (const part of parts) {
    if (part.type !== 'ac_source') continue;
    for (const net of Object.values(part.pins || {})) {
      if (typeof net === 'string' && !railNets.has(net) && !ranks.has(net)) {
        ranks.set(net, 0); queue.push(net);
      }
    }
  }
  if (!queue.length) return null;
  // Propagate ranks through parts, not through supply or ground rails.
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const net = queue[cursor], rank = ranks.get(net);
    for (const part of parts) {
      const pins = Object.entries(part.pins || {}).filter(([, candidate]) => typeof candidate === 'string' && !railNets.has(candidate));
      if (!pins.some(([, candidate]) => candidate === net)) continue;
      for (const [, candidate] of pins) {
        if (!ranks.has(candidate)) { ranks.set(candidate, rank + 1); queue.push(candidate); }
      }
    }
  }
  // An unranked signal net makes this candidate unsafe to use.
  if ([...signalNets].some((net) => !ranks.has(net))) return null;
  const infos = parts.map((part, index) => {
    const signalPins = Object.entries(part.pins || {}).filter(([, net]) => typeof net === 'string' && !railNets.has(net));
    const supply = supplyRefs.has(part.ref);
    if (!supply && signalPins.length === 0) return null;
    const rank = signalPins.length
      ? signalPins.reduce((sum, [, net]) => sum + ranks.get(net), 0) / signalPins.length
      : 0;
    return { part, index, rank, stage: Math.max(0, Math.round(rank)), supply };
  });
  if (infos.some((info) => !info)) return null;
  const groups = new Map();
  for (const info of infos) {
    if (!groups.has(info.stage)) groups.set(info.stage, []);
    groups.get(info.stage).push(info);
  }
  const stages = [...groups.keys()].sort((a, b) => a - b);
  if (stages.length > 6) return null;
  for (const group of groups.values()) {
    group.sort((a, b) => Number(a.supply) - Number(b.supply) || a.rank - b.rank || a.index - b.index);
  }
  const rows = Math.max(...[...groups.values()].map((group) => group.length));
  const extents = placementExtents(parts, pinPosition);
  if (!extents) return null;
  const maxLeft = Math.max(...extents.map((item) => item.left));
  const maxRight = Math.max(...extents.map((item) => item.right));
  const maxTop = Math.max(...extents.map((item) => item.top));
  const maxBottom = Math.max(...extents.map((item) => item.bottom));
  const cellWidth = ceilGrid(Math.max(360, maxLeft + maxRight + 160));
  const cellHeight = ceilGrid(Math.max(300, maxTop + maxBottom + 160));
  const marginX = ceilGrid(Math.max(240, maxLeft + 100));
  const marginY = ceilGrid(Math.max(220, maxTop + 100));
  const positions = new Map();
  stages.forEach((stage, column) => {
    groups.get(stage).forEach((info, row) => {
      positions.set(info.part.ref, { x: marginX + column * cellWidth, y: marginY + row * cellHeight });
    });
  });
  const placements = parts.map((part) => {
    const position = positions.get(part.ref);
    return { ref: part.ref, type: part.type, x: position.x, y: position.y, rotation: 0, part };
  });
  return {
    placements,
    width: Math.max(650, marginX + (stages.length - 1) * cellWidth + maxRight + 180),
    height: Math.max(420, marginY + (rows - 1) * cellHeight + maxBottom + 180),
  };
}

function horizontalRotation(part, leftNet, rightNet) {
  const pins = part.pins || {};
  if (pins.a === leftNet && pins.b === rightNet) return 0;
  if (pins.a === rightNet && pins.b === leftNet) return 180;
  return null;
}

function verticalRotation(part, topNet, bottomNet) {
  const pins = part.pins || {};
  if (pins.a === topNet && pins.b === bottomNet) return 90;
  if (pins.a === bottomNet && pins.b === topNet) return 270;
  return null;
}

// A role-based common-emitter arrangement: sources and shunt resistors are
// vertical, coupling capacitors are horizontal, and supply/ground buses are
// explicit routing guides. These are spacing guides, not reference-designator
// or circuit-specific placements. Unsupported topologies return null and use
// the ordinary grid/A* candidates instead.
function signalRailPlacements(circuit, pinPosition) {
  const parts = circuit.parts;
  if (!Array.isArray(parts) || parts.length === 0 || parts.length > MAX_PARTS) return null;
  const allowed = new Set(['dc_source', 'ac_source', 'npn', 'resistor', 'capacitor']);
  if (parts.some((part) => !allowed.has(part.type))) return null;
  const transistors = parts.filter((part) => part.type === 'npn');
  const dcSources = parts.filter((part) => part.type === 'dc_source');
  const acSources = parts.filter((part) => part.type === 'ac_source');
  if (transistors.length !== 1 || dcSources.length !== 1 || acSources.length !== 1) return null;
  const transistor = transistors[0], dc = dcSources[0], ac = acSources[0];
  const transistorPins = transistor.pins || {};
  const baseNet = transistorPins.B, collectorNet = transistorPins.C, emitterNet = transistorPins.E;
  if (![baseNet, collectorNet, emitterNet].every((net) => typeof net === 'string') || new Set([baseNet, collectorNet, emitterNet]).size !== 3) return null;
  const dcPins = dc.pins || {}, acPins = ac.pins || {};
  if (dcPins.n !== circuit.ground || acPins.n !== circuit.ground) return null;
  const supplyNet = dcPins.p, inputNet = acPins.p;
  if (typeof supplyNet !== 'string' || typeof inputNet !== 'string' || supplyNet === circuit.ground || inputNet === circuit.ground || supplyNet === inputNet) return null;
  if ([supplyNet, inputNet].some((net) => [baseNet, collectorNet, emitterNet].includes(net))) return null;

  const pair = (part, first, second) => {
    const pins = part.pins || {};
    return (pins.a === first && pins.b === second) || (pins.a === second && pins.b === first);
  };
  const resistors = parts.filter((part) => part.type === 'resistor');
  const capacitors = parts.filter((part) => part.type === 'capacitor');
  for (const part of [...resistors, ...capacitors]) {
    const pins = part.pins || {};
    if (typeof pins.a !== 'string' || typeof pins.b !== 'string' || pins.a === pins.b) return null;
  }

  let inputCapacitor = null, outputCapacitor = null, bypassCapacitor = null, outputNet = null;
  for (const capacitor of capacitors) {
    if (pair(capacitor, inputNet, baseNet)) {
      if (inputCapacitor) return null;
      inputCapacitor = capacitor;
      continue;
    }
    const pins = capacitor.pins || {};
    const other = pins.a === collectorNet ? pins.b : pins.b === collectorNet ? pins.a : null;
    if (other) {
      if (outputCapacitor || [circuit.ground, supplyNet, inputNet, baseNet, emitterNet].includes(other)) return null;
      outputCapacitor = capacitor;
      outputNet = other;
      continue;
    }
    if (pair(capacitor, emitterNet, circuit.ground)) {
      if (bypassCapacitor) return null;
      bypassCapacitor = capacitor;
      continue;
    }
    return null;
  }
  if (!inputCapacitor || !outputCapacitor || !outputNet) return null;

  const roles = new Map();
  for (const resistor of resistors) {
    let role = null;
    if (pair(resistor, supplyNet, baseNet)) role = 'supply-base';
    else if (pair(resistor, supplyNet, collectorNet)) role = 'supply-collector';
    else if (pair(resistor, baseNet, circuit.ground)) role = 'base-ground';
    else if (pair(resistor, emitterNet, circuit.ground)) role = 'emitter-ground';
    else if (pair(resistor, outputNet, circuit.ground)) role = 'output-ground';
    if (!role || roles.has(role)) return null;
    roles.set(role, resistor);
  }
  for (const role of ['supply-base', 'supply-collector', 'emitter-ground', 'output-ground']) {
    if (!roles.has(role)) return null;
  }

  // Spacing is expressed in the same 5 px coordinate system as the router.
  const dcX = 80, acX = 230, inputCapX = 400, biasX = 540;
  const transistorX = 710, baseY = 345, outputCapX = 1020, loadX = 1150;
  const collectorX = transistorX + 45, collectorY = baseY - 60;
  const emitterX = collectorX, emitterY = baseY + 60;
  const sourceY = baseY + 55, emitterBusY = emitterY + 10;
  const positions = new Map();
  const place = (part, x, y, rotation = 0) => positions.set(part.ref, { ref: part.ref, type: part.type, x, y, rotation, part });
  place(dc, dcX, sourceY, 90);
  place(ac, acX, sourceY, 90);
  place(transistor, transistorX, baseY);
  positions.get(transistor.ref).labelSide = 'right';
  const inputRotation = horizontalRotation(inputCapacitor, inputNet, baseNet);
  const outputRotation = horizontalRotation(outputCapacitor, collectorNet, outputNet);
  if (inputRotation === null || outputRotation === null) return null;
  place(inputCapacitor, inputCapX, baseY, inputRotation);
  place(outputCapacitor, outputCapX, collectorY, outputRotation);

  const placeVertical = (part, x, signalY, topNet, bottomNet, direction) => {
    const rotation = verticalRotation(part, topNet, bottomNet);
    if (rotation === null) return false;
    const y = direction === 'above' ? signalY - 70 : signalY + 70;
    place(part, x, y, rotation);
    return true;
  };
  if (!placeVertical(roles.get('supply-base'), biasX, baseY, supplyNet, baseNet, 'above')) return null;
  if (!placeVertical(roles.get('supply-collector'), collectorX, collectorY, supplyNet, collectorNet, 'above')) return null;
  if (!placeVertical(roles.get('emitter-ground'), emitterX, emitterY, emitterNet, circuit.ground, 'below')) return null;
  if (!placeVertical(roles.get('output-ground'), loadX, collectorY, outputNet, circuit.ground, 'below')) return null;
  if (roles.has('base-ground') && !placeVertical(roles.get('base-ground'), biasX, baseY, baseNet, circuit.ground, 'below')) return null;
  if (bypassCapacitor && !placeVertical(bypassCapacitor, 1025, emitterY, emitterNet, circuit.ground, 'below')) return null;

  const placements = parts.map((part) => positions.get(part.ref));
  if (placements.some((item) => !item)) return null;
  const pinPoints = [];
  for (const item of placements) for (const pin of partPinNames(item.part)) {
    const point = pinPosition(item, pin);
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
    pinPoints.push({ item, pin, net: item.part.pins?.[pin], point });
  }
  const supplyPins = pinPoints.filter((pin) => pin.net === supplyNet);
  const groundPins = pinPoints.filter((pin) => pin.net === circuit.ground);
  if (!supplyPins.length || !groundPins.length) return null;
  const supplyRailY = floorGrid(Math.min(...supplyPins.map((pin) => pin.point.y)) - 40);
  const groundRailY = ceilGrid(Math.max(...groundPins.map((pin) => pin.point.y)) + 40);
  const waypoints = [];
  const guide = (net, x, y) => waypoints.push({ net, point: { x, y } });
  guide(supplyNet, dcX, supplyRailY);
  for (const pin of supplyPins) guide(supplyNet, pin.point.x, supplyRailY);
  guide(inputNet, acX, baseY);
  guide(baseNet, biasX, baseY);
  guide(collectorNet, collectorX, collectorY);
  guide(emitterNet, emitterX, emitterBusY);
  guide(outputNet, loadX, collectorY);
  guide(circuit.ground, dcX, groundRailY);
  for (const pin of groundPins) guide(circuit.ground, pin.point.x, groundRailY);
  return {
    placements, waypoints, routeGround: true, preferred: true,
    groundSymbol: { x: dcX, y: groundRailY },
  };
}

function makeGrid(circuit, placements, pinPosition) {
  const pins = [];
  const pinNodes = new Map(), pinNets = new Map();
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const item of placements) {
    for (const pin of partPinNames(item.part)) {
      const point = pinPosition(item, pin);
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) || !aligned(point.x) || !aligned(point.y)) return null;
      const endpoint = `${item.ref}.${pin}`;
      const net = item.part.pins?.[pin];
      pins.push({ endpoint, ref: item.ref, pin, net, point });
      minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x);
      minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y);
    }
  }
  if (!pins.length) return null;
  const left = Math.max(0, floorGrid(minX - ROUTE_MARGIN));
  const right = ceilGrid(maxX + ROUTE_MARGIN);
  const top = Math.max(0, floorGrid(minY - ROUTE_MARGIN));
  const bottom = ceilGrid(maxY + ROUTE_MARGIN);
  const columns = Math.round((right - left) / GRID) + 1;
  const rows = Math.round((bottom - top) / GRID) + 1;
  if (columns < 2 || rows < 2 || columns * rows > MAX_GRID_NODES) return null;
  const nodeAt = (point) => {
    const x = Math.round((point.x - left) / GRID), y = Math.round((point.y - top) / GRID);
    return y * columns + x;
  };
  for (const pin of pins) {
    const node = nodeAt(pin.point);
    pin.endpointNode = node;
    if (pinNodes.has(node) && pinNodes.get(node) !== pin.endpoint) return null;
    pinNodes.set(node, pin.endpoint);
    if (!pinNets.has(node)) pinNets.set(node, new Set());
    pinNets.get(node).add(pin.net);
  }
  const grid = {
    left, top, right, bottom, columns, rows, pins, pinNodes, pinNets, nodeAt,
    bodies: [], blockedNodes: new Set(), blockedEdges: new Set(),
  };
  for (const item of placements) {
    if (isSchematicMarker(item.part)) continue;
    const body = placementBody(item.part, item);
    if (!body) return null;
    grid.bodies.push(body);
  }
  for (const body of grid.bodies) {
    const minColumn = Math.max(0, Math.floor((body.minX - left) / GRID) - 1);
    const maxColumn = Math.min(columns - 1, Math.ceil((body.maxX - left) / GRID) + 1);
    const minRow = Math.max(0, Math.floor((body.minY - top) / GRID) - 1);
    const maxRow = Math.min(rows - 1, Math.ceil((body.maxY - top) / GRID) + 1);
    for (let row = minRow; row <= maxRow; row++) for (let column = minColumn; column <= maxColumn; column++) {
      const node = row * columns + column, point = pointAt(grid, node);
      if (pointInBody(point, body)) grid.blockedNodes.add(node);
      if (column < columns - 1 && segmentHitsBody(point, pointAt(grid, node + 1), body)) grid.blockedEdges.add(edgeKey(node, node + 1));
      if (row < rows - 1 && segmentHitsBody(point, pointAt(grid, node + columns), body)) grid.blockedEdges.add(edgeKey(node, node + columns));
    }
  }
  // A pin buried inside artwork has no safe external landing. Reject the
  // candidate rather than routing a wire through the symbol to reach it.
  if (pins.some((pin) => grid.blockedNodes.has(pin.endpointNode))) return null;
  return grid;
}

function pointAt(grid, node) {
  return { x: grid.left + (node % grid.columns) * GRID, y: grid.top + Math.floor(node / grid.columns) * GRID };
}

function edgeKey(a, b) {
  const low = Math.min(a, b), high = Math.max(a, b);
  return low * 2 + (high - low === 1 ? 0 : 1);
}

function compress(nodes, grid) {
  const points = nodes.map((node) => pointAt(grid, node));
  if (points.length < 2) return points;
  const result = [points[0]];
  for (let index = 1; index < points.length - 1; index++) {
    const previous = result.at(-1), current = points[index], next = points[index + 1];
    const straight = (previous.x === current.x && current.x === next.x) || (previous.y === current.y && current.y === next.y);
    if (!straight) result.push(current);
  }
  result.push(points.at(-1));
  return result.filter((point, index) => index === 0 || point.x !== result[index - 1].x || point.y !== result[index - 1].y);
}

class MinHeap {
  constructor() { this.items = []; }
  get length() { return this.items.length; }
  push(item) {
    const items = this.items;
    items.push(item);
    let index = items.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (compare(items[parent], item) <= 0) break;
      items[index] = items[parent]; index = parent;
    }
    items[index] = item;
  }
  pop() {
    const items = this.items;
    if (!items.length) return null;
    const first = items[0], last = items.pop();
    if (items.length) {
      let index = 0;
      while (true) {
        const left = index * 2 + 1, right = left + 1;
        if (left >= items.length) break;
        let child = left;
        if (right < items.length && compare(items[right], items[left]) < 0) child = right;
        if (compare(last, items[child]) <= 0) break;
        items[index] = items[child]; index = child;
      }
      items[index] = last;
    }
    return first;
  }
}

function compare(a, b) {
  return a.priority - b.priority || a.node - b.node || a.direction - b.direction || a.cost - b.cost;
}

function treeBounds(tree, grid) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const node of tree) {
    const x = node % grid.columns, y = Math.floor(node / grid.columns);
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  return { minX, maxX, minY, maxY };
}

function findPath(start, tree, net, grid, owners, expansions) {
  if (grid.blockedNodes.has(start)) return null;
  if (tree.has(start)) return [start];
  const bounds = treeBounds(tree, grid);
  const heuristic = (node) => {
    const x = node % grid.columns, y = Math.floor(node / grid.columns);
    const dx = Math.max(bounds.minX - x, 0, x - bounds.maxX);
    const dy = Math.max(bounds.minY - y, 0, y - bounds.maxY);
    return (dx + dy) * 10;
  };
  const startKey = start * 5 + NO_DIRECTION;
  const scores = new Map([[startKey, 0]]), previous = new Map();
  const heap = new MinHeap();
  heap.push({ node: start, direction: NO_DIRECTION, cost: 0, priority: heuristic(start) });
  let count = 0;
  while (heap.length) {
    const current = heap.pop();
    const key = current.node * 5 + current.direction;
    if (current.cost !== scores.get(key)) continue;
    if (tree.has(current.node)) {
      const nodes = [];
      let cursor = key;
      while (cursor !== undefined) {
        nodes.push(Math.floor(cursor / 5));
        cursor = previous.get(cursor);
      }
      nodes.reverse();
      return nodes;
    }
    if (++count > expansions.limit) return null;
    const x = current.node % grid.columns, y = Math.floor(current.node / grid.columns);
    for (const direction of DIRECTIONS) {
      const nx = x + direction.dx, ny = y + direction.dy;
      if (nx < 0 || ny < 0 || nx >= grid.columns || ny >= grid.rows) continue;
      const node = ny * grid.columns + nx;
      if (grid.blockedNodes.has(node) || grid.blockedEdges.has(edgeKey(current.node, node))) continue;
      const nets = grid.pinNets.get(node);
      if (nets && [...nets].some((candidate) => candidate !== net)) continue;
      const owner = owners.get(node);
      if (owner !== undefined && owner !== net) continue;
      const cost = current.cost + 10 + (current.direction !== NO_DIRECTION && current.direction !== direction.direction ? 3 : 0);
      const nextKey = node * 5 + direction.direction;
      if (cost >= (scores.get(nextKey) ?? Infinity)) continue;
      scores.set(nextKey, cost); previous.set(nextKey, key);
      heap.push({ node, direction: direction.direction, cost, priority: cost + heuristic(node) });
    }
  }
  return null;
}

function netOrderings(groups) {
  const names = [...groups.keys()].sort(compareText);
  const bySize = [...names].sort((a, b) => groups.get(b).length - groups.get(a).length || compareText(a, b));
  const byReverseSize = [...names].sort((a, b) => groups.get(a).length - groups.get(b).length || compareText(a, b));
  return [names, bySize, byReverseSize, [...names].reverse()]
    .filter((order, index, all) => all.findIndex((candidate) => candidate.join('\u0000') === order.join('\u0000')) === index);
}

function buildCandidate(circuit, grid, order, { routeGround = false } = {}) {
  const groups = new Map();
  for (const pin of grid.pins) {
    if (pin.net === undefined || (!routeGround && pin.net === circuit.ground)) continue;
    if (!groups.has(pin.net)) groups.set(pin.net, []);
    groups.get(pin.net).push(pin);
  }
  for (const endpoints of groups.values()) endpoints.sort((a, b) => Number(Boolean(b.virtual)) - Number(Boolean(a.virtual)) || compareText(a.endpoint, b.endpoint));
  const orderedNames = order.filter((name) => groups.has(name));
  if (orderedNames.length !== groups.size || [...groups.values()].some((endpoints) => endpoints.length < 2)) return null;

  const owners = new Map(), wires = [], junctions = [];
  for (const net of orderedNames) {
    const endpoints = groups.get(net), tree = new Set(), nodePaths = new Map();
    let pathId = 0;
    const addPath = (nodes) => {
      const id = pathId++;
      for (const node of nodes) {
        const owner = owners.get(node);
        if (owner !== undefined && owner !== net) return false;
        owners.set(node, net); tree.add(node);
        if (!nodePaths.has(node)) nodePaths.set(node, new Set());
        nodePaths.get(node).add(id);
      }
      wires.push({ net, points: compress(nodes, grid) });
      return true;
    };
    tree.add(endpoints[0].endpointNode);
    for (const endpoint of endpoints.slice(1)) {
      if (tree.has(endpoint.endpointNode)) continue;
      const path = findPath(endpoint.endpointNode, tree, net, grid, owners, { limit: MAX_EXPANSIONS });
      if (!path || !addPath(path)) return null;
    }
    if (endpoints.some((endpoint) => !tree.has(endpoint.endpointNode))) return null;
    for (const [node, paths] of nodePaths) {
      if (paths.size < 2) continue;
      const point = pointAt(grid, node);
      junctions.push({ x: point.x, y: point.y, net });
    }
  }

  const groundPins = grid.pins.filter((pin) => !pin.virtual && pin.net === circuit.ground);
  if (routeGround && !groundPins.length) return null;
  const grounds = (routeGround ? groundPins.slice(0, 1) : groundPins).map((pin) => ({
    net: circuit.ground, ref: pin.ref, pin: pin.pin,
    x: routeGround && grid.groundSymbol ? grid.groundSymbol.x : pin.point.x,
    y: routeGround && grid.groundSymbol ? grid.groundSymbol.y : pin.point.y,
  }));
  return {
    mode: 'wired',
    width: Math.max(650, grid.right + ROUTE_MARGIN),
    height: Math.max(420, grid.bottom + ROUTE_MARGIN),
    placements: grid.placements,
    wires,
    grounds,
    junctions,
  };
}

// Waypoints are routing guides, not electrical parts. They let a layout express
// a supply rail or a ground bus without changing the circuit or its pin table.
function addWaypoints(grid, waypoints) {
  const seen = new Set();
  for (const [index, waypoint] of waypoints.entries()) {
    const point = waypoint && waypoint.point ? waypoint.point : waypoint;
    const net = waypoint?.net;
    if (!point || typeof net !== 'string' || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
    const column = (point.x - grid.left) / GRID, row = (point.y - grid.top) / GRID;
    if (Math.abs(column - Math.round(column)) > 1e-6 || Math.abs(row - Math.round(row)) > 1e-6 || column < 0 || row < 0 || column >= grid.columns || row >= grid.rows) return false;
    const node = grid.nodeAt(point), key = `${node}:${net}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const existing = grid.pinNodes.get(node);
    if (existing !== undefined) {
      // An actual pin at the guide already provides the required endpoint.
      if (grid.pinNets.get(node)?.has(net) && !grid.pinNodes.get(node).startsWith('__waypoint_')) continue;
      return false;
    }
    const endpoint = `__waypoint_${index}__`;
    const pin = { endpoint, ref: '', pin: '', net, point, endpointNode: node, virtual: true };
    grid.pins.push(pin);
    grid.pinNodes.set(node, endpoint);
    if (!grid.pinNets.has(node)) grid.pinNets.set(node, new Set());
    grid.pinNets.get(node).add(net);
  }
  return true;
}

function firstRoutedCandidate(circuit, placed, pinPosition, validate) {
  const grid = makeGrid(circuit, placed.placements, pinPosition);
  if (!grid) return null;
  if (placed.waypoints?.length && !addWaypoints(grid, placed.waypoints)) return null;
  grid.placements = placed.placements;
  grid.groundSymbol = placed.groundSymbol;
  const groups = new Map();
  for (const pin of grid.pins) {
    if (pin.net === undefined || (!placed.routeGround && pin.net === circuit.ground)) continue;
    if (!groups.has(pin.net)) groups.set(pin.net, []);
    groups.get(pin.net).push(pin);
  }
  for (const order of netOrderings(groups)) {
    const routedOrder = placed.routeGround
      ? [...order.filter((name) => name !== circuit.ground), circuit.ground]
      : order;
    const candidate = buildCandidate(circuit, grid, routedOrder, { routeGround: Boolean(placed.routeGround) });
    if (candidate && validate(candidate).length === 0) return candidate;
  }
  return null;
}

function routeCost(layout) {
  let length = 0, bends = 0;
  for (const wire of layout.wires) {
    let previousDirection = null;
    for (let index = 1; index < wire.points.length; index++) {
      const a = wire.points[index - 1], b = wire.points[index];
      const horizontal = a.y === b.y;
      length += Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
      if (previousDirection && previousDirection !== horizontal) bends++;
      previousDirection = horizontal;
    }
  }
  return length + bends * 80 + layout.width * layout.height * 0.001;
}

/**
 * Build a general wired candidate. The caller supplies the layout's pin
 * geometry and validator; no candidate is returned unless that validator
 * accepts the complete layout. Null means use labeled-pin fallback.
 */
export function generalLayout(circuit, pinPosition, validate) {
  if (typeof pinPosition !== 'function' || typeof validate !== 'function') return null;
  const placed = makePlacements(circuit, pinPosition);
  if (!placed) return null;
  const railPlaced = signalRailPlacements(circuit, pinPosition);
  if (railPlaced?.preferred) {
    const rail = firstRoutedCandidate(circuit, railPlaced, pinPosition, validate);
    if (rail) return rail;
  }
  const original = firstRoutedCandidate(circuit, placed, pinPosition, validate);
  const rankedPlaced = signalRankedPlacements(circuit, pinPosition);
  const ranked = rankedPlaced ? firstRoutedCandidate(circuit, rankedPlaced, pinPosition, validate) : null;
  if (!original) return ranked;
  if (!ranked) return original;
  // Keep the original candidate on ties so existing drawings do not move
  // unless the connectivity-based candidate is measurably better.
  return routeCost(ranked) < routeCost(original) ? ranked : original;
}
