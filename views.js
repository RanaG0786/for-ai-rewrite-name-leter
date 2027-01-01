import { formatQuantity } from './src/units.js';
import { formatCalculated } from './src/calculations.js';
import { simulationChart, simulationTable } from './chart.js';
import { escapeXml } from './src/symbols.js';

const esc = (value) => escapeXml(typeof value === 'object' ? JSON.stringify(value) : value ?? 'UNKNOWN');
const findingHtml = (item) => `<div class="finding ${item.severity === 'error' ? '' : item.severity}"><strong>${esc(item.rule || 'CHECK')} · ${esc(item.message)}</strong><p>${esc(item.where || 'circuit')}</p><small><strong>Fix:</strong> ${esc(item.fix || 'Review this record.')}</small></div>`;

export function checksHtml(state) {
  const { report, layoutErrors, roundTripErrors = [], calculations, simulation } = state;
  if (!report) return '<div class="content-pad"><h2>No circuit loaded</h2></div>';
  const errors = [...report.errors, ...layoutErrors, ...roundTripErrors];
  const calculationWarnings = calculations.filter((item) => item.warning || item.status === 'WARNING').map((item) => ({ rule: 'RATING', severity: 'warning', message: `${item.label} exceeds a supplied rating`, where: item.formula, fix: item.limitations }));
  const warnings = [...report.warnings, ...calculationWarnings];
  const notes = report.notes;
  const simulationHtml = simulation ? `<div class="simulation-result ${simulation.ok ? 'success' : 'error'}"><h3>${simulation.ok ? 'SIMULATED · actual local output' : 'NOT RUN · no result claimed'}</h3><p><strong>${esc(simulation.analysis)}</strong> · ${esc(simulation.engine || 'engine unavailable')}</p>${simulation.ok ? `<p>Circuit hash: ${esc(simulation.circuitHash)} · ${simulation.traces.length} signals</p>${simulationChart(simulation)}<div class="chart-wrap">${simulationTable(simulation)}</div><details><summary>Actual engine output</summary><pre>${esc(simulation.raw?.header || JSON.stringify(simulation.raw, null, 2))}</pre></details>` : `<p>${esc((simulation.errors || []).join('\n'))}</p>${simulation.deck ? `<details><summary>Generated deck (not run successfully)</summary><pre>${esc(simulation.deck)}</pre></details>` : ''}`}</div>` : '';
  return `<div class="content-pad"><div class="content-heading-row"><div><h2>Checks & simulation</h2><p>Fail-closed validation before any export or safety claim.</p></div><span class="status-pill ${errors.length ? 'error' : warnings.length ? 'warn' : ''}">${errors.length ? 'BLOCKED' : warnings.length ? 'REVIEW' : 'PASS'}</span></div>
  <div class="summary-cards"><div class="summary-card ${errors.length ? 'bad' : 'good'}"><strong>${errors.length}</strong><span>errors</span></div><div class="summary-card"><strong>${warnings.length}</strong><span>warnings</span></div><div class="summary-card"><strong>${calculations.length}</strong><span>calculations</span></div><div class="summary-card ${simulation?.ok ? 'good' : ''}"><strong>${simulation?.ok ? 'RUN' : '—'}</strong><span>simulation</span></div></div>
  <div class="panel-card"><h3>Local SPICE simulation</h3><div class="simulation-controls"><label>Analysis<select id="analysisSelect"><option value="op" ${state.analysis === 'op' ? 'selected' : ''}>DC operating point</option><option value="ac" ${state.analysis === 'ac' ? 'selected' : ''}>AC frequency response</option><option value="tran" ${state.analysis === 'tran' ? 'selected' : ''}>Transient waveform</option></select></label><button data-action="run-simulation">Run simulation →</button></div><p class="table-note">The engine runs on this app server. Unsupported models and missing waveforms return NOT RUN; values are never invented.</p>${simulationHtml}</div>
  <div class="panel-card"><h3>Findings</h3>${errors.length || warnings.length || notes.length ? [...errors, ...warnings, ...notes].map(findingHtml).join('') : '<ul class="pass-list"><li>Schema and required fields passed</li><li>Reference designators and pin assignments passed</li><li>Net connectivity and ground checks passed</li><li>Automatic layout geometry passed</li><li>Independent SVG geometry round trip passed</li><li>All outputs use the same circuit hash</li></ul>'}</div>
  <div class="panel-card"><h3>Calculated checks <span class="tab-count">${calculations.length}</span></h3>${calculations.length ? calculations.map((item) => `<div class="finding ${item.warning || item.status === 'WARNING' ? 'warning' : 'note'}"><strong>${esc(item.label)} · ${esc(item.status)}</strong><p>${esc(item.formula)} → ${item.value === null ? 'UNKNOWN' : esc(formatCalculated(item.value, item.unit))}</p><small>${esc(item.evidence)} · ${esc(item.limitations)}</small></div>`).join('') : '<p class="table-note">No supported formula was inferred. This is not a failure; add a reviewed calculation or measurement.</p>'}</div></div>`;
}

