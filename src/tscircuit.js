import { PART_TYPES } from './model.js';
import { TSCIRCUIT_LIBRARY, TSCIRCUIT_SYMBOLS } from './tscircuit-catalog.js';

export const LIBRARY_SCALE = 120;
export const LIBRARY_SOURCE = TSCIRCUIT_LIBRARY.source;

const TERMINAL_RULES = {
  resistor: { a: ['a', '1'], b: ['b', '2'] },
  capacitor: { a: ['a', '1', 'pos'], b: ['b', '2', 'neg'] },
  capacitor_polar: { '+': ['+', 'pos'], '-': ['-', 'neg'] },
  // In the pinned battery artwork, port 1 meets the long (positive) plate and
  // port 2 meets the short (negative) plate in every orientation. Inductors
  // are non-polarized two-terminal parts; their numeric ports are end labels.
  battery: { p: ['p', '1'], n: ['n', '2'] },
  inductor: { a: ['a', '1'], b: ['b', '2'] },
  switch: { a: ['a', '1'], b: ['b', '2'] },
  fuse: { a: ['a', '1'], b: ['b', '2'] },
  speaker: { a: ['a', 'pos'], b: ['b', 'neg'] },
  npn: { B: ['B', 'base'], C: ['C', 'collector'], E: ['E', 'emitter'] },
  pnp: { B: ['B', 'base'], C: ['C', 'collector'], E: ['E', 'emitter'] },
  nmos: { G: ['G', 'gate'], D: ['D', 'drain'], S: ['S', 'source'] },
  pmos: { G: ['G', 'gate'], D: ['D', 'drain'], S: ['S', 'source'] },
  jfet: { G: ['G', 'gate'], D: ['D', 'drain'], S: ['S', 'source'] },
  testpoint: { 1: ['1'] },
  port: { 1: ['1'] },
};

const SEMICONDUCTOR_RULES = {
  diode: { a: ['a', 'pos', 'anode'], k: ['k', 'neg', 'cathode'] },
  led: { a: ['a', 'pos', 'anode'], k: ['k', 'neg', 'cathode'] },
  zener: { a: ['a', 'pos', 'anode'], k: ['k', 'neg', 'cathode'] },
};
Object.assign(TERMINAL_RULES, SEMICONDUCTOR_RULES);

// These are drawing adapters, not claims that every library symbol is the same
// electrical component. Families without an unambiguous mapping use the generic
// library_symbol record and an explicit port-to-pin table.
const FAMILY_RULES = [
  { test: /^(resistor|resistor_sm|resistor_xs|boxresistor|boxresistor_sm|boxresistor_small|boxresistor_xs)$/, types: ['resistor'] },
  { test: /^(capacitor|capacitor_sm|capacitor_xs)$/, types: ['capacitor'] },
  { test: /^capacitor_polarized$/, types: ['capacitor_polar'] },
  { test: /^battery$/, types: ['battery'] },
  { test: /^inductor$/, types: ['inductor'] },
  { test: /^(diode|diode_sm|diode_xs|avalanche_diode|avalanche_diode_sm|avalanche_diode_xs|backward_diode|constant_current_diode|filled_diode|gunn_diode|laser_diode|photodiode|rectifier_diode|schottky_diode|step_recovery_diode|tunnel_diode|varactor_diode)$/, types: ['diode'] },
  { test: /^(led|led_sm|led_xs)$/, types: ['led'] },
  { test: /^(zener_diode|zener_diode_sm|zener_diode_xs)$/, types: ['zener'] },
  { test: /^(npn_bipolar_transistor|npn_bipolar_transistor_uncircled)$/, types: ['npn'] },
  { test: /^(pnp_bipolar_transistor|pnp_bipolar_transistor_uncircled)$/, types: ['pnp'] },
  { test: /^n_channel_.*mosfet/, types: ['nmos'] },
  { test: /^p_channel_.*mosfet/, types: ['pmos'] },
  { test: /^(njfet_transistor|pjfet_transistor)$/, types: ['jfet'] },
  { test: /switch|push_button|mushroom_head/, types: ['switch'] },
  { test: /^fuse$/, types: ['fuse'] },
  { test: /^speaker$/, types: ['speaker'] },
  { test: /^testpoint$/, types: ['testpoint'] },
  { test: /^(ground|digital_ground|tilted_ground|vcc|rail)$/, types: ['port'] },
];

