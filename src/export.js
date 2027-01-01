import { circuitHash, deriveNets, PART_TYPES } from './model.js';
import { formatQuantity, formatSI } from './units.js';
import { assertValidCircuit } from './validate.js';
import { makeLayout, validateLayout } from './layout.js';
import { renderSchematic } from './render.js';
import { roundTripSchematic } from './roundtrip.js';

function escapeCsv(value) {
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value ?? 'UNKNOWN');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function nodeMap(circuit) {
  const map = new Map([[circuit.ground, '0']]);
  const used = new Set(['0']);
  for (const net of deriveNets(circuit.parts).map((item) => item.name).sort()) {
    if (map.has(net)) continue;
    const base = `N_${net.replace(/[^A-Za-z0-9_]/g, '_').replace(/^N_+/, '')}`;
    let node = base, index = 2;
    while (used.has(node)) node = `${base}_${index++}`;
    map.set(net, node); used.add(node);
  }
  return map;
}

function spiceValue(part) {
  if (!part.value || !Number.isFinite(part.value.si)) throw new Error(`${part.ref} has no numeric SPICE value.`);
  // SPICE treats M as milli; use the unambiguous MEG suffix for mega-ohms.
  if (part.value.dimension === 'resistance' && ['MΩ', 'MEGΩ'].includes(part.value.unit)) {
    return `${Number(part.value.number.toPrecision(6))}MEG`;
  }
  return formatSI(part.value);
}

function waveformLine(part) {
  const wave = part.waveform;
  if (!wave) return '';
  if (wave.type !== 'pulse') throw new Error(`${part.ref} uses unsupported waveform “${wave.type}”; only pulse is supported.`);
  const fields = ['initial', 'high', 'delay', 'rise', 'fall', 'width', 'period'];
  for (const field of fields) if (!Number.isFinite(wave[field])) throw new Error(`${part.ref}.waveform.${field} must be a number in seconds (amplitude fields are volts).`);
  return ` PULSE (${fields.map((field) => wave[field]).join(' ')})`;
}

function unsupportedParts(circuit) {
  const supported = new Set(['resistor', 'capacitor', 'capacitor_polar', 'inductor', 'battery', 'dc_source', 'ac_source']);
  const unsupported = circuit.parts.filter((part) => !supported.has(part.type) && !['diode', 'led', 'zener'].includes(part.type));
  return unsupported.map((part) => `${part.ref} (${part.type})`);
}

/**
 * A successful result is exportable only when it contains the complete rebuilt
 * circuit and no reported errors. Some callers historically omitted `errors`;
 * that shape remains accepted, but a present error list must be empty.
 */
export function roundTripMatchesCircuit(result, circuit) {
  if (!result || result.ok !== true || !result.circuit || typeof result.circuit !== 'object' || Array.isArray(result.circuit)) return false;
  if (result.errors !== undefined && (!Array.isArray(result.errors) || result.errors.length !== 0)) return false;
  try { return JSON.stringify(result.circuit) === JSON.stringify(circuit); } catch { return false; }
}

function roundTripMismatchError() {
  return { rule: 'W4-002', severity: 'error', message: 'The round-trip result is not a clean, exact match for the current circuit.json; export is blocked.', where: 'circuit.json', fix: 'Regenerate and verify the drawing for this exact circuit.' };
}

function verifySpiceDrawing(circuit, hash, suppliedSvg, hasSuppliedSvg) {
  let svg = suppliedSvg, layout = null, layoutErrors = [];
  try {
    // Only an omitted drawing may be regenerated. An explicitly empty or
    // malformed supplied SVG must be read and rejected, never replaced.
    if (!hasSuppliedSvg) {
      layout = makeLayout(circuit);
      layoutErrors = validateLayout(circuit, layout);
      if (layoutErrors.length) return { ok: false, circuit: null, errors: layoutErrors, layoutErrors, svg: '' };
      svg = renderSchematic(circuit, layout, { hash });
    }
    const result = roundTripSchematic(svg, circuit);
    return { ...result, svg, layout, layoutErrors };
  } catch (error) {
    return { ok: false, circuit: null, errors: [{ rule: 'W4-001', severity: 'error', message: `Could not render or read the schematic: ${error.message}`, where: 'svg' }], layoutErrors, svg: '' };
  }
}

