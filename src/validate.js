import { circuitHash, deriveNets, finding, normalizeCircuit, PART_TYPES, partPinNames, pinoutEntries, REF_PATTERN, NET_PATTERN, SCHEMA } from './model.js';
import { parseQuantity } from './units.js';
import { getTscircuitVariant, resolveLibraryPinMap } from './tscircuit.js';

function isPlainObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

function checkNoConnect(input, circuit, errors) {
  const allowed = new Set();
  if (input.no_connect === undefined) return allowed;
  if (!Array.isArray(input.no_connect)) {
    errors.push(finding('NC-001', 'error', 'no_connect must be an array of REF.PIN endpoints.', 'no_connect', 'string[]', input.no_connect, 'Use for example ["R1.b"].'));
    return allowed;
  }
  const seen = new Set();
  input.no_connect.forEach((entry, index) => {
    const where = `no_connect[${index}]`;
    if (typeof entry !== 'string') {
      errors.push(finding('NC-002', 'error', 'Each no_connect entry must be a REF.PIN string.', where, 'for example "R1.b"', entry, 'Use a string endpoint.'));
      return;
    }
    const match = entry.match(/^([^.]+)\.(.+)$/);
    if (!match) {
      errors.push(finding('NC-003', 'error', 'Invalid no_connect endpoint.', where, 'REF.PIN', entry, 'Use for example "R1.b".'));
      return;
    }
    const endpoint = `${match[1]}.${match[2]}`;
    if (seen.has(endpoint)) errors.push(finding('NC-004', 'error', 'Duplicate no_connect endpoint.', where, 'unique endpoint', endpoint, 'Remove the duplicate entry.'));
    seen.add(endpoint);
    allowed.add(endpoint);
    const part = circuit.parts.find((item) => item.ref === match[1]);
    if (!part) {
      errors.push(finding('NC-005', 'error', 'no_connect refers to an unknown part.', where, 'an existing part reference', match[1], 'Correct the reference or remove the entry.'));
      return;
    }
    const pins = partPinNames(part, { includeOptional: true });
    if (!pins.includes(match[2])) {
      errors.push(finding('NC-006', 'error', 'no_connect refers to an unknown pin.', where, pins.length ? pins.join(', ') : 'a pin listed in properties.pinout', endpoint, 'Use a documented pin for this part.'));
      return;
    }
    if (part.pins[match[2]] !== undefined) errors.push(finding('NC-007', 'error', 'A no_connect pin is already assigned to a net.', where, 'an unconnected pin', `${endpoint} → ${part.pins[match[2]]}`, 'Remove the pin assignment or the no_connect entry.'));
  });
  return allowed;
}

function checkSymbolVariant(part, where, errors) {
  const spec = PART_TYPES[part.type];
  if (!spec) return;
  const id = part.properties?.symbol_variant;
  if (id === undefined) {
    if (spec.librarySymbol) errors.push(finding('LIB-001', 'error', 'A library_symbol part needs properties.symbol_variant.', `${where}.properties.symbol_variant`, 'a pinned tscircuit variant ID', id, 'Choose a variant from the symbol catalog; do not invent a pin mapping.'));
    return;
  }
  const variant = getTscircuitVariant(id);
  if (!variant) {
    errors.push(finding('LIB-001', 'error', `Unknown tscircuit symbol variant “${id}”.`, `${where}.properties.symbol_variant`, 'a pinned catalog ID', id, 'Choose an ID from the 445-variant catalog.'));
    return;
  }
  const resolved = resolveLibraryPinMap(part, variant);
  if (resolved.ok) return;
  for (const item of resolved.issues) errors.push(finding('LIB-002', 'error', item.message, `${where}.properties`, 'an explicit, complete pin mapping', id, item.fix));
}

