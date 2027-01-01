import { escapeXml } from './symbols.js';
import { formatQuantity } from './units.js';
import { formatCalculated } from './calculations.js';
import { circuitJson, bomRows } from './export.js';

const esc = (value) => escapeXml(typeof value === 'object' ? JSON.stringify(value) : value ?? 'UNKNOWN');
const unknown = (value) => value === undefined || value === null || value === '' ? 'UNKNOWN' : value;
const rows = (headers, body) => `<table><thead><tr>${headers.map((header) => `<th>${esc(header)}</th>`).join('')}</tr></thead><tbody>${body.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const section = (title, content) => `<section class="manual-section"><h2>${esc(title)}</h2>${content}</section>`;
const pre = (value) => `<pre>${esc(typeof value === 'string' ? value : JSON.stringify(value, null, 2))}</pre>`;

function partRecord(part) {
  return {
    ref: part.ref, type: part.type, value: formatQuantity(part.value), si: part.value?.si ?? 'UNKNOWN',
    pins: Object.entries(part.pins || {}).map(([pin, net]) => `${pin} → ${net}`).join('; '),
    purpose: unknown(part.purpose), rating: part.rating ? JSON.stringify(part.rating) : 'UNKNOWN',
    provenance: unknown(part.provenance), datasheet: unknown(part.datasheet), notes: unknown(part.notes),
    properties: part.properties ? JSON.stringify(part.properties) : 'UNKNOWN', raw: part,
  };
}

function safetyRecord(circuit) {
  const sources = circuit.parts.filter((part) => ['battery', 'dc_source', 'ac_source'].includes(part.type));
  const dangerous = sources.some((part) => Math.abs(part.value?.si || 0) > 50) || circuit.parts.some((part) => Object.values(part.pins || {}).some((net) => /mains|230|240|120\s*V/i.test(net)));
  return {
    level: dangerous ? 'HIGH VOLTAGE / QUALIFIED REVIEW REQUIRED' : 'LOW-VOLTAGE EXAMPLE — STILL NOT A SAFETY CERTIFICATION',
    warnings: dangerous ? ['Mains or high voltage may be present. Isolate power, use qualified personnel, and follow local electrical safety procedures.'] : ['Do not connect a prototype to mains or an unreviewed power source.', 'Simulation and calculations do not establish personal or equipment safety.', 'Disconnect power before continuity checks or wiring changes.'],
  };
}

function simulationTrace(simulation, netName, circuit, hash) {
  if (!simulation || simulation.status !== 'SIMULATED' || simulation.circuitHash !== hash) return null;
  const node = simulation.nodeMap?.[netName];
  const trace = simulation.traces?.find((item) => item.name === `v(${node})` || item.name === `v(${netName})`);
  if (!trace) return null;
  if (simulation.analysis === 'op') return { value: trace.values[0], evidence: 'SIMULATED' };
  return { value: `sweep: ${trace.values[0]} … ${trace.values.at(-1)}`, evidence: 'SIMULATED SWEEP' };
}

function simulationRecordHtml(simulation, report) {
  if (!simulation) return '<p><strong>NOT RUN.</strong> No simulation result is embedded. Use the Run simulation control or the CLI; a deck being exported is not proof that it ran.</p>';
  const matches = simulation.circuitHash === report.hash;
  let html = `<p><strong>Status:</strong> ${esc(simulation.status || 'UNKNOWN')}</p><p><strong>Analysis:</strong> ${esc(simulation.analysis || 'UNKNOWN')} · <strong>Engine:</strong> ${esc(simulation.engine || 'UNKNOWN')}</p><p><strong>Circuit hash match:</strong> ${esc(matches ? 'YES' : 'NO')}</p>`;
  if (simulation.status === 'SIMULATED' && !matches) html += '<p class="warning"><strong>Not used for this circuit:</strong> the result hash does not match the current circuit.</p>';
  if (simulation.errors?.length) html += `<div class="warning"><strong>Simulation errors</strong>${pre(simulation.errors)}</div>`;
  if (simulation.status === 'SIMULATED' && matches && simulation.traces?.length) {
    html += rows(['Signal', 'Type', 'Points', 'First magnitude / value', 'Last magnitude / value'], simulation.traces.map((trace) => [esc(trace.name), esc(trace.type), esc(trace.values.length), esc(trace.values[0] ?? 'UNKNOWN'), esc(trace.values.at(-1) ?? 'UNKNOWN')]));
    html += '<p>Summary values are normalized magnitudes for complex AC data. The raw output below retains the original real and imaginary components.</p>';
  }
  if (simulation.raw) html += `<details><summary>Actual raw engine output</summary>${pre(simulation.raw)}</details>`;
  if (simulation.deck) html += `<details><summary>SPICE deck used for this attempt</summary>${pre(simulation.deck)}</details>`;
  return html;
}

function testPointRecords(circuit, report, calculations, simulation) {
  const source = circuit.parts.find((part) => ['battery', 'dc_source'].includes(part.type));
  return report.nets.map((net) => {
    const simulated = simulationTrace(simulation, net.name, circuit, report.hash);
    if (simulated) return { net: net.name, expected: simulated.value, evidence: simulated.evidence, note: 'Actual engine output; see simulation record.' };
    if (net.name === circuit.ground) return { net: net.name, expected: '0 V (reference)', evidence: 'DEFINITION', note: 'Ground is the circuit reference, not a measured value.' };
    if (source && net.name === source.pins.p) return { net: net.name, expected: formatQuantity(source.value), evidence: 'CALCULATED · IDEAL SOURCE', note: 'Ideal source value; wiring and loading are not included.' };
    if (calculations.some((item) => item.id === 'calc-divider-output') && net.endpoints.some((endpoint) => endpoint === 'R1.b' || endpoint === 'R2.a')) {
      const calculation = calculations.find((item) => item.id === 'calc-divider-output');
      return { net: net.name, expected: formatCalculated(calculation.value, calculation.unit), evidence: calculation.evidence, note: calculation.limitations };
    }
    return { net: net.name, expected: 'UNKNOWN', evidence: 'NOT CHECKED', note: 'Provide a calculation, simulation, datasheet value, or measurement.' };
  });
}

function unknownRecords(circuit) {
  const records = [...(circuit.questions || [])].map((question) => `Question: ${question}`);
  for (const part of circuit.parts) {
    for (const field of ['purpose', 'rating', 'datasheet', 'notes']) if (part[field] === undefined || part[field] === null || part[field] === '') records.push(`${part.ref}: ${field} is UNKNOWN.`);
  }
  records.push('Physical board layout, enclosure disassembly, and bench measurements: UNKNOWN unless separately supplied.');
  return records;
}

export function manualData(circuit, report, layout, calculations, simulation = null) {
  return {
    circuit, report, layout, calculations, simulation,
    parts: circuit.parts.map(partRecord), nets: report.nets,
    bom: bomRows(circuit), safety: safetyRecord(circuit),
    testPoints: testPointRecords(circuit, report, calculations, simulation),
    unknowns: unknownRecords(circuit),
  };
}

function manualBody(data, svg = '') {
  const { circuit, report, layout, calculations, simulation, parts, nets, bom, safety, testPoints, unknowns } = data;
  const calculationWarnings = calculations.filter((item) => item.warning || item.status === 'WARNING');
  const validationStatus = !report.ok || layout.errors?.length ? 'FAIL' : calculationWarnings.length ? 'REVIEW' : 'PASS';
  let html = '';
  html += section('1 · Document control', rows(['Field', 'Record'], [
    ['Title', esc(circuit.title)], ['Revision', esc(circuit.revision)], ['Schema', esc(circuit.schema)], ['Circuit hash', esc(report.hash)],
    ['Ground reference', esc(circuit.ground)], ['Source', esc(circuit.source || 'UNKNOWN')], ['Layout', esc(layout.mode)], ['Validation', esc(validationStatus)],
  ]));
  html += section('2 · Safety and evidence', `<p class="warning"><strong>${esc(safety.level)}</strong></p><ul>${safety.warnings.map((warning) => `<li>${esc(warning)}</li>`).join('')}</ul><p><strong>Evidence labels:</strong> CALCULATED = formula result; SIMULATED = actual local engine output; DATASHEET = cited source; MEASURED = user-entered bench result. No value is promoted between these categories.</p>`);
  html += section('3 · Purpose and design intent', `<p>${esc(circuit.description || 'UNKNOWN')}</p>${circuit.questions?.length ? `<h3>Questions to resolve</h3><ul>${circuit.questions.map((question) => `<li>${esc(question)}</li>`).join('')}</ul>` : '<p>No additional questions were supplied.</p>'}`);
  html += section('4 · Schematic and connection overview', `${svg ? `<div class="manual-schematic">${svg}</div>` : '<p>Schematic unavailable.</p>'}<p>${layout.mode === 'labeled-pin' ? 'Labeled-pin view: equal net names identify connections; no wire route was inferred.' : 'Orthogonal wires and ground symbols were generated from the validated netlist.'}</p>`);
  html += section('5 · Component-by-component record', parts.map((part) => `<article class="part-record"><h3>${esc(part.ref)} · ${esc(part.type)}</h3>${rows(['Field', 'Value'], Object.entries(part).filter(([key]) => key !== 'raw').map(([key, value]) => [key, esc(value)]))}<details><summary>Complete raw part record</summary>${pre(part.raw)}</details></article>`).join(''));
  html += section('6 · Pin-to-pin wiring table', rows(['Part pin', 'Net', 'Other endpoints'], nets.flatMap((net) => net.endpoints.map((endpoint) => [esc(endpoint), esc(net.name), esc(net.endpoints.filter((item) => item !== endpoint).join(', ') || 'NONE')]))));
  html += section('7 · Net-by-net record', rows(['Net', 'Kind', 'Endpoints', 'Count'], nets.map((net) => [esc(net.name), esc(net.name === circuit.ground ? 'GROUND' : 'SIGNAL / SUPPLY (name only)'), esc(net.endpoints.join(', ')), net.endpoints.length])));
  html += section('8 · Bill of materials', rows(['Ref', 'Type', 'Value', 'Purpose', 'Rating', 'Provenance', 'Datasheet'], bom.map((item) => [esc(item.ref), esc(item.type), esc(item.value), esc(item.purpose), esc(item.rating), esc(item.provenance), esc(item.datasheet)])));
  html += section('9 · Calculations', calculations.length ? calculations.map((item) => `<article><h3>${esc(item.label)} · ${esc(item.status)}</h3><p><strong>Formula:</strong> ${esc(item.formula)}</p><p><strong>Result:</strong> ${item.value === null ? 'UNKNOWN' : esc(formatCalculated(item.value, item.unit))}</p><p><strong>Evidence:</strong> ${esc(item.evidence)}</p><p><strong>Limits:</strong> ${esc(item.limitations)}</p>${item.inputs.length ? pre(item.inputs) : ''}</article>`).join('') : '<p>No supported formula was inferred. Values remain UNKNOWN until a calculation or measurement is supplied.</p>');
  html += section('10 · Simulation record', simulationRecordHtml(simulation, report));
  html += section('11 · Test points and expected readings', rows(['Net / test point', 'Expected', 'Evidence', 'Note'], testPoints.map((point) => [esc(point.net), esc(point.expected), esc(point.evidence), esc(point.note)])));
  html += section('12 · Assembly, adjustment, and troubleshooting', '<h3>Wiring</h3><p>Use section 6 exactly; the manual does not infer a PCB or physical board layout.</p><h3>Adjustment</h3><p>UNKNOWN — no adjustment procedure was supplied. Do not adjust until a measurement matches an invented target.</p><h3>Safe inspection</h3><ol><li>Disconnect power and verify isolation.</li><li>Compare every part and pin with section 6.</li><li>Inspect for damage, loose connections, and unintended shorts with power off.</li><li>Record actual readings separately as MEASURED; never overwrite the design record.</li></ol><p>Fault predictions and board-specific disassembly: UNKNOWN.</p>');
  html += section('13 · Datasheets, revision history, and unknowns', `<h3>Datasheets / physical pinouts</h3><p>${parts.map((part) => `${esc(part.ref)}: ${esc(part.datasheet)}`).join('<br>')}</p><h3>Revision history</h3><p>Revision ${esc(circuit.revision)} is the current supplied record. Earlier revisions: UNKNOWN.</p><h3>Open questions and unknowns</h3><ul>${unknowns.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>`);
  html += section('14 · Validation and geometry evidence', `<p>Validation errors: ${report.errors.length}; supplied warnings: ${report.warnings.length}; calculation warnings: ${calculationWarnings.length}; layout errors: ${layout.errors?.length ?? 'see report'}.</p>${report.errors.length ? pre(report.errors) : '<p>No validation errors in this build.</p>'}<details><summary>Complete layout record</summary>${pre(layout)}</details>`);
  html += section('15 · Complete source record', `<p>The canonical JSON below is the single source used for the drawing, BOM, netlist, SPICE export, calculations, and this manual.</p><details open><summary>Circuit JSON</summary>${pre(circuitJson(circuit))}</details><details><summary>Validation report</summary>${pre(report)}</details>${circuit.properties ? `<details><summary>Additional circuit properties</summary>${pre(circuit.properties)}</details>` : ''}`);
  return html;
}

export function manualHtml(circuit, report, layout, calculations, simulation = null, svg = '', { full = false } = {}) {
  const data = manualData(circuit, report, layout, calculations, simulation);
  const body = manualBody(data, svg);
  if (!full) return body;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(circuit.title)} · Service manual</title><style>body{font:14px/1.55 Inter,Arial,sans-serif;color:#17233c;max-width:1100px;margin:32px auto;padding:0 24px}h1,h2,h3{line-height:1.2}h2{margin-top:36px;border-bottom:2px solid #dfe5ef;padding-bottom:8px}table{border-collapse:collapse;width:100%;margin:12px 0}th,td{border:1px solid #d8e0eb;padding:7px;text-align:left;vertical-align:top}th{background:#f1f4f9}pre{white-space:pre-wrap;word-break:break-word;background:#f6f8fb;padding:12px;overflow:auto}.warning{background:#fff4d6;padding:12px;border-left:4px solid #d98b00}.manual-schematic{overflow:auto;border:1px solid #d8e0eb;padding:8px}.part-record{border:1px solid #d8e0eb;padding:12px;margin:12px 0}details{margin:8px 0}summary{cursor:pointer}@media print{html,body{margin:0;max-width:none;width:auto;min-width:0;padding:0}.no-print{display:none}.manual-section{break-inside:auto}.manual-section h2,.manual-section h3{break-after:avoid;page-break-after:avoid}.part-record{break-inside:avoid}.manual-schematic{overflow:visible;width:100%}.manual-schematic svg{display:block;width:100%!important;height:auto!important;max-width:100%!important}.manual-section table{table-layout:fixed}.manual-section th,.manual-section td{overflow-wrap:anywhere;word-break:break-word}.manual-section pre{overflow:visible}}@page{size:A4;margin:12mm}</style></head><body><h1>${esc(circuit.title)} · Service manual</h1><p>Revision ${esc(circuit.revision)} · Circuit hash ${esc(report.hash)} · Generated by CircuitLens</p>${body}</body></html>`;
}

