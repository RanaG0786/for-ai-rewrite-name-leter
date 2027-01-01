import { ALL_EXAMPLES, getExample } from './src/examples.js';
import { parseText, DSL_HELP } from './src/parser.js';
import { validateCircuit } from './src/validate.js';
import { makeLayout, validateLayout } from './src/layout.js';
import { renderSchematic } from './src/render.js';
import { catalogVariants, getTscircuitVariant, resolveLibraryPinMap, suggestedPartType } from './src/tscircuit.js';
import { renderLibraryPreview } from './src/tscircuit-render.js';
import { calculateCircuit } from './src/calculations.js';
import { bomCsv, circuitJson, exportReport, exportSpice, netlistJson, roundTripMatchesCircuit } from './src/export.js';
import { manualHtml, manualMarkdown } from './src/manual.js';
import { checksHtml, healthHtml, partsHtml, questionsHtml, selectionHtml } from './views.js';
import { roundTripSchematic } from './src/roundtrip.js';

const $ = (selector) => document.querySelector(selector);
const SYMBOL_VARIANTS = catalogVariants();
const inputText = $('#inputText');
const svgHost = $('#svgHost');
const canvas = $('#schematicCanvas');
const state = {
  circuit: null, report: null, layout: null, layoutErrors: [], calculations: [], simulation: null,
  analysis: 'op', mode: 'describe', view: 'schematic', selectedRef: null, svg: '',
  roundTrip: null, roundTripErrors: [], zoom: 1, history: [], historyIndex: -1,
};

