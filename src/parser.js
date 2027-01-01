import { PART_TYPES } from './model.js';
import { parseQuantity } from './units.js';

const NUMBER = String.raw`[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?`;
const RESISTOR_UNITS = String.raw`(?:kΩ|k|kohm|kilohms?|MΩ|megohms?|meg|ohms?|Ω|mΩ)`;
const CAPACITOR_UNITS = String.raw`(?:µF|μF|uF|nF|pF|mF|n|p|u|µ|μ|m|F)`;
const EMBEDDED_RESISTOR = String.raw`[+-]?\d+[RrKkMm]\d+`;

function parseError(message, fix = 'Use one of the built-in examples or paste circuit JSON.') {
  return { rule: 'PARSE-001', severity: 'error', message, where: 'input', expected: 'an unambiguous circuit description', found: message, fix };
}

function baseCircuit(title, text, parts, extra = {}) {
  return {
    schema: 'circuitlens/1', title, revision: 'A', description: `Parsed from user-supplied text: “${text}”`, ground: 'GND',
    source: { type: 'plain text', reference: text }, parts, ...extra,
  };
}

function part(ref, type, value, pins, purpose) {
  return { ref, type, value, pins, purpose, provenance: 'Parsed from user-supplied plain text' };
}

function quantity(value, dimension) {
  if (!value) return null;
  try { return parseQuantity(typeof value === 'string' ? value : `${value[1]}${value[2] || ''}`, dimension); } catch { return null; }
}

function findVoltage(text) {
  const match = text.match(new RegExp(String.raw`(${NUMBER})\s*(?:V|volts?)\b`, 'i'));
  return match ? parseQuantity(`${match[1]}V`, 'voltage') : null;
}

function findResistors(text) {
  const value = String.raw`(?:${EMBEDDED_RESISTOR}|${NUMBER}\s*${RESISTOR_UNITS}?)`;
  const matches = [...text.matchAll(new RegExp(String.raw`(?<![A-Za-z0-9_])(${value})\s+(?:resistor|resistors)\b`, 'gi'))];
  return matches.map((match) => quantity(match[1], 'resistance')).filter(Boolean);
}

function findCapacitors(text) {
  const value = String.raw`${NUMBER}\s*${CAPACITOR_UNITS}?`;
  const matches = [...text.matchAll(new RegExp(String.raw`(?<![A-Za-z0-9_])(${value})\s+(?:capacitor|capacitors)\b`, 'gi'))];
  return matches.map((match) => quantity(match[1], 'capacitance')).filter(Boolean);
}

function parseLedSeries(text) {
  if (!/led/i.test(text) || !/series|through/i.test(text)) return null;
  const voltage = findVoltage(text);
  const resistors = findResistors(text);
  const color = text.match(/\b(red|green|blue|white|yellow|amber)\b[^.]{0,20}\bLED\b|\bLED\b[^.]{0,20}\b(red|green|blue|white|yellow|amber)\b/i);
  if (!voltage || resistors.length !== 1 || !color) return { error: 'The LED example needs one supply voltage, one resistor value, and one LED colour.', circuit: null };
  const parts = [
    part('V1', 'battery', voltage, { p: 'VCC', n: 'GND' }, 'Supplies the series LED circuit'),
    part('R1', 'resistor', resistors[0], { a: 'VCC', b: 'LED_A' }, 'Limits LED current'),
    part('D1', 'led', { text: color[1] || color[2] }, { a: 'LED_A', k: 'GND' }, 'Indicates current flow'),
  ];
  return { circuit: baseCircuit('Series LED circuit', text, parts, { questions: ['Confirm the LED forward voltage and current rating with its datasheet before building.'] }) };
}

function parseRc(text) {
  if (!/\bRC\b|low[ -]?pass/i.test(text)) return null;
  const voltage = findVoltage(text);
  const resistors = findResistors(text);
  const capacitors = findCapacitors(text);
  if (!voltage || resistors.length !== 1 || capacitors.length !== 1) return { error: 'The RC example needs one source voltage, one resistor, and one capacitor.', circuit: null };
  const sourceType = /\bAC\b|alternating|signal/i.test(text) ? 'ac_source' : 'dc_source';
  const parts = [
    part('V1', sourceType, voltage, { p: 'IN', n: 'GND' }, 'Provides the input signal'),
    part('R1', 'resistor', resistors[0], { a: 'IN', b: 'OUT' }, 'Series resistor of the RC filter'),
    part('C1', 'capacitor', capacitors[0], { a: 'OUT', b: 'GND' }, 'Shunts high frequencies to ground'),
  ];
  return { circuit: baseCircuit('RC low-pass filter', text, parts, { questions: sourceType === 'ac_source' ? ['Add simulation settings in JSON if you want a custom AC sweep.'] : ['This source is DC; add an AC source in JSON for frequency-response simulation.'] }) };
}