function markdownTable(headers, body) {
  return `| ${headers.join(' | ')} |\n| ${headers.map(() => '---').join(' | ')} |\n${body.map((row) => `| ${row.map((cell) => String(cell ?? 'UNKNOWN').replace(/\|/g, '\\|')).join(' | ')} |`).join('\n')}`;
}

export function manualMarkdown(circuit, report, layout, calculations, simulation = null) {
  const data = manualData(circuit, report, layout, calculations, simulation);
  let md = `# ${circuit.title} · Service manual\n\nRevision: ${circuit.revision}  \nCircuit hash: ${report.hash}  \nSchema: ${circuit.schema}  \nGround: ${circuit.ground}\n\n## Safety and evidence\n\n**${data.safety.level}**\n\n${data.safety.warnings.map((warning) => `- ${warning}`).join('\n')}\n\nCALCULATED is a formula result. SIMULATED requires actual engine output. MEASURED requires user-entered bench evidence. UNKNOWN is not a guess.\n\n## Purpose\n\n${circuit.description || 'UNKNOWN'}\n\n## Component record\n\n${markdownTable(['Ref', 'Type', 'Value', 'Pins', 'Purpose', 'Rating', 'Provenance', 'Datasheet'], data.parts.map((part) => [part.ref, part.type, part.value, part.pins, part.purpose, part.rating, part.provenance, part.datasheet]))}\n\n## Pin-to-pin wiring\n\n${markdownTable(['Net', 'Endpoints'], data.nets.map((net) => [net.name, net.endpoints.join(', ')]))}\n\n## Bill of materials\n\n${markdownTable(['Ref', 'Type', 'Value', 'Purpose', 'Rating', 'Provenance'], data.bom.map((item) => [item.ref, item.type, item.value, item.purpose, item.rating, item.provenance]))}\n\n## Calculations\n\n${calculations.length ? calculations.map((item) => `### ${item.label}\n\n- Formula: ${item.formula}\n- Result: ${item.value === null ? 'UNKNOWN' : formatCalculated(item.value, item.unit)}\n- Evidence: ${item.evidence}\n- Limits: ${item.limitations}`).join('\n\n') : 'No supported calculation was inferred.'}\n\n## Simulation\n\n${simulation ? `Status: ${simulation.status || 'UNKNOWN'}; analysis: ${simulation.analysis || 'UNKNOWN'}; circuit hash match: ${simulation.circuitHash === report.hash}\n\n${simulation.errors?.length ? `Errors:\n\n\`\`\`text\n${simulation.errors.join('\n')}\n\`\`\`` : ''}\n\n${simulation.raw ? `Actual raw engine output:\n\n\`\`\`json\n${JSON.stringify(simulation.raw, null, 2)}\n\`\`\`` : 'No raw engine output was returned.'}` : 'NOT RUN. No simulation result is embedded.'}\n\n## Test points\n\n${markdownTable(['Net', 'Expected', 'Evidence', 'Note'], data.testPoints.map((point) => [point.net, point.expected, point.evidence, point.note]))}\n\n## Assembly, adjustment, and troubleshooting\n\nUse the pin-to-pin table for wiring. Physical board layout, adjustment procedure, fault predictions, and disassembly instructions are UNKNOWN unless separately supplied. Disconnect power before inspection or continuity checks.\n\n## Open questions and unknowns\n\n${data.unknowns.map((item) => `- ${item}`).join('\n')}\n\n## Validation and geometry\\n\\n- Validation errors: ${report.errors.length}\\n- Supplied warnings: ${report.warnings.length}\\n- Calculation warnings: ${calculations.filter((item) => item.warning || item.status === 'WARNING').length}\\n- Layout errors: ${layout.errors?.length ?? 0}\\n\\n## Complete source record\n\n\`\`\`json\n${circuitJson(circuit)}\n\`\`\`\n\n## Layout record\n\n\`\`\`json\n${JSON.stringify(layout, null, 2)}\n\`\`\`\n`;
  return md;
}
