import { parseQuantity } from './units.js';

export const SCHEMA = 'circuitlens/1';
export const REF_PATTERN = /^[A-Z]{1,3}[0-9]{1,3}[A-Z]?$/;
export const NET_PATTERN = /^[A-Za-z_][A-Za-z0-9_+.-]*$/;

export const PART_TYPES = {
  resistor: { pins: ['a', 'b'], dimension: 'resistance', prefix: 'R', spice: 'R' },
  capacitor: { pins: ['a', 'b'], dimension: 'capacitance', prefix: 'C', spice: 'C' },
  capacitor_polar: { pins: ['+', '-'], dimension: 'capacitance', prefix: 'C', spice: 'C' },
  inductor: { pins: ['a', 'b'], dimension: 'inductance', prefix: 'L', spice: 'L' },
  diode: { pins: ['a', 'k'], dimension: null, prefix: 'D', spice: 'D' },
  led: { pins: ['a', 'k'], dimension: null, prefix: 'D', spice: 'D' },
  zener: { pins: ['a', 'k'], dimension: 'voltage', prefix: 'D', spice: 'D' },
  bridge: { pins: ['ac1', 'ac2', '+', '-'], dimension: null, prefix: 'D', spice: null },
  battery: { pins: ['p', 'n'], dimension: 'voltage', prefix: 'V', spice: 'V' },
  dc_source: { pins: ['p', 'n'], dimension: 'voltage', prefix: 'V', spice: 'V' },
  ac_source: { pins: ['p', 'n'], dimension: 'voltage', prefix: 'V', spice: 'V' },
  current_source: { pins: ['p', 'n'], dimension: 'current', prefix: 'I', spice: 'I' },
  switch: { pins: ['a', 'b'], dimension: null, prefix: 'S', spice: 'S' },
  fuse: { pins: ['a', 'b'], dimension: null, prefix: 'F', spice: null },
  speaker: { pins: ['a', 'b'], dimension: 'resistance', prefix: 'SPK', spice: null },
  microphone: { pins: ['a', 'b'], dimension: null, prefix: 'MIC', spice: null },
  potentiometer: { pins: ['a', 'b', 'w'], dimension: 'resistance', prefix: 'R', spice: 'R' },
  npn: { pins: ['B', 'C', 'E'], dimension: null, prefix: 'Q', spice: 'Q' },
  pnp: { pins: ['B', 'C', 'E'], dimension: null, prefix: 'Q', spice: 'Q' },
  nmos: { pins: ['G', 'D', 'S'], dimension: null, prefix: 'M', spice: 'M' },
  pmos: { pins: ['G', 'D', 'S'], dimension: null, prefix: 'M', spice: 'M' },
  jfet: { pins: ['G', 'D', 'S'], dimension: null, prefix: 'J', spice: null },
  opamp: { pins: ['in+', 'in-', 'out', 'VCC', 'VEE'], dimension: null, prefix: 'U', spice: 'X' },
  ic: { pins: [], dimension: null, prefix: 'U', spice: null, dynamicPins: true },
  ic_unit: { pins: [], dimension: null, prefix: 'U', spice: null, dynamicPins: true },
  // A generic drawing record for a library symbol whose electrical pins are
  // explicitly supplied by the user. X is only a reference prefix, not a
  // claim about the symbol's electrical function.
  library_symbol: { pins: [], dimension: null, prefix: 'X', spice: null, dynamicPins: true, librarySymbol: true },
  transformer: { pins: ['p1', 'p2', 's1', 's2'], optionalPins: ['CT'], dimension: null, prefix: 'T', spice: 'K' },
  transformer_ct: { pins: ['p1', 'p2', 'CT', 's1', 's2'], dimension: null, prefix: 'T', spice: 'K' },
  relay: { pins: ['coil+', 'coil-', 'sw1', 'sw2'], dimension: null, prefix: 'K', spice: null },
  port: { pins: ['1'], dimension: null, prefix: 'J', spice: null },
  connector: { pins: [], dimension: null, prefix: 'J', spice: null, dynamicPins: true },
  testpoint: { pins: ['1'], dimension: null, prefix: 'TP', spice: null },
};