export function getTscircuitVariant(id) {
  return typeof id === 'string' && TSCIRCUIT_SYMBOLS[id] ? TSCIRCUIT_SYMBOLS[id] : null;
}

export function variantForPart(part) {
  return getTscircuitVariant(part?.properties?.symbol_variant);
}

export function familyCandidates(family) {
  return FAMILY_RULES.find((rule) => rule.test.test(family))?.types || [];
}

export function suggestedPartType(variant) {
  if (!variant) return null;
  const candidates = familyCandidates(variant.family);
  for (const type of candidates) {
    const rules = TERMINAL_RULES[type];
    if (!rules || !PART_TYPES[type]) continue;
    const result = mapFixedPart(type, variant);
    if (result.ok) return type;
  }
  return 'library_symbol';
}

function issue(message, fix) { return { message, fix }; }

function mapFixedPart(type, variant) {
  const candidates = familyCandidates(variant.family);
  if (!candidates.includes(type)) {
    return { ok: false, issues: [issue(`The ${variant.name} family is not mapped to ${type}.`, 'Choose a compatible CircuitLens part type or use library_symbol with an explicit pinout.')] };
  }
  const rules = TERMINAL_RULES[type];
  if (!rules) return { ok: false, issues: [issue(`No fixed pin mapping exists for ${type}.`, 'Use library_symbol with an explicit pinout.')] };
  const expected = PART_TYPES[type].pins;
  const ports = variant.ports || [];
  if (ports.length !== expected.length) {
    return { ok: false, issues: [issue(`${variant.name} has ${ports.length} ports; ${type} needs ${expected.length}.`, 'Use library_symbol and supply every port in properties.pinout.')] };
  }
  const used = new Set();
  const mappings = [];
  for (const pin of expected) {
    const aliases = rules[pin];
    if (!aliases) return { ok: false, issues: [issue(`No pin rule exists for ${type}.${pin}.`, 'Use library_symbol with an explicit pinout.')] };
    let found = null;
    for (const alias of aliases) {
      const matches = ports.map((port, index) => ({ port, index })).filter(({ port, index }) => !used.has(index) && port.labels.includes(alias));
      if (matches.length > 1) return { ok: false, issues: [issue(`Pin label “${alias}” is ambiguous in ${variant.name}.`, 'Use library_symbol with an explicit pinout.')] };
      if (matches.length === 1) { found = matches[0]; break; }
    }
    if (!found) return { ok: false, issues: [issue(`No unambiguous library port for ${type}.${pin}.`, 'Use library_symbol and name the port explicitly in properties.pinout.')] };
    used.add(found.index);
    mappings.push({ pin, portIndex: found.index, port: found.port });
  }
  if (used.size !== ports.length) return { ok: false, issues: [issue(`Not every port in ${variant.name} has a CircuitLens pin.`, 'Use library_symbol with a complete pinout.')] };
  return { ok: true, mappings };
}

function explicitMappings(part, variant) {
  const raw = part?.properties?.pinout;
  if (!Array.isArray(raw)) return { ok: false, issues: [issue('A symbol variant needs an explicit properties.pinout array.', 'Add one entry per library port, for example {name:"input",port:"1"}.')] };
  const labels = new Map();
  const ambiguous = new Set();
  variant.ports.forEach((port, index) => {
    for (const label of port.labels) {
      if (labels.has(label) && labels.get(label) !== index) ambiguous.add(label);
      else labels.set(label, index);
    }
  });
  const used = new Set();
  const mappings = [];
  const issues = [];
  const names = new Set();
  for (const entry of raw) {
    const name = typeof entry === 'string' ? entry : entry?.name;
    const portLabel = typeof entry === 'object' && entry !== null ? entry.port : undefined;
    if (typeof name !== 'string' || !name.trim() || /[.\s]/.test(name) || names.has(name)) {
      issues.push(issue('Each explicit pinout entry needs a unique, dot-free pin name.', 'Use entries such as {name:"input",port:"1"}.'));
      continue;
    }
    names.add(name);
    if (typeof portLabel !== 'string' || !portLabel || ambiguous.has(portLabel) || !labels.has(portLabel)) {
      issues.push(issue(`Pin ${name} has an unknown or ambiguous library port “${portLabel}”.`, 'Use a port label supplied by this variant, preferably its first/canonical label.'));
      continue;
    }
    const portIndex = labels.get(portLabel);
    if (used.has(portIndex)) {
      issues.push(issue(`Library port “${portLabel}” is mapped more than once.`, 'Give each library port exactly one CircuitLens pin.'));
      continue;
    }
    used.add(portIndex);
    mappings.push({ pin: name, portIndex, port: variant.ports[portIndex] });
  }
  if (used.size !== variant.ports.length) issues.push(issue(`The pinout maps ${used.size} of ${variant.ports.length} ports in ${variant.name}.`, 'Map every port exactly once; do not silently drop a connection.'));
  return issues.length ? { ok: false, issues } : { ok: true, mappings };
}

