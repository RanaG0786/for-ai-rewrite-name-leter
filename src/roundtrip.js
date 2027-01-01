import { circuitHash, deriveNets } from './model.js';
import { formatQuantity } from './units.js';

const EPSILON = 1e-6;
const NET_NAME = /^[A-Za-z_][A-Za-z0-9_+.-]*$/;

function decodeXml(value) {
  return String(value ?? '').replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/gi, (entity) => {
    const named = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };
    if (named[entity.toLowerCase()]) return named[entity.toLowerCase()];
    const hex = entity.match(/^&#x([\da-f]+);$/i);
    const decimal = entity.match(/^&#(\d+);$/);
    const code = hex ? parseInt(hex[1], 16) : decimal ? Number(decimal[1]) : NaN;
    if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return entity;
    return String.fromCodePoint(code);
  });
}

function parseAttributes(source) {
  const result = {};
  const expression = /\s*([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/gy;
  let cursor = 0;
  while (cursor < source.length) {
    expression.lastIndex = cursor;
    const match = expression.exec(source);
    if (!match) throw new Error(`Invalid SVG attributes near ${source.slice(cursor, cursor + 30)}`);
    const name = match[1];
    if (Object.hasOwn(result, name)) throw new Error(`Duplicate SVG attribute ${name}`);
    result[name] = decodeXml(match[2] ?? match[3] ?? '');
    cursor = expression.lastIndex;
  }
  return result;
}

/** A small, dependency-free XML tree reader for the SVG emitted by render.js. */
function parseXml(svg) {
  const document = { tag: '#document', attrs: {}, children: [] };
  const stack = [document];
  const tokens = String(svg).match(/<!--[\s\S]*?-->|<[^>]*>|[^<]+/g) || [];
  for (const token of tokens) {
    if (token.startsWith('<!--')) continue;
    if (token.startsWith('</')) {
      const match = token.match(/^<\/\s*([^\s>]+)\s*>$/);
      if (!match || stack.length === 1 || stack.at(-1).tag !== match[1]) throw new Error(`Mismatched SVG closing tag ${token}`);
      stack.pop();
      continue;
    }
    if (token.startsWith('<')) {
      if (token.startsWith('<!') || token.startsWith('<?')) throw new Error('SVG declarations are not supported by the geometry reader.');
      let body = token.slice(1, -1).trim();
      const selfClosing = body.endsWith('/');
      if (selfClosing) body = body.slice(0, -1).trim();
      const name = body.match(/^([^\s/>]+)/)?.[1];
      if (!name) throw new Error(`Invalid SVG opening tag ${token}`);
      const node = { tag: name, attrs: parseAttributes(body.slice(name.length)), children: [] };
      stack.at(-1).children.push(node);
      if (!selfClosing) stack.push(node);
      continue;
    }
    if (stack.length === 1 && token.trim()) throw new Error('Text outside the SVG root.');
    stack.at(-1).children.push({ tag: '#text', text: token });
  }
  if (stack.length !== 1) throw new Error(`Unclosed SVG element ${stack.at(-1).tag}`);
  const roots = document.children.filter((node) => node.tag !== '#text');
  if (roots.length !== 1 || roots[0].tag !== 'svg') throw new Error('SVG root is missing or not unique.');
  return roots[0];
}

function elements(node, predicate = () => true, result = []) {
  for (const child of node.children || []) {
    if (child.tag === '#text') continue;
    if (predicate(child)) result.push(child);
    elements(child, predicate, result);
  }
  return result;
}
function children(node, tag) { return (node.children || []).filter((child) => child.tag === tag); }
function hasClass(attrs, name) { return String(attrs.class || '').split(/\s+/).includes(name); }
function nodeText(node) {
  return decodeXml((node.children || []).map((child) => child.tag === '#text' ? child.text : nodeText(child)).join(''));
}
function point(x, y) { return { x: Number(x), y: Number(y) }; }
function validPoint(value) { return Boolean(value) && Number.isFinite(value.x) && Number.isFinite(value.y); }
function key(value) { return `${Math.round(value.x / EPSILON)},${Math.round(value.y / EPSILON)}`; }
function samePoint(a, b) { return validPoint(a) && validPoint(b) && Math.abs(a.x - b.x) <= EPSILON && Math.abs(a.y - b.y) <= EPSILON; }
function onSegment(value, a, b) {
  const cross = (value.x - a.x) * (b.y - a.y) - (value.y - a.y) * (b.x - a.x);
  const scale = Math.max(1, Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  if (Math.abs(cross) > EPSILON * scale) return false;
  return value.x >= Math.min(a.x, b.x) - EPSILON && value.x <= Math.max(a.x, b.x) + EPSILON
    && value.y >= Math.min(a.y, b.y) - EPSILON && value.y <= Math.max(a.y, b.y) + EPSILON;
}
function subtract(a, b) { return { x: a.x - b.x, y: a.y - b.y }; }
function cross(a, b) { return a.x * b.y - a.y * b.x; }
function intersection(a, b, c, d) {
  const r = subtract(b, a), s = subtract(d, c), denominator = cross(r, s);
  if (Math.abs(denominator) <= EPSILON) return null;
  const ca = subtract(c, a), t = cross(ca, s) / denominator, u = cross(ca, r) / denominator;
  if (t < -EPSILON || t > 1 + EPSILON || u < -EPSILON || u > 1 + EPSILON) return null;
  return point(a.x + t * r.x, a.y + t * r.y);
}
function orientation(segment) { return Math.abs(segment.a.x - segment.b.x) <= EPSILON ? 'vertical' : 'horizontal'; }
function endpoint(value, segment) { return samePoint(value, segment.a) || samePoint(value, segment.b); }
function interior(value, segment) { return onSegment(value, segment.a, segment.b) && !endpoint(value, segment); }
function crossingAt(value, incident) {
  for (let i = 0; i < incident.length; i++) for (let j = i + 1; j < incident.length; j++) {
    const a = incident[i], b = incident[j];
    if (orientation(a) !== orientation(b) && interior(value, a) && interior(value, b)) return true;
  }
  // Four branch endpoints can represent a crossing even when a polyline
  // inserted a vertex there. It still needs an explicit dot.
  return incident.length >= 4 && new Set(incident.map((segment) => segment.wireId)).size >= 2;
}
function error(rule, message, where, fix = 'Regenerate the drawing from the validated circuit and layout; do not export a repaired netlist.') {
  return { rule, severity: 'error', message, where, expected: 'A geometry round trip equal to circuit.json', found: message, fix };
}
function failure(errors) { return { ok: false, circuit: null, errors }; }

function endpointRef(endpoint) { const index = String(endpoint).lastIndexOf('.'); return index < 0 ? '' : endpoint.slice(0, index); }
function endpointPin(endpoint) { const index = String(endpoint).lastIndexOf('.'); return index < 0 ? '' : endpoint.slice(index + 1); }

function parsePoints(value) {
  const tokens = String(value || '').trim().split(/[\s,]+/).filter(Boolean);
  if (tokens.length < 4 || tokens.length % 2) return null;
  const points = [];
  for (let index = 0; index < tokens.length; index += 2) {
    const valuePoint = point(tokens[index], tokens[index + 1]);
    if (!validPoint(valuePoint)) return null;
    points.push(valuePoint);
  }
  return points;
}
function parseTranslate(value) {
  const match = String(value || '').match(/^translate\(([^)]*)\)$/);
  if (!match) return null;
  const values = match[1].trim().split(/[\s,]+/).filter(Boolean).map(Number);
  return values.length === 2 && values.every(Number.isFinite) ? point(values[0], values[1]) : null;
}

function readParts(root, errors) {
  const partNodes = elements(root, (node) => node.tag === 'g' && hasClass(node.attrs, 'part'));
  return partNodes.map((node) => {
    const pins = [], netLabels = [], values = [];
    for (const descendant of elements(node)) {
      if (descendant.tag === 'text' && hasClass(descendant.attrs, 'value-label')) values.push(nodeText(descendant));
      if (descendant.tag === 'text' && descendant.attrs['data-pin'] !== undefined) {
        const pin = descendant.attrs['data-pin'];
        const pinPoint = point(descendant.attrs['data-pin-x'], descendant.attrs['data-pin-y']);
        if (!hasClass(descendant.attrs, 'pin-name') || !pin || !validPoint(pinPoint)) {
          errors.push(error('W4-001', `Part ${node.attrs['data-ref'] || '<unknown>'} has incomplete pin geometry.`, node.attrs['data-ref'] || 'svg.part'));
        } else pins.push({ pin, point: pinPoint });
      }
      if (descendant.tag === 'g' && hasClass(descendant.attrs, 'net-label')) {
        const labelPoint = point(descendant.attrs['data-pin-x'], descendant.attrs['data-pin-y']);
        const labelText = children(descendant, 'text')[0];
        const net = labelText ? nodeText(labelText) : '';
        if (!descendant.attrs['data-pin'] || !validPoint(labelPoint) || !net || (descendant.attrs['data-net'] !== undefined && descendant.attrs['data-net'] !== net)) {
          errors.push(error('W4-001', `Part ${node.attrs['data-ref'] || '<unknown>'} has an incomplete net label.`, node.attrs['data-ref'] || 'svg.part'));
        } else netLabels.push({ pin: descendant.attrs['data-pin'], point: labelPoint, net });
      }
    }
    const pinNames = pins.map((pin) => pin.pin);
    if (new Set(pinNames).size !== pinNames.length) errors.push(error('W4-002', `Part ${node.attrs['data-ref'] || '<unknown>'} has duplicate pin geometry.`, node.attrs['data-ref'] || 'svg.part'));
    return {
      ref: node.attrs['data-ref'], type: node.attrs['data-type'], pins, netLabels,
      valueText: values.length === 1 ? values[0] : null, values,
    };
  });
}

function readWires(root, errors) {
  const wires = [];
  for (const node of elements(root, (item) => item.tag === 'polyline' && hasClass(item.attrs, 'wire'))) {
    const points = parsePoints(node.attrs.points);
    const titles = children(node, 'title');
    const net = titles.length === 1 ? nodeText(titles[0]) : '';
    const index = wires.length;
    if (!points || !NET_NAME.test(net) || (node.attrs['data-net'] !== undefined && node.attrs['data-net'] !== net)) {
      errors.push(error('W4-001', `Wire ${index} needs orthogonal points and one consistent visible net title.`, `svg.wires[${index}]`));
      continue;
    }
    const segments = [];
    for (let segmentIndex = 1; segmentIndex < points.length; segmentIndex++) {
      const a = points[segmentIndex - 1], b = points[segmentIndex];
      if (samePoint(a, b) || (Math.abs(a.x - b.x) > EPSILON && Math.abs(a.y - b.y) > EPSILON)) {
        errors.push(error('W4-003', `Wire ${index} contains a diagonal or zero-length segment.`, `svg.wires[${index}].points[${segmentIndex}]`));
        continue;
      }
      segments.push({ wireId: index, segmentIndex: segmentIndex - 1, a, b });
    }
    wires.push({ id: index, net, points, segments });
  }
  return wires;
}

function readMarkers(root, className) {
  return elements(root, (node) => node.tag === 'g' && hasClass(node.attrs, className)).map((node) => ({
    ref: node.attrs['data-ref'], pin: node.attrs['data-pin'],
    endpoint: node.attrs['data-ref'] && node.attrs['data-pin'] ? `${node.attrs['data-ref']}.${node.attrs['data-pin']}` : '',
    point: parseTranslate(node.attrs.transform), net: node.attrs['data-net'],
  }));
}
function readDots(root) {
  return elements(root, (node) => node.tag === 'circle' && hasClass(node.attrs, 'junction')).map((node) => ({
    ...point(node.attrs.cx, node.attrs.cy), net: node.attrs['data-net'],
  }));
}

function validateMarkers(parts, grounds, noConnect, errors) {
  const pins = new Map(parts.flatMap((part) => part.pins.map((pin) => [`${part.ref}.${pin.pin}`, pin])));
  for (const [kind, markers] of [['ground', grounds], ['no-connect', noConnect]]) {
    const seen = new Set();
    for (const marker of markers) {
      if (seen.has(marker.endpoint)) errors.push(error('W4-003', `Duplicate ${kind} marker for ${marker.endpoint || '<empty>'}.`, marker.endpoint || `svg.${kind}`));
      seen.add(marker.endpoint);
      const pin = pins.get(marker.endpoint);
      if (!pin) errors.push(error('W4-003', `${kind} marker names unknown pin ${marker.endpoint || '<empty>'}.`, marker.endpoint || `svg.${kind}`));
      else if (kind === 'no-connect' && !samePoint(marker.point, pin.point)) errors.push(error('W4-003', `No-connect marker ${marker.endpoint} is not at its drawn pin.`, marker.endpoint));
    }
  }
}

function deriveLabeled(parts, noConnect, errors) {
  const derived = {}, noConnectSet = new Set(noConnect.map((item) => item.endpoint));
  for (const part of parts) {
    derived[part.ref] = {};
    const labels = new Map();
    for (const label of part.netLabels) {
      const pin = part.pins.find((candidate) => candidate.pin === label.pin);
      if (!pin || !samePoint(pin.point, label.point) || !NET_NAME.test(label.net) || labels.has(label.pin)) {
        errors.push(error('W4-003', `Part ${part.ref} has an invalid or duplicate net label for pin ${label.pin}.`, `${part.ref}.${label.pin}`));
        continue;
      }
      labels.set(label.pin, label.net);
    }
    for (const pin of part.pins) {
      const endpoint = `${part.ref}.${pin.pin}`;
      if (noConnectSet.has(endpoint)) {
        if (labels.has(pin.pin)) errors.push(error('W4-003', `Pin ${endpoint} has both a net label and a no-connect marker.`, endpoint));
        continue;
      }
      const net = labels.get(pin.pin);
      if (!net) errors.push(error('W4-003', `Pin ${endpoint} has no drawn net label.`, endpoint));
      else derived[part.ref][pin.pin] = net;
    }
  }
  return derived;
}

function deriveWired(parts, wires, grounds, dots, noConnect, groundNet, errors) {
  const derived = {};
  const allPins = parts.flatMap((part) => part.pins.map((pin) => ({ ...pin, endpoint: `${part.ref}.${pin.pin}`, ref: part.ref })));
  const segments = wires.flatMap((wire) => wire.segments);
  const candidates = new Map();
  const add = (value) => { if (validPoint(value)) { const k = key(value); if (!candidates.has(k)) candidates.set(k, value); } };
  for (const segment of segments) { add(segment.a); add(segment.b); }
  for (let i = 0; i < segments.length; i++) for (let j = i + 1; j < segments.length; j++) {
    const a = segments[i], b = segments[j], intersectionPoint = intersection(a.a, a.b, b.a, b.b);
    if (intersectionPoint) add(intersectionPoint);
    else {
      for (const value of [a.a, a.b]) if (onSegment(value, b.a, b.b)) add(value);
      for (const value of [b.a, b.b]) if (onSegment(value, a.a, a.b)) add(value);
    }
  }
  for (const pin of allPins) add(pin.point);
  for (const item of [...grounds, ...noConnect, ...dots]) add(item.point || item);

  const parent = wires.map((wire) => wire.id);
  const find = (id) => { while (parent[id] !== id) { parent[id] = parent[parent[id]]; id = parent[id]; } return id; };
  const union = (a, b) => { const rootA = find(a), rootB = find(b); if (rootA !== rootB) parent[rootB] = rootA; };
  const dotAt = (value) => dots.some((dot) => samePoint(dot, value));
  for (const [pointKey, at] of candidates) {
    const incident = segments.filter((segment) => onSegment(at, segment.a, segment.b));
    const incidentWires = [...new Set(incident.map((segment) => segment.wireId))].map((id) => wires[id]);
    const dotted = dotAt(at);
    if (dotted) {
      if (!incidentWires.length) errors.push(error('W4-003', `Junction at ${at.x},${at.y} is not on a wire.`, `svg.junctions.${pointKey}`));
      else {
        const nets = new Set([...incidentWires.map((wire) => wire.net), ...dots.filter((dot) => samePoint(dot, at)).map((dot) => dot.net).filter(Boolean)]);
        if (nets.size !== 1) errors.push(error('W4-003', `Junction at ${at.x},${at.y} joins different net labels.`, `svg.junctions.${pointKey}`));
        else for (const wire of incidentWires) union(incidentWires[0].id, wire.id);
      }
    } else if (!crossingAt(at, incident)) {
      const nets = new Set(incidentWires.map((wire) => wire.net));
      if (nets.size > 1) errors.push(error('W4-003', `Wires with different net labels touch at ${at.x},${at.y} without a crossing exemption.`, `svg.wires.${pointKey}`));
      else if (incidentWires.length) for (const wire of incidentWires) union(incidentWires[0].id, wire.id);
    }
  }

  const groundByEndpoint = new Map(), noConnectByEndpoint = new Map();
  const pinEndpoints = new Set(allPins.map((pin) => pin.endpoint));
  for (const ground of grounds) {
    if (!pinEndpoints.has(ground.endpoint)) errors.push(error('W4-003', `Ground marker names unknown pin ${ground.endpoint || '<empty>'}.`, ground.endpoint || 'svg.ground'));
    if (groundByEndpoint.has(ground.endpoint)) errors.push(error('W4-003', `Duplicate ground marker for ${ground.endpoint}.`, ground.endpoint));
    groundByEndpoint.set(ground.endpoint, ground);
  }
  for (const marker of noConnect) {
    if (!pinEndpoints.has(marker.endpoint)) errors.push(error('W4-003', `No-connect marker names unknown pin ${marker.endpoint || '<empty>'}.`, marker.endpoint || 'svg.no-connect'));
    if (noConnectByEndpoint.has(marker.endpoint)) errors.push(error('W4-003', `Duplicate no-connect marker for ${marker.endpoint}.`, marker.endpoint));
    noConnectByEndpoint.set(marker.endpoint, marker);
  }
  const groundIncident = new Map();
  for (const ground of grounds) {
    const incident = wires.filter((wire) => wire.segments.some((segment) => onSegment(ground.point, segment.a, segment.b)));
    groundIncident.set(ground.endpoint, incident);
    if (incident.length) {
      if (incident.some((wire) => wire.net !== groundNet)) errors.push(error('W4-003', `Ground marker ${ground.endpoint} touches a non-ground wire.`, ground.endpoint));
      const roots = new Set(incident.map((wire) => find(wire.id)));
      if (roots.size !== 1) errors.push(error('W4-003', `Ground marker ${ground.endpoint} touches separate wire components.`, ground.endpoint));
    } else {
      const pin = allPins.find((candidate) => candidate.endpoint === ground.endpoint);
      if (!pin || !samePoint(pin.point, ground.point)) errors.push(error('W4-003', `Ground marker ${ground.endpoint} is floating away from its pin and wires.`, ground.endpoint));
    }
  }

  const componentTitles = new Map();
  for (const wire of wires) {
    const root = find(wire.id);
    if (!componentTitles.has(root)) componentTitles.set(root, new Set());
    componentTitles.get(root).add(wire.net);
  }
  for (const [root, titles] of componentTitles) if (titles.size !== 1) errors.push(error('W4-003', `A connected wire component has ambiguous net labels (${[...titles].join(', ')}).`, `svg.nets.root-${root}`));

  const componentPins = new Map(), attachedRoots = new Set();
  for (const pin of allPins) {
    derived[pin.ref] ||= {};
    const incidentWires = wires.filter((wire) => wire.segments.some((segment) => onSegment(pin.point, segment.a, segment.b)));
    const ground = groundByEndpoint.get(pin.endpoint), marker = noConnectByEndpoint.get(pin.endpoint);
    const incidentRoots = new Set(incidentWires.map((wire) => find(wire.id)));
    for (const root of incidentRoots) attachedRoots.add(root);
    if (marker) {
      if (!samePoint(marker.point, pin.point)) errors.push(error('W4-003', `No-connect marker ${pin.endpoint} is not at its drawn pin.`, pin.endpoint));
      if (incidentWires.length || ground) errors.push(error('W4-003', `Pin ${pin.endpoint} has both a connection and a no-connect marker.`, pin.endpoint));
      continue;
    }
    if (incidentWires.length && crossingAt(pin.point, segments.filter((segment) => onSegment(pin.point, segment.a, segment.b))) && !dotAt(pin.point)) {
      errors.push(error('W4-003', `Pin ${pin.endpoint} is at an undotted crossing.`, pin.endpoint));
      continue;
    }
    if (incidentRoots.size > 1) {
      errors.push(error('W4-003', `Pin ${pin.endpoint} touches separate undotted wire components.`, pin.endpoint));
      continue;
    }
    const root = incidentRoots.values().next().value;
    if (root !== undefined) {
      if (!componentPins.has(root)) componentPins.set(root, []);
      componentPins.get(root).push(pin.endpoint);
    }
    const titles = root === undefined ? new Set() : componentTitles.get(root) || new Set();
    if (root !== undefined && titles.size !== 1) continue;
    const net = titles.size === 1 ? [...titles][0] : null;
    if (ground) {
      const groundWires = groundIncident.get(pin.endpoint) || [];
      const groundRoots = new Set(groundWires.map((wire) => find(wire.id)));
      if (groundWires.length && (groundRoots.size !== 1 || (root !== undefined && !groundRoots.has(root)))) {
        errors.push(error('W4-003', `Ground marker ${pin.endpoint} is on a separate component from its pin.`, pin.endpoint));
        continue;
      }
      if (!groundWires.length && !samePoint(ground.point, pin.point)) {
        errors.push(error('W4-003', `Ground marker ${pin.endpoint} does not touch its drawn pin or a wire.`, pin.endpoint));
        continue;
      }
      if (net && net !== groundNet) errors.push(error('W4-003', `Ground marker ${pin.endpoint} conflicts with wire net ${net}.`, pin.endpoint));
      derived[pin.ref][pin.pin] = groundNet;
      continue;
    }
    if (root === undefined) {
      errors.push(error('W4-003', `Pin ${pin.endpoint} is not connected to drawn geometry.`, pin.endpoint));
      continue;
    }
    derived[pin.ref][pin.pin] = net;
  }
  for (const ground of grounds) for (const wire of groundIncident.get(ground.endpoint) || []) attachedRoots.add(find(wire.id));
  for (const wire of wires) {
    const root = find(wire.id);
    if (!attachedRoots.has(root)) errors.push(error('W4-003', `Wire component ${root} has no drawn pin or ground terminal.`, `svg.wires.root-${root}`));
  }
  const netRoots = new Map();
  for (const [root, endpoints] of componentPins) {
    if (!endpoints.length) continue;
    for (const net of componentTitles.get(root) || []) {
      if (net === groundNet) continue;
      if (!netRoots.has(net)) netRoots.set(net, new Set());
      netRoots.get(net).add(root);
    }
  }
  for (const [net, roots] of netRoots) if (roots.size > 1) errors.push(error('W4-003', `Net ${net} has separate undotted components in the drawing.`, `svg.nets.${net}`));
  return derived;
}

function checkSuppliedNets(sourceNets, parts, errors) {
  if (!Array.isArray(sourceNets)) {
    errors.push(error('W4-002', 'Supplied circuit nets must be an array.', 'circuit.json.nets'));
    return;
  }
  const derived = deriveNets(parts), derivedByName = new Map(derived.map((net) => [net.name, net.endpoints]));
  const seen = new Set();
  for (const [index, record] of sourceNets.entries()) {
    if (!record || typeof record !== 'object' || !NET_NAME.test(record.name) || seen.has(record.name)) {
      errors.push(error('W4-002', `Supplied net ${index} is missing, invalid, or duplicated.`, `circuit.json.nets[${index}]`));
      continue;
    }
    seen.add(record.name);
    const expected = derivedByName.get(record.name);
    if (!expected) { errors.push(error('W4-002', `Supplied net ${record.name} has no rebuilt endpoints.`, `circuit.json.nets.${record.name}`)); continue; }
    for (const field of ['pins', 'endpoints']) {
      if (record[field] === undefined) continue;
      if (!Array.isArray(record[field])) { errors.push(error('W4-002', `Supplied net ${record.name}.${field} must be an array.`, `circuit.json.nets.${record.name}`)); continue; }
      const actual = new Set(record[field]), wanted = new Set(expected);
      if (actual.size !== record[field].length || actual.size !== wanted.size || [...wanted].some((endpoint) => !actual.has(endpoint))) {
        errors.push(error('W4-002', `Supplied net ${record.name}.${field} differs from rebuilt geometry.`, `circuit.json.nets.${record.name}.${field}`));
      }
    }
    if (record.pins === undefined && record.endpoints === undefined) errors.push(error('W4-002', `Supplied net ${record.name} has no endpoint list.`, `circuit.json.nets.${record.name}`));
  }
  for (const net of derived) if (!seen.has(net.name)) errors.push(error('W4-002', `Rebuilt net ${net.name} is missing from circuit.json.nets.`, `circuit.json.nets.${net.name}`));
}

function assembleCircuit(source, parts, derived, noConnect, errors) {
  const sourceParts = Array.isArray(source.parts) ? source.parts : [];
  const drawnByRef = new Map();
  for (const part of parts) {
    if (!part.ref || drawnByRef.has(part.ref)) errors.push(error('W4-002', `Drawing has a missing or duplicate part ref ${part.ref || '<empty>'}.`, 'svg.parts'));
    else drawnByRef.set(part.ref, part);
  }
  const sourceRefs = new Set(sourceParts.map((part) => part.ref));
  if (sourceRefs.size !== sourceParts.length) errors.push(error('W4-002', 'circuit.json contains duplicate part refs.', 'circuit.json.parts'));
  for (const ref of drawnByRef.keys()) if (!sourceRefs.has(ref)) errors.push(error('W4-002', `Drawing contains extra part ${ref}.`, `svg.parts.${ref}`));
  if (source.no_connect !== undefined && !Array.isArray(source.no_connect)) errors.push(error('W4-002', 'circuit.json no_connect must be an array.', 'circuit.json.no_connect'));
  const sourceNoConnect = Array.isArray(source.no_connect) ? [...source.no_connect] : [];
  const drawnNoConnect = new Set(noConnect.map((item) => item.endpoint));
  const sourceNoConnectSet = new Set(sourceNoConnect);
  if (sourceNoConnect.length !== sourceNoConnectSet.size) errors.push(error('W4-002', 'circuit.json contains duplicate no-connect endpoints.', 'circuit.json.no_connect'));
  if (drawnNoConnect.size !== sourceNoConnectSet.size || drawnNoConnect.size !== noConnect.length || [...drawnNoConnect].some((endpoint) => !sourceNoConnectSet.has(endpoint))) {
    errors.push(error('W4-002', 'Drawn no-connect markers do not equal circuit.json.', 'svg.no-connects'));
  }
  const rebuiltParts = [];
  for (const sourcePart of sourceParts) {
    const drawn = drawnByRef.get(sourcePart.ref);
    if (!drawn) { errors.push(error('W4-002', `Drawing is missing part ${sourcePart.ref}.`, sourcePart.ref)); continue; }
    if (drawn.type !== sourcePart.type) errors.push(error('W4-002', `Part ${sourcePart.ref} type differs from circuit.json.`, sourcePart.ref));
    let expectedValue;
    try { expectedValue = String(formatQuantity(sourcePart.value)); } catch (caught) { errors.push(error('W4-002', `Part ${sourcePart.ref} value cannot be formatted: ${caught.message}`, `${sourcePart.ref}.value`)); continue; }
    if (drawn.values.length !== 1 || drawn.valueText !== expectedValue) errors.push(error('W4-002', `Part ${sourcePart.ref} value label differs from circuit.json.`, `${sourcePart.ref}.value`));
    const sourcePins = sourcePart.pins || {};
    const expectedPins = new Set([...Object.keys(sourcePins), ...sourceNoConnect.filter((endpoint) => endpointRef(endpoint) === sourcePart.ref).map(endpointPin)]);
    const actualPins = new Set(drawn.pins.map((pin) => pin.pin));
    if (expectedPins.size !== actualPins.size || drawn.pins.length !== actualPins.size || [...expectedPins].some((pin) => !actualPins.has(pin))) errors.push(error('W4-002', `Part ${sourcePart.ref} pin geometry differs from circuit.json.`, sourcePart.ref));
    const nets = derived[sourcePart.ref] || {}, orderedPins = {};
    for (const pin of Object.keys(sourcePins)) {
      if (!Object.hasOwn(nets, pin)) errors.push(error('W4-002', `Could not rebuild net for ${sourcePart.ref}.${pin}.`, `${sourcePart.ref}.${pin}`));
      else orderedPins[pin] = nets[pin];
    }
    for (const pin of Object.keys(nets)) if (!Object.hasOwn(sourcePins, pin)) errors.push(error('W4-002', `Rebuilt extra pin ${sourcePart.ref}.${pin}.`, `${sourcePart.ref}.${pin}`));
    rebuiltParts.push({ ...sourcePart, pins: orderedPins });
  }
  const rebuilt = { ...source, parts: rebuiltParts };
  if (source.no_connect !== undefined) rebuilt.no_connect = sourceNoConnect;
  if (source.nets !== undefined) {
    checkSuppliedNets(source.nets, rebuiltParts, errors);
    // The supplied representation (pins versus endpoints) is retained only
    // after every listed endpoint has been checked against rebuilt geometry.
    rebuilt.nets = source.nets;
  }
  return rebuilt;
}

/**
 * Read the SVG itself and rebuild the pin/net assignments. This module does
 * not import the layout router or wire-semantics analyzer. Source metadata is
 * used only for non-geometric record fields and the final equality check;
 * drawn pin labels, wire titles, junctions, grounds, and markers supply the
 * electrical reconstruction.
 */
export function roundTripSchematic(svg, sourceCircuit) {
  const errors = [];
  try {
    if (typeof svg !== 'string' || !sourceCircuit || !Array.isArray(sourceCircuit.parts)) return failure([error('W4-001', 'An SVG and source circuit are required.', 'root')]);
    const root = parseXml(svg), rootAttrs = root.attrs, mode = rootAttrs['data-layout'];
    if (!['labeled-pin', 'series', 'rc', 'divider', 'wired'].includes(mode)) errors.push(error('W4-001', `Unsupported drawing layout mode ${mode || '<missing>'}.`, 'svg.data-layout'));
    const groundNet = rootAttrs['data-ground'];
    if (!NET_NAME.test(groundNet || '')) errors.push(error('W4-001', 'Drawing ground is missing or invalid.', 'svg.data-ground'));
    if (groundNet !== sourceCircuit.ground) errors.push(error('W4-002', 'Drawing ground does not equal circuit.json.', 'svg.data-ground'));
    const sourceHash = circuitHash(sourceCircuit);
    if (rootAttrs['data-circuit-hash'] && rootAttrs['data-circuit-hash'] !== sourceHash) errors.push(error('W4-002', 'Drawing hash does not equal circuit.json.', 'svg.data-circuit-hash'));
    const parts = readParts(root, errors);
    const wires = readWires(root, errors);
    const grounds = readMarkers(root, 'ground'), noConnect = readMarkers(root, 'no-connect'), dots = readDots(root);
    for (const item of [...grounds, ...noConnect]) if (!item.endpoint || !validPoint(item.point)) errors.push(error('W4-001', 'Ground/no-connect marker has incomplete geometry.', 'svg.markers'));
    for (const ground of grounds) if (ground.net && ground.net !== groundNet) errors.push(error('W4-003', `Ground marker ${ground.endpoint} has a conflicting net label.`, ground.endpoint));
    for (const dot of dots) if (!validPoint(dot) || (dot.net && !NET_NAME.test(dot.net))) errors.push(error('W4-001', 'Junction dot has incomplete or invalid geometry.', 'svg.junctions'));
    if (mode === 'labeled-pin') {
      if (wires.length || grounds.length || dots.length) errors.push(error('W4-003', 'Labeled-pin drawing contains physical wires, grounds, or junction dots.', 'svg'));
    } else if (parts.some((part) => part.netLabels.length)) {
      errors.push(error('W4-003', 'Wired drawing contains pin net labels; wired connections must come from geometry.', 'svg.parts'));
    }
    for (const part of parts) {
      if (!part.ref || !part.type || part.valueText === null || part.pins.some((pin) => !validPoint(pin.point))) errors.push(error('W4-001', `Part ${part.ref || '<unknown>'} has incomplete SVG geometry.`, part.ref || 'svg.parts'));
    }
    validateMarkers(parts, grounds, noConnect, errors);
    if (errors.length) return failure(errors);
    const derived = mode === 'labeled-pin' ? deriveLabeled(parts, noConnect, errors) : deriveWired(parts, wires, grounds, dots, noConnect, groundNet, errors);
    const rebuilt = assembleCircuit(sourceCircuit, parts, derived, noConnect, errors);
    if (!errors.length && JSON.stringify(rebuilt) !== JSON.stringify(sourceCircuit)) errors.push(error('W4-002', 'Rebuilt geometry does not equal circuit.json.', 'circuit.json'));
    if (errors.length) return failure(errors);
    return { ok: true, circuit: rebuilt, errors: [], mode };
  } catch (caught) {
    return failure([...errors, error('W4-001', `Could not read drawing geometry: ${caught.message}`, 'svg')]);
  }
}
