import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseText } from './src/parser.js';
import { validateCircuit } from './src/validate.js';
import { makeLayout, validateLayout } from './src/layout.js';
import { renderSchematic } from './src/render.js';
import { calculateCircuit } from './src/calculations.js';
import { bomCsv, circuitJson, exportReport, netlistJson, roundTripMatchesCircuit } from './src/export.js';
import { manualHtml, manualMarkdown } from './src/manual.js';
import { runSimulation } from './src/simulation.js';
import { roundTripSchematic } from './src/roundtrip.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.md': 'text/markdown; charset=utf-8', '.webmanifest': 'application/manifest+json' };

function json(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
  response.end(JSON.stringify(value));
}
async function body(request) {
  let text = '';
  for await (const chunk of request) { text += chunk; if (text.length > 2_000_000) throw new Error('Request body is too large.'); }
  return JSON.parse(text || '{}');
}
function build(input) {
  const report = validateCircuit(input);
  if (!report.ok) return { ok: false, report };
  const circuit = report.circuit, layout = makeLayout(circuit), layoutErrors = validateLayout(circuit, layout);
  const calculations = calculateCircuit(circuit);
  let svg = '', roundTrip = null;
  if (!layoutErrors.length) {
    try {
      svg = renderSchematic(circuit, layout, { hash: report.hash });
      roundTrip = roundTripSchematic(svg, circuit);
    } catch (error) {
      roundTrip = { ok: false, circuit: null, errors: [{ rule: 'W4-001', severity: 'error', message: `Could not render or read the schematic: ${error.message}`, where: 'svg', fix: 'Regenerate the drawing; do not export it.' }] };
    }
  }
  const ok = layoutErrors.length === 0 && roundTripMatchesCircuit(roundTrip, circuit);
  const roundTripErrors = roundTrip?.errors || [];
  const artifacts = ok ? { 'circuit.json': circuitJson(circuit), 'sheet.svg': svg, 'bom.csv': bomCsv(circuit), 'netlist.json': netlistJson(circuit), 'manual.md': manualMarkdown(circuit, report, { ...layout, errors: layoutErrors }, calculations), 'manual.html': manualHtml(circuit, report, { ...layout, errors: layoutErrors }, calculations, null, svg, { full: true }), 'report.json': exportReport(report, layout, layoutErrors, calculations, roundTrip) } : {};
  return { ok, report, circuit, layout, layoutErrors, calculations, svg: ok ? svg : '', roundTrip, roundTripErrors, artifacts };
}

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      if (request.method === 'GET' && url.pathname === '/api/health') return json(response, 200, { ok: true, app: 'CircuitLens', simulation: 'local optional engine' });
      if (request.method !== 'POST') return json(response, 405, { error: 'POST required' });
      const input = await body(request);
      if (url.pathname === '/api/parse') {
        const parsed = parseText(input.text || '');
        return json(response, 200, parsed.circuit ? { ...parsed, report: validateCircuit(parsed.circuit) } : parsed);
      }
      if (url.pathname === '/api/check') return json(response, 200, build(input.circuit || input));
      if (url.pathname === '/api/simulate') return json(response, 200, await runSimulation(input.circuit || input, input.analysis || 'op'));
      return json(response, 404, { error: 'Unknown API route' });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return json(response, 405, { error: 'GET required' });
    const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const file = path.resolve(root, `.${pathname}`);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return json(response, 404, { error: 'Not found' });
    response.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    if (request.method === 'HEAD') return response.end();
    fs.createReadStream(file).pipe(response);
  } catch (error) { json(response, 400, { error: error.message }); }
});
const port = Number(process.env.PORT || 3000);
server.listen(port, '0.0.0.0', () => console.log(`CircuitLens running at http://0.0.0.0:${port}`));