// An IC or connector pin table is supplied by the user. In particular, never
// invent physical pin numbers for a generic IC box.
export function pinoutEntries(part, { allowEmpty = false } = {}) {
  const raw = part?.properties?.pinout;
  if (!Array.isArray(raw) || (!allowEmpty && raw.length === 0)) return null;
  const entries = [];
  const seen = new Set();
  for (const entry of raw) {
    const name = typeof entry === 'string' ? entry : entry && typeof entry === 'object' ? entry.name : null;
    if (typeof name !== 'string' || !name.trim() || /[.\s]/.test(name)) return null;
    const clean = name.trim();
    if (seen.has(clean)) return null;
    seen.add(clean);
    entries.push(typeof entry === 'string' ? { name: clean } : { ...entry, name: clean });
  }
  return entries;
}

export function partPinNames(part, { includeOptional = false } = {}) {
  const spec = PART_TYPES[part?.type];
  if (!spec) return [];
  if (spec.dynamicPins) return pinoutEntries(part, { allowEmpty: Boolean(spec.librarySymbol) })?.map((entry) => entry.name) || [];
  const optional = (spec.optionalPins || []).filter((pin) => includeOptional || part?.pins?.[pin] !== undefined);
  return [...spec.pins, ...optional];
}

const TOP_FIELDS = new Set(['schema', 'title', 'name', 'revision', 'description', 'ground', 'parts', 'components', 'nets', 'no_connect', 'source', 'questions', 'properties', 'simulation']);
const PART_FIELDS = new Set(['ref', 'id', 'type', 'kind', 'value', 'pins', 'purpose', 'rating', 'ratings', 'provenance', 'notes', 'label', 'stage', 'properties', 'model', 'waveform', 'datasheet']);
const NET_FIELDS = new Set(['name', 'pins', 'endpoints']);

export function finding(rule, severity, message, where, expected, found, fix) {
  return { rule, severity, message, where, expected, found, fix };
}

function normalizePart(part, index) {
  if (!part || typeof part !== 'object' || Array.isArray(part)) return { raw: part, index };
  const ref = part.ref ?? part.id;
  const type = part.type ?? part.kind;
  const spec = PART_TYPES[type];
  let value = part.value;
  let valueError = null;
  if (typeof value === 'string' && spec?.dimension) {
    try { value = parseQuantity(value, spec.dimension); } catch (error) { valueError = error.message; }
  } else if (typeof value === 'string' && spec && !spec.dimension) {
    value = { text: value };
  } else if (value && typeof value === 'object' && 'number' in value && spec?.dimension) {
    try { value = parseQuantity(value, spec.dimension); } catch (error) { valueError = error.message; }
  }
  return {
    raw: part,
    ref, type, value, valueError,
    pins: part.pins && typeof part.pins === 'object' && !Array.isArray(part.pins) ? { ...part.pins } : {},
    purpose: part.purpose, rating: part.rating ?? part.ratings,
    provenance: part.provenance, notes: part.notes, label: part.label, stage: part.stage,
    properties: part.properties, model: part.model, waveform: part.waveform, datasheet: part.datasheet,
    _index: index,
  };
}

export function deriveNets(parts) {
  const nets = new Map();
  for (const part of parts) {
    for (const [pin, net] of Object.entries(part.pins || {})) {
      if (!nets.has(net)) nets.set(net, []);
      nets.get(net).push(`${part.ref}.${pin}`);
    }
  }
  return [...nets.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, endpoints]) => ({ name, endpoints }));
}

