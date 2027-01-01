const PREFIXES = { T: 1e12, G: 1e9, M: 1e6, MEG: 1e6, k: 1e3, m: 1e-3, u: 1e-6, 'µ': 1e-6, n: 1e-9, p: 1e-12 };
const BASE_UNITS = { resistance: 'Ω', capacitance: 'F', inductance: 'H', voltage: 'V', current: 'A', power: 'W', frequency: 'Hz' };
const DIMENSION_UNITS = {
  resistance: ['Ω', 'ohm', 'ohms'], capacitance: ['F', 'farad', 'farads'],
  inductance: ['H', 'henry', 'henrys'], voltage: ['V', 'volt', 'volts'],
  current: ['A', 'amp', 'amps', 'ampere', 'amperes'], power: ['W', 'watt', 'watts'], frequency: ['Hz', 'hertz'],
};

export function dimensionForUnit(unit) {
  const clean = String(unit ?? '').trim().replace('μ', 'µ');
  for (const [dimension, units] of Object.entries(DIMENSION_UNITS)) {
    if (units.some((candidate) => candidate.toLowerCase() === clean.toLowerCase())) return dimension;
    const base = BASE_UNITS[dimension];
    if (clean.endsWith(base) && Object.hasOwn(PREFIXES, clean.slice(0, -base.length))) return dimension;
  }
  return null;
}

export function normalizeUnit(unit, dimension) {
  let value = String(unit ?? '').trim().replace('μ', 'µ');
  const lower = value.toLowerCase();
  const aliases = {
    ohm: 'Ω', ohms: 'Ω', kohm: 'kΩ', kilohm: 'kΩ', kilohms: 'kΩ', megohm: 'MΩ', megohms: 'MΩ',
    farad: 'F', farads: 'F', henry: 'H', henrys: 'H', volt: 'V', volts: 'V',
    amp: 'A', amps: 'A', ampere: 'A', amperes: 'A', watt: 'W', watts: 'W', hertz: 'Hz',
    uf: 'µF', 'µf': 'µF', nf: 'nF', pf: 'pF', mf: 'mF', mh: 'mH', 'µh': 'µH', uh: 'µH', mv: 'mV', ma: 'mA',
  };
  value = aliases[lower] || value;
  if (dimension === 'resistance') {
    if (lower === 'meg' || lower === 'm' && value === 'M') return 'MΩ';
    if (/^(T|G|M|k|m|u|µ|n|p)Ω$/.test(value)) return value;
    if (/^(T|G|M|k|m|u|µ|n|p)$/.test(value)) return `${value}Ω`;
    value = value.replace(/ohms?$/i, 'Ω');
  }
  if (dimension === 'capacitance' && /^(T|G|M|k|m|u|µ|n|p)?$/.test(value)) return value ? `${value}F` : 'F';
  if (dimension === 'inductance' && /^(T|G|M|k|m|u|µ|n|p)?$/.test(value)) return value ? `${value}H` : 'H';
  return value;
}

function splitUnit(unit, dimension) {
  const base = BASE_UNITS[dimension];
  if (!base || !unit.endsWith(base)) return null;
  const prefix = unit.slice(0, -base.length);
  if (prefix && !Object.hasOwn(PREFIXES, prefix)) return null;
  return { prefix, base, multiplier: PREFIXES[prefix] ?? 1 };
}

function parseEmbeddedResistance(text, expectedDimension) {
  const match = text.match(/^([+-]?\d+)([RrKkMm])(\d+)$/);
  if (!match) return null;
  if (expectedDimension && expectedDimension !== 'resistance') throw new Error(`Embedded resistance notation “${text}” is not ${expectedDimension}.`);
  const [, whole, marker, fraction] = match;
  const forms = {
    R: { unit: 'Ω', multiplier: 1 }, r: { unit: 'Ω', multiplier: 1 },
    k: { unit: 'kΩ', multiplier: 1e3 }, K: { unit: 'kΩ', multiplier: 1e3 },
    M: { unit: 'MΩ', multiplier: 1e6 }, m: { unit: 'mΩ', multiplier: 1e-3 },
  };
  const form = forms[marker];
  const number = Number(`${whole}.${fraction}`);
  const si = number * form.multiplier;
  if (!Number.isFinite(number) || !Number.isFinite(si)) throw new Error('Quantity SI value must be finite.');
  return { number, unit: form.unit, si, siUnit: 'Ω', dimension: 'resistance' };
}

export function parseQuantity(input, expectedDimension = null) {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) throw new Error('Quantity must be a finite number.');
    if (expectedDimension) throw new Error(`A bare number has no unit; expected ${expectedDimension}.`);
    return { number: input, unit: '', si: input, siUnit: '', dimension: null };
  }
  if (input && typeof input === 'object' && 'number' in input) {
    if (input.number === '' || input.number === null || input.number === undefined) throw new Error('Quantity number must be supplied.');
    const number = Number(input.number);
    if (!Number.isFinite(number)) throw new Error('Quantity number must be finite.');
    const dimension = expectedDimension || dimensionForUnit(input.unit);
    if (!dimension) throw new Error(`Unknown or missing unit “${input.unit ?? ''}”.`);
    const unit = normalizeUnit(input.unit, dimension);
    const split = splitUnit(unit, dimension);
    if (!split) throw new Error(`Unknown ${dimension} unit “${input.unit}”.`);
    const si = number * split.multiplier;
    if (!Number.isFinite(si)) throw new Error('Quantity SI value must be finite.');
    return { number, unit, si, siUnit: split.base, dimension };
  }
  const text = String(input ?? '').trim().replace('μ', 'µ');
  const embedded = parseEmbeddedResistance(text, expectedDimension);
  if (embedded) return embedded;
  const match = text.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([a-zA-ZµΩ]+)?$/);
  if (!match) throw new Error(`Cannot parse quantity “${text}”.`);
  const number = Number(match[1]);
  if (!Number.isFinite(number)) throw new Error('Quantity number must be finite.');
  const rawUnit = match[2] || '';
  if (!rawUnit) {
    if (expectedDimension) throw new Error(`Missing unit for “${text}”; expected ${expectedDimension}.`);
    return { number, unit: '', si: number, siUnit: '', dimension: null };
  }
  const lower = rawUnit.toLowerCase();
  const detected = Object.entries(DIMENSION_UNITS).find(([, units]) => units.some((unit) => unit.toLowerCase() === lower))?.[0];
  const dimension = expectedDimension || detected;
  if (!dimension) throw new Error(`Unknown unit “${rawUnit}”.`);
  if (detected && detected !== dimension) throw new Error(`Unit “${rawUnit}” is not ${dimension}.`);
  if (dimension === 'resistance' && rawUnit === 'M') throw new Error('Ambiguous “M”: use 1MΩ or 1meg for mega, or 1mΩ for milli.');
  const unit = normalizeUnit(rawUnit, dimension);
  const split = splitUnit(unit, dimension);
  if (!split) throw new Error(`Unknown ${dimension} unit “${rawUnit}”.`);
  const si = number * split.multiplier;
  if (!Number.isFinite(si)) throw new Error('Quantity SI value must be finite.');
  return { number, unit, si, siUnit: split.base, dimension };
}

export function formatQuantity(value, digits = 4) {
  if (!value || typeof value.number !== 'number') return value?.text ? String(value.text) : 'UNKNOWN';
  return `${Number(value.number.toPrecision(digits))}${value.unit ? ` ${value.unit}` : ''}`;
}

export function formatSI(value, digits = 6) {
  if (!value || !Number.isFinite(value.si)) return 'UNKNOWN';
  return `${Number(value.si.toPrecision(digits))}`;
}