function checkRatings(ratings, ref, errors) {
  if (ratings === undefined) return;
  if (!isPlainObject(ratings)) {
    errors.push(finding('RATE-001', 'error', 'Ratings must be an object.', ref, 'rating object', typeof ratings, 'Use keys such as {"power_W": 0.25}.'));
    return;
  }
  const visit = (value, path) => {
    if (typeof value === 'number' && (!Number.isFinite(value) || value < 0)) errors.push(finding('RATE-002', 'error', 'Rating numbers must be finite and non-negative.', `${ref}.${path}`, 'finite number ≥ 0', value, 'Correct the rating or mark it UNKNOWN by removing it.'));
    if (isPlainObject(value)) Object.entries(value).forEach(([key, child]) => visit(child, `${path}.${key}`));
    if (Array.isArray(value)) value.forEach((child, index) => visit(child, `${path}.${index}`));
  };
  visit(ratings, 'rating');
}

function checkSuppliedNets(input, circuit, nets, errors) {
  if (input.nets === undefined) return;
  if (!Array.isArray(input.nets)) {
    errors.push(finding('NET-012', 'error', 'Nets must be an array when supplied.', 'nets', 'net[]', typeof input.nets, 'Use an array of {name, pins[]} records or omit nets.'));
    return;
  }
  const names = new Set(), listed = new Set(), derived = new Set(nets.map((net) => net.name));
  input.nets.forEach((net, index) => {
    if (!net || typeof net !== 'object' || Array.isArray(net)) return;
    if (typeof net.name !== 'string' || !NET_PATTERN.test(net.name)) {
      errors.push(finding('NET-007', 'error', 'Supplied net has an invalid name.', `nets[${index}].name`, 'a valid net name', net.name, 'Use a non-empty net name with letters, numbers, _, +, -, or .'));
    } else {
      if (names.has(net.name)) errors.push(finding('NET-011', 'error', 'Duplicate supplied net name.', `nets[${index}].name`, 'unique net name', net.name, 'Merge or rename the duplicate net.'));
      names.add(net.name);
    }
    const endpoints = Array.isArray(net.pins) ? net.pins : net.endpoints;
    if (!Array.isArray(endpoints)) return;
    if (endpoints.length === 0) errors.push(finding('NET-008', 'error', 'Supplied net has no endpoints.', `nets[${index}]`, 'at least one REF.PIN endpoint', net, 'Connect the net or remove the empty record; do not silently discard it.'));
    for (const endpoint of endpoints) {
      const match = String(endpoint).match(/^([^.]+)\.(.+)$/);
      if (match) listed.add(`${match[1]}.${match[2]}`);
    }
  });
  for (const name of names) if (!derived.has(name)) errors.push(finding('NET-009', 'error', 'Supplied net is not represented by any part pin.', `nets.${name}`, 'at least one endpoint', name, 'Connect a part pin or remove the unused net record.'));
  for (const part of circuit.parts) {
    if (typeof part.ref !== 'string') continue;
    for (const pin of Object.keys(part.pins || {})) {
      const endpoint = `${part.ref}.${pin}`;
      if (!listed.has(endpoint)) errors.push(finding('NET-010', 'error', 'Part pin is omitted from the supplied nets array.', endpoint, 'one entry in nets[].pins', endpoint, 'Add the pin to its net or remove the nets array and use part pins only.'));
    }
  }
}