function parseDivider(text) {
  if (!/voltage\s+divider/i.test(text)) return null;
  const voltage = findVoltage(text);
  const resistors = findResistors(text);
  if (!voltage || resistors.length !== 2) return { error: 'The divider example needs one supply voltage and exactly two resistor values, in top-to-bottom order.', circuit: null };
  const parts = [
    part('V1', 'dc_source', voltage, { p: 'VCC', n: 'GND' }, 'Supplies the divider'),
    part('R1', 'resistor', resistors[0], { a: 'VCC', b: 'OUT' }, 'Upper divider resistor'),
    part('R2', 'resistor', resistors[1], { a: 'OUT', b: 'GND' }, 'Lower divider resistor; OUT is the midpoint'),
  ];
  return { circuit: baseCircuit('Voltage divider', text, parts, { questions: ['The first resistor is connected to the supply and the second to ground; confirm this order.'] }) };
}

export function parseDSL(text) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
  const circuit = { schema: 'circuitlens/1', title: 'DSL circuit', revision: 'A', ground: 'GND', parts: [], source: { type: 'plain text DSL', reference: text } };
  const errors = [];
  for (const line of lines) {
    const setting = line.match(/^(title|revision|ground|description)\s*:\s*(.+)$/i);
    if (setting) { circuit[setting[1].toLowerCase()] = setting[2].replace(/^["']|["']$/g, ''); continue; }
    const match = line.match(/^(\S+)\s+(\S+)\s+(?:"([^"]+)"|(\S+))\s+(.+)$/);
    if (!match) { errors.push(parseError(`Cannot parse DSL line: ${line}`)); continue; }
    const [, ref, type, quotedValue, bareValue, rest] = match;
    const spec = PART_TYPES[type];
    if (!spec) { errors.push(parseError(`Unknown part type “${type}” on ${ref}.`)); continue; }
    const value = quotedValue ?? bareValue;
    const item = { ref, type, value: spec.dimension ? value : { text: value }, pins: {}, provenance: 'User-supplied DSL' };
    const tokens = rest.match(/[A-Za-z+_-][A-Za-z0-9+_-]*=(?:"[^"]*"|\S+)/g) || [];
    if (!tokens.length || tokens.join(' ') !== rest) errors.push(parseError(`Could not read pin assignments on ${ref}. Use pin=NET tokens.`));
    for (const token of tokens) {
      const tokenMatch = token.match(/^([A-Za-z+_-][A-Za-z0-9+_-]*)=("([^"]*)"|\S+)$/);
      if (!tokenMatch) continue;
      const [, key, , quoted] = tokenMatch;
      const val = quoted ?? tokenMatch[2];
      if (spec.pins.includes(key) || spec.optionalPins?.includes(key)) item.pins[key] = val;
      else if (key === 'symbol_variant') item.properties = { ...(item.properties || {}), symbol_variant: val };
      else if (['purpose', 'provenance', 'notes', 'label', 'stage'].includes(key)) item[key] = val;
      else errors.push(parseError(`Unknown DSL field “${key}” on ${ref}.`));
    }
    circuit.parts.push(item);
  }
  return { circuit, errors };
}

export function parseText(text) {
  const source = String(text ?? '').trim();
  if (!source) return { ok: false, circuit: null, errors: [parseError('Enter a circuit description, DSL, or JSON.')], questions: [] };
  if (source.startsWith('{')) {
    try { return { ok: true, circuit: JSON.parse(source), errors: [], questions: [] }; }
    catch (error) { return { ok: false, circuit: null, errors: [parseError(`Invalid JSON: ${error.message}`, 'Check commas, quotes, and braces.')], questions: [] }; }
  }
  if (/^(title|revision|ground|description)\s*:/im.test(source) || /^[A-Z]{1,3}\d+\s+\S+/m.test(source)) {
    const result = parseDSL(source);
    return { ...result, circuit: result.errors.length ? null : result.circuit, ok: result.errors.length === 0, questions: result.errors.length ? ['Check the DSL part lines and pin=NET assignments.'] : [] };
  }
  const parsers = [parseLedSeries, parseRc, parseDivider];
  for (const parser of parsers) {
    const result = parser(source);
    if (result) return { ...result, ok: Boolean(result.circuit), errors: result.error ? [parseError(result.error)] : [], questions: result.circuit?.questions ?? ['Describe the supply, every part and value, and exactly how the pins connect.'] };
  }
  return {
    ok: false, circuit: null, errors: [parseError('I could not identify an unambiguous circuit. No parts or values were guessed.')],
    questions: ['What supply voltage and source type do you want?', 'List every component and its value.', 'State each connection, or paste JSON / use the DSL format.'],
  };
}

export const DSL_HELP = `title: LED driver\nground: GND\nV1 battery "9V" p=VCC n=GND\nR1 resistor "330 ohm" a=VCC b=LED_A\nD1 led "red" a=LED_A k=GND`;