export function resolveLibraryPinMap(part, variant = variantForPart(part)) {
  if (!variant) return { ok: false, issues: [issue('Unknown tscircuit symbol variant.', 'Choose a variant from the pinned catalog.')] };
  const dynamic = part?.type === 'library_symbol' || ['ic', 'ic_unit', 'connector'].includes(part?.type);
  if (dynamic || Array.isArray(part?.properties?.pinout)) {
    const resolved = explicitMappings(part, variant);
    if (!resolved.ok || dynamic) return resolved;
    // A fixed CircuitLens type keeps its documented pins. An explicit pinout
    // may override only the library-port choice, never add or rename a pin.
    const spec = PART_TYPES[part.type];
    if (!spec) return { ok: false, issues: [issue(`Unknown CircuitLens part type ${part.type}.`, 'Choose a documented part type.')] };
    const allowed = new Set([...spec.pins, ...(spec.optionalPins || []).filter((pin) => part.pins?.[pin] !== undefined)]);
    const mapped = new Set(resolved.mappings.map((mapping) => mapping.pin));
    const issues = [];
    for (const pin of spec.pins) if (!mapped.has(pin)) issues.push(issue(`The explicit mapping does not include ${part.type}.${pin}.`, 'Map every required CircuitLens pin to a library port.'));
    for (const pin of mapped) if (!allowed.has(pin)) issues.push(issue(`The explicit mapping names unknown pin ${pin}.`, 'Use the documented pins for this CircuitLens part type.'));
    return issues.length ? { ok: false, issues } : resolved;
  }
  return mapFixedPart(part?.type, variant);
}

export function libraryPoint(point, center, scale = LIBRARY_SCALE) {
  return { x: (point.x - center.x) * scale, y: (center.y - point.y) * scale };
}

export function libraryLocalPins(part, variant = variantForPart(part)) {
  const resolved = resolveLibraryPinMap(part, variant);
  if (!resolved.ok) return {};
  const result = {};
  for (const mapping of resolved.mappings) result[mapping.pin] = libraryPoint(mapping.port, variant.center);
  return result;
}

export function libraryBounds(variant) {
  const points = [];
  for (const primitive of variant.primitives) {
    if (primitive.type === 'text' && ['{REF}', '{VAL}'].includes(primitive.text)) continue;
    if (primitive.type === 'path') points.push(...primitive.points.map((point) => libraryPoint(point, variant.center)));
    if (primitive.type === 'circle') {
      const center = libraryPoint(primitive, variant.center);
      const radius = primitive.radius * LIBRARY_SCALE;
      points.push({ x: center.x - radius, y: center.y - radius }, { x: center.x + radius, y: center.y + radius });
    }
    if (primitive.type === 'text') {
      const center = libraryPoint(primitive, variant.center);
      const fontSize = (primitive.fontSize || 0.1) * LIBRARY_SCALE;
      points.push({ x: center.x - fontSize * primitive.text.length * 0.3, y: center.y - fontSize }, { x: center.x + fontSize * primitive.text.length * 0.3, y: center.y + fontSize });
    }
  }
  for (const port of variant.ports) points.push(libraryPoint(port, variant.center));
  if (!points.length) return { minX: -60, maxX: 60, minY: -60, maxY: 60, width: 120, height: 120 };
  const minX = Math.min(...points.map((point) => point.x)), maxX = Math.max(...points.map((point) => point.x));
  const minY = Math.min(...points.map((point) => point.y)), maxY = Math.max(...points.map((point) => point.y));
  return { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY };
}

export function catalogVariants() {
  return Object.values(TSCIRCUIT_SYMBOLS);
}