function toast(message, type = '') {
  const element = $('#toast'); element.textContent = message; element.className = `toast show ${type}`;
  clearTimeout(toast.timer); toast.timer = setTimeout(() => { element.className = 'toast'; }, 3600);
}
function copy(value) { return JSON.parse(JSON.stringify(value)); }
function outputsReady() {
  return Boolean(state.circuit && state.report?.ok && state.layoutErrors.length === 0 && roundTripMatchesCircuit(state.roundTrip, state.circuit));
}
function renderAndVerify(selectedRef = state.selectedRef) {
  state.svg = ''; state.roundTrip = null; state.roundTripErrors = [];
  if (!state.circuit || !state.report?.ok || state.layoutErrors.length) return;
  try {
    state.svg = renderSchematic(state.circuit, state.layout, { hash: state.report.hash, selectedRef });
    state.roundTrip = roundTripSchematic(state.svg, state.circuit);
    state.roundTripErrors = state.roundTrip.errors;
  } catch (error) {
    state.svg = '';
    state.roundTrip = { ok: false, circuit: null, errors: [{ rule: 'W4-001', severity: 'error', message: `Could not render or read the schematic: ${error.message}`, where: 'svg', fix: 'Regenerate the drawing; do not export it.' }] };
    state.roundTripErrors = state.roundTrip.errors;
  }
}
function setInput(text, mode = state.mode) {
  inputText.value = text || ''; state.mode = mode; $('#charCount').textContent = `${inputText.value.length} chars`;
  $('#inputModeHint').textContent = mode === 'json' ? 'Canonical JSON or line-based DSL' : 'Plain text, DSL, or JSON';
  document.querySelectorAll('[data-mode]').forEach((button) => button.classList.toggle('active', button.dataset.mode === mode));
  saveLocal();
}
function saveLocal() {
  try { localStorage.setItem('circuitlens.current', JSON.stringify({ circuit: state.circuit, input: inputText.value, mode: state.mode })); } catch { /* storage is optional */ }
}
function pushHistory() {
  if (!state.circuit) return;
  const serialized = JSON.stringify(state.circuit);
  if (state.history[state.historyIndex] === serialized) return;
  state.history = state.history.slice(0, state.historyIndex + 1); state.history.push(serialized); state.historyIndex = state.history.length - 1;
}
function loadCircuit(input, { record = true, resetView = false, selectedRef = null } = {}) {
  const report = validateCircuit(input); state.report = report; state.simulation = null; state.selectedRef = selectedRef;
  state.circuit = report.circuit; state.layout = null; state.layoutErrors = []; state.calculations = []; state.svg = ''; state.roundTrip = null; state.roundTripErrors = [];
  if (report.ok) {
    state.layout = makeLayout(report.circuit); state.layoutErrors = validateLayout(report.circuit, state.layout);
    state.calculations = calculateCircuit(report.circuit);
    renderAndVerify(state.selectedRef);
  }
  if (record) pushHistory();
  state.zoom = 1;
  if (resetView) setView('schematic');
  renderAll(); canvas.scrollLeft = 0; canvas.scrollTop = 0; saveLocal();
  return outputsReady();
}
function setView(view) {
  state.view = view;
  document.querySelectorAll('.view').forEach((element) => { element.hidden = element.id !== `view-${view}`; });
  document.querySelectorAll('[data-view]').forEach((button) => button.classList.toggle('active', button.dataset.view === view));
}
function renderAll() {
  const report = state.report, circuit = state.circuit;
  $('#projectTitle').value = circuit?.title || 'Untitled circuit';
  $('#canvasTitle').textContent = circuit?.title || 'No circuit';
  $('#layoutBadge').textContent = state.layout?.mode?.replace('-', ' ').toUpperCase() || 'NO LAYOUT';
  $('#hashLabel').textContent = report?.hash ? `HASH ${report.hash}` : 'HASH —';
  $('#partCount').textContent = circuit?.parts?.length || 0; $('#netCount').textContent = report?.nets?.length || 0;
  const errors = (report?.errors.length || 0) + state.layoutErrors.length + state.roundTripErrors.length;
  $('#errorCount').textContent = errors; $('#checkCount').textContent = errors; $('#checkCount').classList.toggle('error', errors > 0);
  const reviewWarnings = (report?.warnings.length || 0) + (state.calculations?.filter((item) => item.warning || item.status === 'WARNING').length || 0);
  const status = $('#buildStatus');
  status.textContent = errors ? 'BLOCKED' : reviewWarnings ? 'REVIEW' : 'READY'; status.className = `status-pill ${errors ? 'error' : reviewWarnings ? 'warn' : ''}`;
  svgHost.innerHTML = state.svg; $('#canvasEmpty').hidden = Boolean(state.svg);
  $('#checksContent').innerHTML = checksHtml(state); $('#partsContent').innerHTML = partsHtml(state);
  $('#healthCard').innerHTML = healthHtml(state); $('#selectionPanel').innerHTML = selectionHtml(state); $('#questionsPanel').innerHTML = questionsHtml(state);
  if (state.svg && outputsReady()) $('#manualContent').innerHTML = manualHtml(circuit, report, { ...state.layout, errors: state.layoutErrors }, state.calculations, state.simulation, state.svg);
  else $('#manualContent').innerHTML = `<div class="manual-section"><h2>Manual unavailable</h2><p>Fix the validation errors before generating the service record.</p></div>`;
  $('#undoBtn').disabled = state.historyIndex <= 0; $('#redoBtn').disabled = state.historyIndex >= state.history.length - 1;
  applyViewBox();
  updateSymbolCatalogStatus();
}
function buildFromInput() {
  const parsed = parseText(inputText.value);
  if (!parsed.circuit) {
    state.circuit = null; state.report = { ok: false, circuit: null, errors: parsed.errors || [], warnings: [], notes: [], nets: [], hash: null };
    state.layout = null; state.layoutErrors = []; state.calculations = []; state.svg = ''; state.roundTrip = null; state.roundTripErrors = []; state.simulation = null; renderAll(); setView('checks');
    toast(parsed.errors?.[0]?.message || 'Could not parse the circuit.', 'error'); return;
  }
  const ok = loadCircuit(parsed.circuit, { record: true });
  setView(ok ? 'schematic' : 'checks'); toast(ok ? 'Circuit built and checked.' : 'Circuit needs attention — open Checks.', ok ? 'success' : 'error');
}
function loadExample(id) {
  const example = getExample(id); if (!example) return;
  setInput(example.text, example.mode || 'describe');
  const ok = loadCircuit(example.circuit, { record: true, resetView: true });
  toast(ok ? `${example.label} loaded and geometry verified.` : `${example.label} needs attention — open Checks.`, ok ? 'success' : 'error');
}
function selectPart(ref) { state.selectedRef = ref; renderAndVerify(ref); renderAll(); }