export function exportSpice(input, analysis = 'op', drawing = {}) {
  let report;
  try { report = assertValidCircuit(input); } catch (error) { return { ok: false, errors: error.report?.errors || [{ message: error.message }] }; }
  const circuit = report.circuit;
  const errors = [];
  const unsupported = unsupportedParts(circuit);
  if (unsupported.length) errors.push(`SPICE export is not supported for: ${unsupported.join(', ')}. Add an explicit reviewed model/export adapter; no substitute part was used.`);
  for (const part of circuit.parts.filter((item) => ['diode', 'led', 'zener'].includes(item.type))) {
    if (!part.model || !part.properties?.model_card) errors.push(`${part.ref} needs both model and properties.model_card before SPICE export; no generic diode model was silently substituted.`);
    else if (!/^\s*\.(model|subckt)\s+/i.test(part.properties.model_card)) errors.push(`${part.ref}.properties.model_card must be a user-supplied .model or .subckt line.`);
  }
  const sources = circuit.parts.filter((part) => ['battery', 'dc_source', 'ac_source'].includes(part.type));
  if (!sources.length) errors.push('SPICE deck needs at least one voltage source.');
  if (analysis === 'ac' && !sources.some((part) => part.type === 'ac_source')) errors.push('AC analysis needs an ac_source part.');
  if (analysis === 'tran' && !sources.some((part) => part.waveform)) errors.push('Transient analysis needs a source waveform; add waveform to a source part.');
  if (!['op', 'ac', 'tran'].includes(analysis)) errors.push(`Unknown analysis “${analysis}”.`);
  if (errors.length) return { ok: false, errors };
  const hasSuppliedSvg = typeof drawing === 'string' || (drawing !== null && typeof drawing === 'object' && Object.hasOwn(drawing, 'svg'));
  const suppliedSvg = typeof drawing === 'string' ? drawing : drawing?.svg;
  const drawingResult = verifySpiceDrawing(circuit, report.hash, suppliedSvg, hasSuppliedSvg);
  const drawingMatches = roundTripMatchesCircuit(drawingResult, circuit);
  if (!drawingResult.ok || !drawingMatches) {
    const roundTripErrors = Array.isArray(drawingResult.errors) ? [...drawingResult.errors] : [];
    if (drawingResult.ok && !drawingMatches) roundTripErrors.push(roundTripMismatchError());
    if (!roundTripErrors.length) roundTripErrors.push({ rule: 'W4-001', severity: 'error', message: 'Independent SVG geometry verification did not succeed; export is blocked.', where: 'svg' });
    return {
      ok: false, errors: roundTripErrors.map((item) => item.message || String(item)), roundTripErrors,
      roundTrip: { ok: false, mode: drawingResult.mode || drawingResult.layout?.mode || null, errors: roundTripErrors },
      layoutErrors: drawingResult.layoutErrors || [],
    };
  }
  const nodes = nodeMap(circuit);
  const lines = [`* CircuitLens SPICE deck`, `* ${circuit.title} · revision ${circuit.revision}`, `* circuit-hash: ${circuitHash(circuit)}`, `* Node map: ${[...nodes].map(([net, node]) => `${net}=${node}`).join(', ')}`];
  for (const part of circuit.parts) {
    const spec = PART_TYPES[part.type];
    if (part.type === 'diode' || part.type === 'led' || part.type === 'zener') {
      lines.push(`${spec.spice}${part.ref.slice(1)} ${nodes.get(part.pins.a)} ${nodes.get(part.pins.k)} ${part.model}`);
      continue;
    }
    if (!spec?.spice || !['R', 'C', 'L', 'V'].includes(spec.spice)) continue;
    const first = nodes.get(part.pins[spec.pins[0]]), second = nodes.get(part.pins[spec.pins[1]]);
    if (spec.spice === 'V') {
      if (part.type === 'ac_source') lines.push(`V${part.ref.slice(1)} ${first} ${second} DC 0 AC ${spiceValue(part)}${waveformLine(part)}`);
      else lines.push(`V${part.ref.slice(1)} ${first} ${second} DC ${spiceValue(part)}${part.waveform ? waveformLine(part) : ''}`);
    } else lines.push(`${spec.spice}${part.ref.slice(1)} ${first} ${second} ${spiceValue(part)}`);
  }
  for (const part of circuit.parts.filter((item) => ['diode', 'led', 'zener'].includes(item.type))) lines.push(part.properties.model_card);
  if (analysis === 'op') lines.push('.op');
  if (analysis === 'ac') {
    const settings = circuit.simulation?.ac || { start_Hz: 10, stop_Hz: 100000, points_per_decade: 100 };
    if (!(settings.start_Hz > 0 && settings.stop_Hz > settings.start_Hz && settings.points_per_decade > 0)) return { ok: false, errors: ['Invalid AC settings: start_Hz, stop_Hz, and points_per_decade must be positive.'] };
    lines.push(`.ac dec ${settings.points_per_decade} ${settings.start_Hz} ${settings.stop_Hz}`);
  }
  if (analysis === 'tran') {
    const settings = circuit.simulation?.transient;
    if (!settings || !(settings.step_s > 0 && settings.stop_s > settings.step_s)) return { ok: false, errors: ['Transient analysis needs simulation.transient.step_s and stop_s with stop_s greater than step_s.'] };
    lines.push(`.tran ${settings.step_s} ${settings.stop_s}`);
  }
  lines.push('.end', '');
  return { ok: true, deck: lines.join('\n'), nodeMap: Object.fromEntries(nodes), analysis, circuitHash: circuitHash(circuit), roundTrip: { ok: true, mode: drawingResult.mode }, roundTripErrors: [] };
}

