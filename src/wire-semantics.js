export const WIRE_EPSILON = 1e-6;

function clean(value) {
  return Math.abs(value) <= WIRE_EPSILON ? 0 : value;
}

function keyCoordinate(value) {
  // Geometry comparisons use a small numerical tolerance; SVG coordinates are
  // still emitted from the original layout points, never rounded for display.
  return String(Math.round(clean(value) / WIRE_EPSILON) * WIRE_EPSILON);
}

export function wireKey(point) {
  return `${keyCoordinate(point.x)},${keyCoordinate(point.y)}`;
}

export function sameWirePoint(a, b) {
  return Math.abs(a.x - b.x) <= WIRE_EPSILON && Math.abs(a.y - b.y) <= WIRE_EPSILON;
}

export function onWireSegment(point, a, b) {
  const cross = (point.x - a.x) * (b.y - a.y) - (point.y - a.y) * (b.x - a.x);
  const scale = Math.max(1, Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  if (Math.abs(cross) > WIRE_EPSILON * scale) return false;
  return point.x >= Math.min(a.x, b.x) - WIRE_EPSILON
    && point.x <= Math.max(a.x, b.x) + WIRE_EPSILON
    && point.y >= Math.min(a.y, b.y) - WIRE_EPSILON
    && point.y <= Math.max(a.y, b.y) + WIRE_EPSILON;
}

function subtract(a, b) { return { x: a.x - b.x, y: a.y - b.y }; }
function cross(a, b) { return a.x * b.y - a.y * b.x; }

function intersection(a, b, c, d) {
  const r = subtract(b, a), s = subtract(d, c);
  const denominator = cross(r, s);
  if (Math.abs(denominator) <= WIRE_EPSILON) return null;
  const ca = subtract(c, a);
  const t = cross(ca, s) / denominator;
  const u = cross(ca, r) / denominator;
  if (t < -WIRE_EPSILON || t > 1 + WIRE_EPSILON || u < -WIRE_EPSILON || u > 1 + WIRE_EPSILON) return null;
  return { x: clean(a.x + t * r.x), y: clean(a.y + t * r.y) };
}

function isEndpoint(point, segment) {
  return sameWirePoint(point, segment.a) || sameWirePoint(point, segment.b);
}

function isInterior(point, segment) {
  return onWireSegment(point, segment.a, segment.b) && !isEndpoint(point, segment);
}

function orientation(segment) {
  return Math.abs(segment.a.x - segment.b.x) <= WIRE_EPSILON ? 'vertical' : 'horizontal';
}

export function wireSegments(layout) {
  const result = [];
  for (const [wireIndex, wire] of (layout.wires || []).entries()) {
    const points = Array.isArray(wire?.points) ? wire.points : [];
    for (let index = 1; index < points.length; index++) {
      const a = points[index - 1], b = points[index];
      if (!a || !b || !Number.isFinite(a.x) || !Number.isFinite(a.y) || !Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;
      if (sameWirePoint(a, b)) continue;
      result.push({
        id: `${wireIndex}:${index - 1}`, wireIndex, segmentIndex: index - 1,
        net: wire.net, a: { x: clean(a.x), y: clean(a.y) }, b: { x: clean(b.x), y: clean(b.y) },
      });
    }
  }
  return result;
}

function addCandidate(candidates, point) {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
  const key = wireKey(point);
  if (!candidates.has(key)) candidates.set(key, { x: clean(point.x), y: clean(point.y) });
}

function crossingAt(point, incident) {
  for (let i = 0; i < incident.length; i++) for (let j = i + 1; j < incident.length; j++) {
    const a = incident[i], b = incident[j];
    if (orientation(a) !== orientation(b) && isInterior(point, a) && isInterior(point, b)) return true;
  }
  // A polyline may insert a vertex at a four-way crossing, putting all four
  // branch endpoints at the same coordinate. It still needs an explicit dot.
  return incident.length >= 4 && new Set(incident.map((segment) => segment.wireIndex)).size >= 2;
}

function teeAt(point, incident) {
  return incident.length >= 2
    && incident.some((segment) => isEndpoint(point, segment))
    && incident.some((segment) => isInterior(point, segment));
}

function unionFind() {
  const parent = new Map();
  const add = (node) => { if (!parent.has(node)) parent.set(node, node); };
  const find = (node) => {
    add(node);
    const root = parent.get(node);
    if (root !== node) parent.set(node, find(root));
    return parent.get(node);
  };
  const union = (a, b) => {
    const rootA = find(a), rootB = find(b);
    if (rootA !== rootB) parent.set(rootB, rootA);
  };
  return { add, find, union };
}

/**
 * Analyze physical wire contacts without using any router connection metadata.
 * Pins are { endpoint, net, point } records. A junction in layout.junctions is
 * an explicit dot; ordinary bends and tees are joined by their geometry.
 */
export function analyzeWireLayout(layout, pins = [], { groundNet = null, groundPoints = new Set() } = {}) {
  const errors = [], dots = [];
  const segments = wireSegments(layout);
  const explicit = new Map();
  if (layout.junctions !== undefined && !Array.isArray(layout.junctions)) {
    errors.push({ rule: 'LAY-013', message: 'Layout junctions must be an array of dot coordinates.', where: 'layout.junctions' });
  } else {
    for (const [index, dot] of (layout.junctions || []).entries()) {
      if (!dot || typeof dot !== 'object' || !Number.isFinite(dot.x) || !Number.isFinite(dot.y)) {
        errors.push({ rule: 'LAY-013', message: `Junction ${index} needs finite x and y coordinates.`, where: `layout.junctions[${index}]` });
        continue;
      }
      if (dot.net !== undefined && typeof dot.net !== 'string') {
        errors.push({ rule: 'LAY-013', message: `Junction ${index} has an invalid net label.`, where: `layout.junctions[${index}].net` });
        continue;
      }
      const key = wireKey(dot);
      if (explicit.has(key) && explicit.get(key).net !== dot.net) {
        errors.push({ rule: 'LAY-013', message: `Junction ${index} conflicts with another dot at the same point.`, where: `layout.junctions[${index}]` });
        continue;
      }
      explicit.set(key, { x: clean(dot.x), y: clean(dot.y), net: dot.net });
    }
  }

  const candidates = new Map();
  for (const segment of segments) { addCandidate(candidates, segment.a); addCandidate(candidates, segment.b); }
  for (let i = 0; i < segments.length; i++) for (let j = i + 1; j < segments.length; j++) {
    const a = segments[i], b = segments[j];
    const point = intersection(a.a, a.b, b.a, b.b);
    if (point) addCandidate(candidates, point);
    // Collinear wires have no unique intersection. Their endpoints still
    // provide the contact points needed for validation.
    if (!point) {
      for (const endpoint of [a.a, a.b]) if (onWireSegment(endpoint, b.a, b.b)) addCandidate(candidates, endpoint);
      for (const endpoint of [b.a, b.b]) if (onWireSegment(endpoint, a.a, a.b)) addCandidate(candidates, endpoint);
    }
  }
  for (const pin of pins) addCandidate(candidates, pin.point);
  for (const dot of explicit.values()) addCandidate(candidates, dot);

  const uf = unionFind();
  const nodeAt = (segment, point) => `segment:${segment.id}:${wireKey(point)}`;
  for (const segment of segments) {
    const points = [...candidates.values()].filter((point) => onWireSegment(point, segment.a, segment.b));
    points.sort((a, b) => orientation(segment) === 'horizontal' ? a.x - b.x || a.y - b.y : a.y - b.y || a.x - b.x);
    for (const point of points) uf.add(nodeAt(segment, point));
    for (let index = 1; index < points.length; index++) {
      if (wireKey(points[index - 1]) !== wireKey(points[index])) uf.union(nodeAt(segment, points[index - 1]), nodeAt(segment, points[index]));
    }
  }

  const pointInfo = new Map();
  for (const [key, point] of candidates) {
    const incident = segments.filter((segment) => onWireSegment(point, segment.a, segment.b));
    const incidentPins = pins.filter((pin) => pin.point && sameWirePoint(pin.point, point));
    const crossing = crossingAt(point, incident);
    const info = { key, point, incident, incidentPins, crossing, explicit: explicit.get(key) || null };
    pointInfo.set(key, info);

    // Consecutive segments of one polyline are always one wire, including at
    // a vertex that also happens to be another wire's crossing.
    const byWire = new Map();
    for (const segment of incident) {
      if (!byWire.has(segment.wireIndex)) byWire.set(segment.wireIndex, []);
      byWire.get(segment.wireIndex).push(segment);
    }
    for (const group of byWire.values()) for (let i = 1; i < group.length; i++) {
      if (Math.abs(group[i].segmentIndex - group[i - 1].segmentIndex) === 1) uf.union(nodeAt(group[i - 1], point), nodeAt(group[i], point));
    }

    const nets = new Set([...incident.map((segment) => segment.net), ...incidentPins.map((pin) => pin.net).filter((net) => net !== undefined)]);
    if (info.explicit) {
      if (!incident.length) {
        errors.push({ rule: 'LAY-013', message: `Junction at ${point.x},${point.y} is not on a wire.`, where: `layout.junctions.${key}` });
        continue;
      }
      if (nets.size !== 1) {
        errors.push({ rule: 'LAY-013', message: `Junction at ${point.x},${point.y} cannot join different nets.`, where: `layout.junctions.${key}` });
        continue;
      }
      const net = [...nets][0];
      if (info.explicit.net !== undefined && info.explicit.net !== net) {
        errors.push({ rule: 'LAY-013', message: `Junction net ${info.explicit.net} does not match wire net ${net}.`, where: `layout.junctions.${key}.net` });
        continue;
      }
      for (const segment of incident) uf.union(nodeAt(segment, point), nodeAt(incident[0], point));
      dots.push({ ...point, net });
      continue;
    }

    if (!crossing) {
      const byNet = new Map();
      for (const segment of incident) {
        if (!byNet.has(segment.net)) byNet.set(segment.net, []);
        byNet.get(segment.net).push(segment);
      }
      for (const group of byNet.values()) for (const segment of group) uf.union(nodeAt(segment, point), nodeAt(group[0], point));
      const pinLanding = incident.length === 1 && incidentPins.length > 0 && isInterior(point, incident[0]);
      if (nets.size === 1 && (incident.length >= 3 || teeAt(point, incident) || pinLanding)) dots.push({ ...point, net: [...nets][0] });
    }
  }

  const pinNodes = new Map(), landed = new Set();
  for (const pin of pins) {
    if (!pin.point || pin.net === undefined) continue;
    const endpoint = pin.endpoint, key = wireKey(pin.point), node = `pin:${endpoint}`;
    uf.add(node); pinNodes.set(endpoint, node);
    const info = pointInfo.get(key);
    const incident = info?.incident || [];
    const matching = incident.filter((segment) => segment.net === pin.net);
    for (const segment of incident) if (segment.net !== pin.net) {
      errors.push({ rule: 'LAY-011', message: `Wire net ${segment.net} does not match pin ${endpoint}.`, where: `wires.${segment.wireIndex}.points` });
    }
    if (!matching.length) {
      if (pin.net === groundNet && groundPoints.has(key)) landed.add(endpoint);
      else errors.push({ rule: 'LAY-003', message: `Pin ${endpoint} is not landed on a wire or ground symbol.`, where: endpoint });
      continue;
    }
    if (info?.crossing && !info.explicit && incident.length > 1) {
      errors.push({ rule: 'LAY-003', message: `Pin ${endpoint} is at an undotted crossing.`, where: endpoint });
      continue;
    }
    for (const segment of matching) uf.union(node, nodeAt(segment, pin.point));
    landed.add(endpoint);
  }

  return {
    errors, dots, segments, pinNodes, landed,
    connected(first, second) {
      const a = pinNodes.get(first), b = pinNodes.get(second);
      return Boolean(a && b && uf.find(a) === uf.find(b));
    },
  };
}