export function normalizeCircuit(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { circuit: null, errors: [finding('JSON-001', 'error', 'Circuit input must be a JSON object.', 'root', 'object', typeof input, 'Paste a circuit JSON object.')] };
  const errors = [];
  for (const key of Object.keys(input)) {
    if (!TOP_FIELDS.has(key)) errors.push(finding('JSON-002', 'error', `Unknown top-level field “${key}”.`, key, 'a documented field', key, 'Remove it or move it under properties.'));
  }
  let partsInput = input.parts ?? input.components;
  if (!Array.isArray(partsInput) && Array.isArray(input.nets)) partsInput = input.components ?? input.parts ?? [];
  if (!Array.isArray(partsInput)) partsInput = [];
  const parts = partsInput.map(normalizePart);
  const byRef = new Map();
  for (const part of parts) {
    if (part.ref != null) byRef.set(String(part.ref), part);
    for (const key of Object.keys(part.raw ?? {})) {
      if (!PART_FIELDS.has(key)) errors.push(finding('JSON-003', 'error', `Unknown part field “${key}”.`, `${part.ref ?? `part ${part._index + 1}`}.${key}`, 'a documented field', key, 'Remove it or move it under properties.'));
    }
    if (part.valueError) errors.push(finding('UNIT-001', 'error', part.valueError, part.ref ?? `part ${part._index + 1}`, 'a valid structured value', part.raw?.value, 'Use a number and unit, for example {number: 330, unit: "Ω"}.'));
  }
  if (Array.isArray(input.nets)) {
    const seen = new Map();
    for (const net of input.nets) {
      if (net && typeof net === 'object' && !Array.isArray(net)) {
        for (const key of Object.keys(net)) if (!NET_FIELDS.has(key)) errors.push(finding('JSON-004', 'error', `Unknown net field “${key}”.`, `nets.${net.name ?? 'entry'}.${key}`, 'name, pins, or endpoints', key, 'Move additional notes or metadata to circuit properties or the relevant part record.'));
      }
      const endpoints = net && typeof net === 'object' && !Array.isArray(net) ? (Array.isArray(net.pins) ? net.pins : net.endpoints) : null;
      if (!net || typeof net !== 'object' || !Array.isArray(endpoints)) {
        errors.push(finding('NET-001', 'error', 'Each net needs a name and a pins or endpoints array.', 'nets', '{name, pins[]} or {name, endpoints[]}', net, 'Fix the net entry.'));
        continue;
      }
      for (const endpoint of endpoints) {
        const match = String(endpoint).match(/^([^.]+)\.(.+)$/);
        if (!match || !byRef.has(match[1])) {
          errors.push(finding('NET-002', 'error', `Unknown pin endpoint “${endpoint}”.`, 'nets', 'REF.PIN', endpoint, 'Use an existing part reference and pin.'));
          continue;
        }
        const part = byRef.get(match[1]);
        if (part.pins[match[2]] && part.pins[match[2]] !== net.name) errors.push(finding('NET-003', 'error', `Pin is assigned to more than one net.`, `${match[1]}.${match[2]}`, 'one net', `${part.pins[match[2]]}, ${net.name}`, 'Keep exactly one net per pin.'));
        if (seen.has(`${match[1]}.${match[2]}`)) errors.push(finding('NET-004', 'error', `Pin appears in more than one net.`, `${match[1]}.${match[2]}`, 'one net', `${seen.get(`${match[1]}.${match[2]}`)}, ${net.name}`, 'Keep exactly one net per pin.'));
        seen.set(`${match[1]}.${match[2]}`, net.name);
        part.pins[match[2]] = net.name;
      }
    }
  }
  let ground = input.ground;
  if (!ground && Array.isArray(input.nets)) {
    const groundNet = input.nets.find((net) => ['GND', 'gnd', '0'].includes(net?.name))?.name;
    if (groundNet) ground = groundNet;
  }
  const circuit = {
    schema: input.schema === undefined ? SCHEMA : input.schema,
    title: input.title ?? input.name,
    revision: input.revision ?? 'A',
    description: input.description ?? '',
    ground,
    parts: parts.map((part) => {
      const clean = { ref: part.ref, type: part.type, value: part.value, pins: part.pins };
      for (const key of ['purpose', 'rating', 'provenance', 'notes', 'label', 'stage', 'properties', 'model', 'waveform', 'datasheet']) {
        if (part[key] !== undefined) clean[key] = part[key];
      }
      return clean;
    }),
  };
  for (const key of ['source', 'questions', 'properties', 'simulation', 'no_connect']) if (input[key] !== undefined) circuit[key] = input[key];
  return { circuit, errors, parts };
}

export function circuitHash(circuit) {
  const canonical = JSON.stringify(circuit, (key, value) => {
    if (key.startsWith('_')) return undefined;
    if (value && typeof value === 'object' && !Array.isArray(value)) return Object.fromEntries(Object.keys(value).sort().map((k) => [k, value[k]]));
    return value;
  });
  let hash = 2166136261;
  for (let i = 0; i < canonical.length; i++) { hash ^= canonical.charCodeAt(i); hash = Math.imul(hash, 16777619); }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}