function fillSymbolOptions() {
  const select = $('#symbolSelect');
  const previous = select.value;
  const query = $('#symbolSearch').value.trim().toLowerCase();
  const matches = SYMBOL_VARIANTS.filter((variant) => !query || `${variant.name} ${variant.family} ${variant.ports.flatMap((port) => port.labels).join(' ')}`.toLowerCase().includes(query));
  select.replaceChildren();
  for (const variant of matches) {
    const option = document.createElement('option');
    option.value = variant.name;
    option.textContent = `${variant.name} · ${variant.ports.length} port${variant.ports.length === 1 ? '' : 's'}`;
    select.append(option);
  }
  if (matches.some((variant) => variant.name === previous)) select.value = previous;
  updateSymbolPreview();
}

function updateSymbolPreview() {
  const variant = getTscircuitVariant($('#symbolSelect').value);
  $('#symbolPreview').innerHTML = variant ? renderLibraryPreview(variant) : '';
  updateSymbolCatalogStatus();
}

function updateSymbolCatalogStatus() {
  const select = $('#symbolSelect');
  if (!select) return;
  const variant = getTscircuitVariant(select.value);
  const part = state.circuit?.parts.find((item) => item.ref === state.selectedRef);
  const resolution = variant && part ? resolveLibraryPinMap(part, variant) : null;
  let message = variant ? `${variant.name} · ${variant.ports.length} port${variant.ports.length === 1 ? '' : 's'}` : 'No matching symbols.';
  if (variant && !part) {
    const suggested = suggestedPartType(variant);
    message += suggested === 'library_symbol' ? ' · explicit library_symbol pinout required' : ` · suggested type: ${suggested}`;
  }
  if (!part) message += ' Select a component to apply it.';
  else if (variant && resolution?.ok) message += ` · Compatible with ${part.ref}; nets stay unchanged.`;
  else if (variant) message += ` · ${part.ref} needs an explicit pin mapping; apply is blocked.`;
  $('#symbolCatalogStatus').textContent = message;
  $('#applySymbol').disabled = !resolution?.ok;
  $('#clearSymbol').disabled = !part || part.type === 'library_symbol' || !part.properties?.symbol_variant;
}

function applySymbolVariant(clear = false) {
  const part = state.circuit?.parts.find((item) => item.ref === state.selectedRef);
  if (!part) { toast('Select a component first.', 'error'); return; }
  if (clear) {
    if (part.type === 'library_symbol') { toast('A library_symbol needs an explicit variant and pinout.', 'error'); return; }
    const updated = copy(state.circuit);
    const target = updated.parts.find((item) => item.ref === part.ref);
    if (target.properties) {
      delete target.properties.symbol_variant;
      if (!Object.keys(target.properties).length) delete target.properties;
    }
    const ok = loadCircuit(updated, { record: true, selectedRef: part.ref });
    toast(ok ? `${part.ref} uses its W1 default artwork.` : 'The circuit needs attention — open Checks.', ok ? 'success' : 'error');
    return;
  }
  const variant = getTscircuitVariant($('#symbolSelect').value);
  const resolution = variant ? resolveLibraryPinMap(part, variant) : null;
  if (!resolution?.ok) { toast(resolution?.issues?.[0]?.message || 'Choose a compatible symbol variant.', 'error'); return; }
  const updated = copy(state.circuit);
  const target = updated.parts.find((item) => item.ref === part.ref);
  target.properties = { ...(target.properties || {}), symbol_variant: variant.name };
  const ok = loadCircuit(updated, { record: true, selectedRef: part.ref });
  toast(ok ? `${part.ref} uses ${variant.name}; nets are unchanged.` : 'Symbol applied, but the circuit needs attention — open Checks.', ok ? 'success' : 'error');
}