export function bomRows(circuit) {
  return circuit.parts.map((part) => ({
    ref: part.ref, type: part.type, value: formatQuantity(part.value), purpose: part.purpose || 'UNKNOWN',
    rating: part.rating ? JSON.stringify(part.rating) : 'UNKNOWN', provenance: typeof part.provenance === 'string' ? part.provenance : JSON.stringify(part.provenance),
    datasheet: part.datasheet || 'UNKNOWN', notes: part.notes || '',
  }));
}

export function bomCsv(circuit) {
  const rows = bomRows(circuit);
  const headers = ['ref', 'type', 'value', 'purpose', 'rating', 'provenance', 'datasheet', 'notes'];
  return `${headers.join(',')}\n${rows.map((row) => headers.map((header) => escapeCsv(row[header])).join(',')).join('\n')}\n`;
}

export function netlistJson(circuit) {
  return `${JSON.stringify({ ...circuit, nets: deriveNets(circuit.parts) }, null, 2)}\n`;
}

export function circuitJson(circuit) {
  return `${JSON.stringify(circuit, null, 2)}\n`;
}

export function exportReport(report, layout, layoutErrors, calculations, roundTrip = null) {
  const calculationWarnings = calculations.filter((item) => item.warning || item.status === 'WARNING');
  const roundTripMatches = roundTripMatchesCircuit(roundTrip, report.circuit);
  const roundTripErrors = Array.isArray(roundTrip?.errors) ? [...roundTrip.errors] : [];
  if (!roundTrip) roundTripErrors.push({ rule: 'W4-001', severity: 'error', message: 'Independent SVG geometry round trip was not run; export is blocked.', where: 'svg', fix: 'Render and verify the drawing before exporting.' });
  else if (roundTrip.ok === true && !roundTripMatches) roundTripErrors.push(roundTripMismatchError());
  else if (roundTrip.ok !== true && !roundTripErrors.length) roundTripErrors.push({ rule: 'W4-001', severity: 'error', message: 'Independent SVG geometry round trip did not succeed; export is blocked.', where: 'svg', fix: 'Render and verify the drawing before exporting.' });
  const ok = report.ok && layoutErrors.length === 0 && roundTripMatches;
  return {
    ok,
    status: !ok ? 'BLOCKED' : calculationWarnings.length ? 'REVIEW' : 'READY',
    reviewRequired: calculationWarnings.length > 0,
    circuitHash: report.hash,
    validation: { ok: report.ok, errors: report.errors, warnings: report.warnings, notes: report.notes },
    layout: { mode: layout.mode, errors: layoutErrors },
    roundTrip: roundTrip ? { ok: roundTripMatches, mode: roundTrip.mode, errors: roundTripErrors } : { ok: false, mode: null, errors: roundTripErrors },
    roundTripErrors,
    nets: report.nets,
    calculations,
    calculationWarnings,
    evidence: ['CALCULATED values are formula results, not measurements.', 'SIMULATED values require a matching circuit hash and actual engine output.', 'UNKNOWN means the input did not supply the fact.', 'EXPORT requires an independent SVG geometry round trip equal to circuit.json.'],
  };
}