export function partsHtml(state) {
  const { circuit, report } = state;
  if (!circuit || !report) return '<div class="content-pad">No valid circuit loaded.</div>';
  const partRows = circuit.parts.map((part) => `<tr class="clickable" data-select-ref="${esc(part.ref)}"><td><strong>${esc(part.ref)}</strong></td><td>${esc(part.type)}</td><td>${esc(formatQuantity(part.value))}</td><td>${esc(part.purpose || 'UNKNOWN')}<small>${esc(part.provenance || 'UNKNOWN')}</small></td><td>${esc(part.rating ? JSON.stringify(part.rating) : 'UNKNOWN')}</td></tr>`).join('');
  const netRows = report.nets.map((net) => `<tr><td><strong>${esc(net.name)}</strong></td><td>${net.name === circuit.ground ? 'GROUND' : 'SIGNAL / SUPPLY'}</td><td>${esc(net.endpoints.join(', '))}</td><td>${net.endpoints.length}</td></tr>`).join('');
  return `<div class="content-pad"><div class="content-heading-row"><div><h2>Parts & nets</h2><p>Derived directly from the canonical circuit JSON.</p></div><span class="status-pill">${circuit.parts.length} PARTS · ${report.nets.length} NETS</span></div><div class="panel-card"><h3>Component register</h3><div class="table-scroll"><table class="data-table"><thead><tr><th>Ref</th><th>Type</th><th>Value</th><th>Purpose / provenance</th><th>Rating</th></tr></thead><tbody>${partRows}</tbody></table></div><p class="table-note">Click a row to inspect the part. UNKNOWN is shown explicitly; no rating or purpose is guessed.</p></div><div class="panel-card"><h3>Net list</h3><div class="table-scroll"><table class="data-table"><thead><tr><th>Net</th><th>Kind</th><th>Endpoints</th><th>Pins</th></tr></thead><tbody>${netRows}</tbody></table></div></div></div>`;
}

export function healthHtml(state) {
  const errors = (state.report?.errors.length || 0) + (state.layoutErrors?.length || 0) + (state.roundTripErrors?.length || 0);
  const calculationWarnings = state.calculations?.filter((item) => item.warning || item.status === 'WARNING').length || 0;
  const warnings = (state.report?.warnings.length || 0) + calculationWarnings;
  const type = errors ? 'error' : warnings ? 'warn' : '';
  const title = errors ? 'Needs attention' : warnings ? 'Review recommended' : 'Ready to review';
  const copy = errors ? 'Fix the listed errors before exporting or simulating.' : warnings ? 'The circuit is structurally valid; read the warnings and calculated limits before building.' : 'The current circuit passed structural, layout, and independent SVG round-trip checks; calculated ratings still require review.';
  return `<div class="health-top"><span class="health-dot ${type}"></span><strong>${title}</strong></div><p>${copy}</p>`;
}

export function selectionHtml(state) {
  const part = state.circuit?.parts.find((item) => item.ref === state.selectedRef);
  if (!part) return '<h3>Component inspector</h3><div class="empty-selection">Select a component on the schematic or in the parts table to see every supplied field.</div>';
  return `<h3>Component inspector</h3><div class="selected-card"><span class="selected-ref">${esc(part.ref)}</span><p>${esc(part.type)} · ${esc(formatQuantity(part.value))}</p><dl><dt>Purpose</dt><dd>${esc(part.purpose || 'UNKNOWN')}</dd><dt>Pins → nets</dt><dd>${esc(Object.entries(part.pins).map(([pin, net]) => `${pin}: ${net}`).join(' · '))}</dd><dt>Symbol variant</dt><dd>${esc(part.properties?.symbol_variant || (part.type === 'library_symbol' ? 'REQUIRED' : 'W1 default'))}</dd><dt>Rating</dt><dd>${esc(part.rating ? JSON.stringify(part.rating) : 'UNKNOWN')}</dd><dt>Provenance</dt><dd>${esc(part.provenance || 'UNKNOWN')}</dd><dt>Datasheet</dt><dd>${esc(part.datasheet || 'UNKNOWN')}</dd></dl></div>`;
}

export function questionsHtml(state) {
  const questions = Array.isArray(state.circuit?.questions) ? state.circuit.questions : [];
  if (!questions.length) return '';
  return `<h3>Before you build</h3>${questions.map((question) => `<div class="question-item">${esc(question)}</div>`).join('')}`;
}