function restoreHistory(index) {
  if (index < 0 || index >= state.history.length) return;
  state.historyIndex = index; loadCircuit(JSON.parse(state.history[index]), { record: false });
}
function applyViewBox() {
  const svg = svgHost.querySelector('svg'); if (!svg || !state.layout) return;
  // Scale the sheet itself, rather than cropping it with a changing viewBox.
  svg.setAttribute('viewBox', `0 0 ${state.layout.width} ${state.layout.height}`);
  svg.style.width = `${state.layout.width * state.zoom}px`;
  svg.style.height = `${state.layout.height * state.zoom}px`;
  $('#zoomLabel').textContent = `${Math.round(state.zoom * 100)}%`;
}
function zoomBy(factor) {
  const previous = state.zoom;
  const next = Math.max(0.1, Math.min(8, previous * factor));
  if (next === previous) return;
  const centerX = (canvas.scrollLeft + canvas.clientWidth / 2) / previous;
  const centerY = (canvas.scrollTop + canvas.clientHeight / 2) / previous;
  state.zoom = next; applyViewBox();
  canvas.scrollLeft = centerX * next - canvas.clientWidth / 2;
  canvas.scrollTop = centerY * next - canvas.clientHeight / 2;
}
function fitCanvas() {
  if (!state.layout) return;
  const style = getComputedStyle(canvas);
  const availableWidth = Math.max(100, canvas.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
  const availableHeight = Math.max(100, canvas.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom));
  state.zoom = Math.max(0.1, Math.min(1, availableWidth / state.layout.width, availableHeight / state.layout.height));
  applyViewBox(); canvas.scrollLeft = 0; canvas.scrollTop = 0;
}
function download(filename, content, type = 'text/plain;charset=utf-8') {
  const blob = content instanceof Blob ? content : new Blob([content], { type }); const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function safeName() { return (state.circuit?.title || 'circuit').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'circuit'; }
function exportPng() {
  if (!outputsReady()) return toast(state.roundTripErrors[0]?.message || 'Build a valid, geometry-verified schematic first.', 'error');
  const svg = state.svg, layout = state.layout, hash = state.report.hash, roundTrip = state.roundTrip, name = safeName();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })), image = new Image();
  const stillCurrent = () => outputsReady() && state.svg === svg && state.layout === layout && state.report?.hash === hash && state.roundTrip === roundTrip;
  image.onload = () => {
    if (!stillCurrent()) { URL.revokeObjectURL(url); return toast('The circuit changed before PNG export; no stale drawing was downloaded.', 'error'); }
    const scale = 2, canvasElement = document.createElement('canvas');
    canvasElement.width = layout.width * scale; canvasElement.height = layout.height * scale;
    const context = canvasElement.getContext('2d'); context.fillStyle = '#fff'; context.fillRect(0, 0, canvasElement.width, canvasElement.height); context.drawImage(image, 0, 0, canvasElement.width, canvasElement.height);
    canvasElement.toBlob((blob) => {
      if (blob && stillCurrent()) download(`${name}.png`, blob, 'image/png');
      else if (blob) toast('The circuit changed before PNG export; no stale drawing was downloaded.', 'error');
      URL.revokeObjectURL(url);
    }, 'image/png');
  };
  image.onerror = () => { URL.revokeObjectURL(url); toast('PNG rendering failed; SVG export is still available.', 'error'); }; image.src = url;
}
function exportCurrent(kind) {
  if (!outputsReady()) return toast(state.roundTripErrors[0]?.message || 'Fix the circuit and geometry errors before exporting.', 'error');
  const name = safeName();
  if (kind === 'json') download(`${name}.json`, circuitJson(state.circuit), 'application/json');
  if (kind === 'svg' && state.svg) download(`${name}.svg`, state.svg, 'image/svg+xml');
  if (kind === 'png') exportPng();
  if (kind === 'bom') download(`${name}-bom.csv`, bomCsv(state.circuit), 'text/csv');
  if (kind === 'netlist') download(`${name}-netlist.json`, netlistJson(state.circuit), 'application/json');
  if (kind === 'spice') { const result = exportSpice(state.circuit, state.analysis, { svg: state.svg }); if (!result.ok) { toast(result.errors[0], 'error'); setView('checks'); } else download(`${name}.cir`, result.deck, 'text/plain'); }
  if (kind === 'manual-md') download(`${name}-service-manual.md`, manualMarkdown(state.circuit, state.report, { ...state.layout, errors: state.layoutErrors }, state.calculations, state.simulation), 'text/markdown');
  if (kind === 'manual-html') download(`${name}-service-manual.html`, manualHtml(state.circuit, state.report, { ...state.layout, errors: state.layoutErrors }, state.calculations, state.simulation, state.svg, { full: true }), 'text/html');
  if (kind === 'report') download(`${name}-report.json`, JSON.stringify(exportReport(state.report, state.layout, state.layoutErrors, state.calculations, state.roundTrip), null, 2), 'application/json');
}
async function runSimulation() {
  if (!outputsReady()) return toast('Fix the circuit errors before simulating.', 'error');
  const button = document.querySelector('[data-action="run-simulation"]'); if (button) { button.disabled = true; button.textContent = 'Running…'; }
  try {
    const response = await fetch(new URL('api/simulate', document.baseURI), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ circuit: state.circuit, analysis: state.analysis }) });
    const result = await response.json();
    if (result.circuitHash && result.circuitHash !== state.report.hash) throw new Error('The simulation belongs to a different circuit revision.');
    state.simulation = result; renderAll(); setView('checks'); toast(result.ok ? 'Simulation completed with actual engine output.' : 'Simulation NOT RUN — see the exact error.', result.ok ? 'success' : 'error');
  } catch (error) { state.simulation = { ok: false, status: 'NOT RUN', analysis: state.analysis, errors: [error.message] }; renderAll(); setView('checks'); toast(error.message, 'error'); }
  finally { const current = document.querySelector('[data-action="run-simulation"]'); if (current) { current.disabled = false; current.textContent = 'Run simulation →'; } }
}