export function validateCircuit(input) {
  const { circuit, errors: normalizationErrors, parts: normalizedParts } = normalizeCircuit(input);
  const errors = [...normalizationErrors];
  const warnings = [];
  const notes = [];
  if (!circuit) return { ok: false, circuit: null, errors, warnings, notes, nets: [], hash: null };
  if (circuit.schema !== SCHEMA) errors.push(finding('SCHEMA-001', 'error', `Unsupported schema “${circuit.schema}”.`, 'schema', SCHEMA, circuit.schema, `Use schema “${SCHEMA}”.`));
  if (typeof circuit.title !== 'string' || !circuit.title.trim()) errors.push(finding('TITLE-001', 'error', 'Circuit title is required.', 'title', 'non-empty string', circuit.title, 'Add a descriptive title.'));
  if (typeof circuit.revision !== 'string' || !circuit.revision.trim()) errors.push(finding('REV-001', 'error', 'Circuit revision is required.', 'revision', 'non-empty string', circuit.revision, 'Add a revision such as A or B.'));
  if (typeof circuit.ground !== 'string' || !NET_PATTERN.test(circuit.ground)) errors.push(finding('GND-001', 'error', 'A valid ground net name is required.', 'ground', 'for example GND or 0', circuit.ground, 'Set the ground field to the net used for 0 V.'));
  if (!Array.isArray(circuit.parts) || circuit.parts.length === 0) errors.push(finding('PART-001', 'error', 'At least one part is required.', 'parts', 'non-empty array', circuit.parts, 'Add parts or paste a valid netlist.'));
  if (circuit.questions !== undefined && (!Array.isArray(circuit.questions) || circuit.questions.some((q) => typeof q !== 'string'))) errors.push(finding('QUEST-001', 'error', 'Questions must be an array of strings.', 'questions', 'string[]', circuit.questions, 'Use questions: ["What supply voltage?"].'));

  const noConnect = checkNoConnect(input, circuit, errors);
  const refs = new Map();
  circuit.parts.forEach((part, index) => {
    const where = part.ref ?? `parts[${index}]`;
    if (typeof part.ref !== 'string' || !REF_PATTERN.test(part.ref)) errors.push(finding('REF-001', 'error', 'Invalid or missing reference designator.', where, 'for example R1, C2, U1', part.ref, 'Use 1–3 uppercase letters followed by 1–3 digits.'));
    if (refs.has(part.ref)) errors.push(finding('REF-002', 'error', 'Duplicate reference designator.', part.ref, 'unique ref', `parts ${refs.get(part.ref)} and ${index + 1}`, 'Give every part a unique ref.'));
    else refs.set(part.ref, index + 1);
    const spec = PART_TYPES[part.type];
    if (!spec) {
      errors.push(finding('TYPE-001', 'error', 'Unknown or missing part type.', where, Object.keys(PART_TYPES).join(', '), part.type, 'Choose a supported type or request explicit support.'));
      return;
    }
    const expectedPrefix = spec.prefix;
    if (typeof part.ref === 'string' && !part.ref.startsWith(expectedPrefix)) errors.push(finding('REF-003', 'error', `Reference does not match the ${part.type} prefix “${expectedPrefix}”.`, where, `${expectedPrefix}…`, part.ref, 'Rename the ref everywhere it is used.'));
    checkSymbolVariant(part, where, errors);
    const dynamicPinout = spec.dynamicPins ? pinoutEntries(part, { allowEmpty: Boolean(spec.librarySymbol) }) : null;
    if (spec.dynamicPins && !dynamicPinout) errors.push(finding('IC-001', 'error', `${part.type} needs an explicit properties.pinout table.`, `${where}.properties.pinout`, spec.librarySymbol ? 'an array of explicit port mappings (empty only for a port-less variant)' : 'a non-empty array of unique pin names', part.properties?.pinout ?? 'missing', spec.librarySymbol ? 'Map every library port to a unique pin, or use an empty array only when the variant has no ports.' : 'Supply the real pin numbers from the datasheet; do not guess them.'));
    const requiredPins = spec.dynamicPins ? dynamicPinout?.map((entry) => entry.name) || [] : spec.pins;
    const expectedPins = new Set(spec.dynamicPins ? requiredPins : partPinNames(part, { includeOptional: true }));
    const actualPins = new Set(Object.keys(part.pins || {}));
    if (!spec.dynamicPins || dynamicPinout) {
      for (const pin of requiredPins) if (!actualPins.has(pin) && !noConnect.has(`${part.ref}.${pin}`)) errors.push(finding('PIN-001', 'error', `Missing pin “${pin}”.`, where, requiredPins.join(', '), [...actualPins].join(', ') || 'none', `Add pins.${pin} = "NET" or list ${part.ref}.${pin} in no_connect.`));
      for (const pin of actualPins) if (!expectedPins.has(pin)) errors.push(finding('PIN-002', 'error', `Unknown pin “${pin}” for ${part.type}.`, `${where}.${pin}`, [...expectedPins].join(', '), pin, 'Remove the pin or choose the correct part type.'));
    }
    const usedNets = new Map();
    for (const [pin, net] of Object.entries(part.pins || {})) {
      if (typeof net !== 'string' || !NET_PATTERN.test(net)) errors.push(finding('NET-005', 'error', 'Pin has an invalid net name.', `${where}.${pin}`, 'for example VCC, N1, GND', net, 'Use a non-empty net name with letters, numbers, _, +, -, or .'));
      if (usedNets.has(net)) errors.push(finding('SHORT-001', 'error', 'Two pins of one part are shorted together.', `${where}.${pin}`, 'distinct nets', `${usedNets.get(net)} and ${pin} both use ${net}`, 'Check the intended connection; do not short a component unless deliberate.'));
      else usedNets.set(net, pin);
    }
    if (part.value === undefined || part.value === null || part.value === '') errors.push(finding('VALUE-001', 'error', 'Part value is required.', where, spec.dimension ? `${spec.dimension} quantity` : 'text value', part.value, spec.dimension ? `Add {number: …, unit: "…"} with ${spec.dimension}.` : 'Add a text value such as {text: "red"}.'));
    else if (spec.dimension) {
      try {
        const quantity = parseQuantity(part.value, spec.dimension);
        if (['resistor', 'capacitor', 'capacitor_polar', 'inductor'].includes(part.type) && !(quantity.si > 0)) {
          errors.push(finding('VALUE-005', 'error', `${part.type} value must be greater than zero.`, where, 'positive quantity', part.value, 'Correct the value; do not use a negative or zero passive component.'));
        }
      } catch (error) { errors.push(finding('VALUE-002', 'error', error.message, where, spec.dimension, part.value, 'Correct the number or unit; no fallback will be used.')); }
    } else if (!(isPlainObject(part.value) && typeof part.value.text === 'string' && part.value.text.trim())) {
      errors.push(finding('VALUE-003', 'error', 'This part needs a text value.', where, '{text: "…"}', part.value, 'For example {text: "SPST"} or {text: "red"}.'));
    }
    if (part.provenance === undefined || part.provenance === null || part.provenance === '') errors.push(finding('PROV-001', 'error', 'Part provenance is required.', where, 'source of this part and its values', part.provenance, 'For example "User input" or "Datasheet XYZ p.4".'));
    checkRatings(part.rating, where, errors);
  });

  const nets = deriveNets(circuit.parts);
  checkSuppliedNets(input, circuit, nets, errors);
  const groundNet = nets.find((net) => net.name === circuit.ground);
  if (!groundNet) errors.push(finding('GND-002', 'error', 'No part pin uses the declared ground net.', 'ground', `${circuit.ground} endpoints`, 'none', `Connect a source or part pin to ${circuit.ground}.`));
  for (const net of nets) {
    if (net.endpoints.length === 1 && net.name !== circuit.ground) errors.push(finding('NET-006', 'error', 'Net has only one pin.', net.name, 'at least two pins or an explicit port', net.endpoints[0], 'Connect another pin or mark the pin intentionally unconnected in the design review.'));
    if (net.endpoints.length === 1 && net.name === circuit.ground) warnings.push(finding('GND-003', 'warning', 'Ground net has only one pin.', net.name, 'at least two ground references', net.endpoints[0], 'Confirm that this is intentional.'));
  }
  const hasSource = circuit.parts.some((part) => ['battery', 'dc_source', 'ac_source'].includes(part.type));
  if (!hasSource) warnings.push(finding('SIM-001', 'warning', 'No voltage source was found.', 'circuit', 'battery, dc_source, or ac_source for simulation', 'none', 'Add a source if you want DC, AC, or transient simulation.'));
  if (circuit.parts.some((part) => part.value && typeof part.value === 'object' && part.value.number !== undefined && !PART_TYPES[part.type]?.dimension)) notes.push(finding('VALUE-004', 'note', 'A numeric value on a non-quantity part was preserved for the manual.', 'circuit', 'text value where appropriate', 'numeric value', 'Review the part record.'));
  return { ok: errors.length === 0, circuit, errors, warnings, notes, nets, hash: circuitHash(circuit) };
}

export function assertValidCircuit(input) {
  const report = validateCircuit(input);
  if (!report.ok) {
    const error = new Error(`Circuit validation failed with ${report.errors.length} error(s).`);
    error.report = report;
    throw error;
  }
  return report;
}