// Input, examples, and workspace events.
$('#exampleButtons').innerHTML = ALL_EXAMPLES.map((example) => `<button class="example-button" data-example="${example.id}"><span class="example-icon">${example.id === 'led' ? 'D' : example.id.includes('rc') ? 'RC' : '÷'}</span><span><strong>${example.label}</strong><small>${example.short}</small></span></button>`).join('');
$('#dslHelp').textContent = DSL_HELP;
document.querySelectorAll('[data-example]').forEach((button) => button.addEventListener('click', () => loadExample(button.dataset.example)));
$('#buildBtn').addEventListener('click', buildFromInput);
inputText.addEventListener('input', () => { $('#charCount').textContent = `${inputText.value.length} chars`; saveLocal(); });
inputText.addEventListener('keydown', (event) => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); buildFromInput(); } });
document.querySelectorAll('[data-mode]').forEach((button) => button.addEventListener('click', () => {
  // Switching the input hint must never overwrite a user's draft.
  setInput(inputText.value, button.dataset.mode);
}));
document.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => setView(button.dataset.view)));
$('#manualTop').addEventListener('click', () => setView('manual'));
$('#projectTitle').addEventListener('change', (event) => { if (!state.circuit) return; const updated = copy(state.circuit); updated.title = event.target.value; loadCircuit(updated, { record: true }); });
$('#undoBtn').addEventListener('click', () => restoreHistory(state.historyIndex - 1)); $('#redoBtn').addEventListener('click', () => restoreHistory(state.historyIndex + 1));
$('#zoomIn').addEventListener('click', () => zoomBy(1.2)); $('#zoomOut').addEventListener('click', () => zoomBy(1 / 1.2)); $('#fitBtn').addEventListener('click', fitCanvas);
canvas.addEventListener('wheel', (event) => { event.preventDefault(); zoomBy(event.deltaY < 0 ? 1.1 : 1 / 1.1); }, { passive: false });
let drag = null, suppressPartClick = false;
canvas.addEventListener('pointerdown', (event) => { if (event.button !== 0) return; suppressPartClick = false; drag = { x: event.clientX, y: event.clientY, left: canvas.scrollLeft, top: canvas.scrollTop }; canvas.setPointerCapture(event.pointerId); });
canvas.addEventListener('pointermove', (event) => {
  if (!drag) return;
  const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 3) suppressPartClick = true;
  canvas.scrollLeft = drag.left - dx; canvas.scrollTop = drag.top - dy;
});
canvas.addEventListener('pointerup', () => { drag = null; }); canvas.addEventListener('pointercancel', () => { drag = null; });
svgHost.addEventListener('click', (event) => { if (suppressPartClick) { suppressPartClick = false; return; } const part = event.target.closest('.part'); if (part) selectPart(part.dataset.ref); });
$('#partsContent').addEventListener('click', (event) => { const row = event.target.closest('[data-select-ref]'); if (row) selectPart(row.dataset.selectRef); });
$('#checksContent').addEventListener('click', (event) => { if (event.target.closest('[data-action="run-simulation"]')) runSimulation(); });
$('#checksContent').addEventListener('change', (event) => { if (event.target.id === 'analysisSelect') state.analysis = event.target.value; });
document.querySelectorAll('[data-export]').forEach((button) => button.addEventListener('click', () => { exportCurrent(button.dataset.export); button.closest('details')?.removeAttribute('open'); }));
$('#downloadManual').addEventListener('click', () => exportCurrent('manual-html'));
$('#printManual').addEventListener('click', () => {
  if (!outputsReady()) return toast(state.roundTripErrors[0]?.message || 'Fix the circuit and geometry errors before printing.', 'error');
  setView('manual'); window.print();
});
document.addEventListener('click', (event) => { if (!event.target.closest('.export-menu')) document.querySelector('.export-menu')?.removeAttribute('open'); });
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') document.querySelector('.export-menu')?.removeAttribute('open');
  if (!(event.ctrlKey || event.metaKey)) return;
  if (event.key.toLowerCase() === 'z') { event.preventDefault(); restoreHistory(state.historyIndex + (event.shiftKey ? 1 : -1)); }
});

$('#symbolSearch').addEventListener('input', fillSymbolOptions);
$('#symbolSelect').addEventListener('change', updateSymbolPreview);
$('#applySymbol').addEventListener('click', () => applySymbolVariant(false));
$('#clearSymbol').addEventListener('click', () => applySymbolVariant(true));
$('#symbolCatalogCount').textContent = SYMBOL_VARIANTS.length;
fillSymbolOptions();

// Restore the last local workspace, or open a useful example.
let restored = false;
try { const saved = JSON.parse(localStorage.getItem('circuitlens.current')); if (saved?.circuit) { setInput(saved.input || '', saved.mode || 'describe'); loadCircuit(saved.circuit, { record: true }); restored = true; } } catch { /* ignore invalid local data */ }
if (!restored) { setInput(getExample('led').text, 'describe'); loadCircuit(getExample('led').circuit, { record: true }); }
if ('serviceWorker' in navigator && location.protocol === 'http:') navigator.serviceWorker.register('sw.js').catch(() => {});
