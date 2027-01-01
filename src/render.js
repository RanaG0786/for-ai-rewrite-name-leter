import { escapeXml, renderGround, renderNoConnect, renderPart } from './symbols.js';
import { layoutCoverageErrors, pinPosition, validateLayout } from './layout.js';
import { partPinNames } from './model.js';
import { analyzeWireLayout } from './wire-semantics.js';

export function junctionDots(layout, circuit) {
  if (!layout.wires.length) return [];
  const pins = [];
  for (const item of layout.placements) {
    const part = circuit.parts.find((candidate) => candidate.ref === item.ref) || item.part;
    for (const pin of partPinNames(part)) {
      const point = pinPosition({ ...item, part }, pin);
      const net = part?.pins?.[pin];
      if (point && part && net !== undefined) pins.push({ point, net, endpoint: `${item.ref}.${pin}` });
    }
  }
  return analyzeWireLayout(layout, pins).dots;
}

function wireSvg(layout) {
  return layout.wires.map((wire, index) => `<polyline class="wire" data-net="${escapeXml(wire.net)}" data-wire="${index}" points="${wire.points.map((point) => `${point.x},${point.y}`).join(' ')}"><title class="wire-net-name">${escapeXml(wire.net)}</title></polyline>`).join('');
}

function netLabels(layout) {
  return layout.wires.filter((wire) => wire.points.length === 2).map((wire) => {
    const [a, b] = wire.points;
    const distance = Math.hypot(b.x - a.x, b.y - a.y);
    if (distance < 130) return '';
    const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2 - 9;
    return `<g class="net-name" data-net="${escapeXml(wire.net)}"><rect x="${x - 24}" y="${y - 12}" width="48" height="16" rx="4"/>${`<text x="${x}" y="${y}" text-anchor="middle">${escapeXml(wire.net)}</text>`}</g>`;
  }).join('');
}

function noConnectMarkers(layout, circuit) {
  return (circuit.no_connect || []).map((endpoint) => {
    const match = String(endpoint).match(/^([^.]+)\.(.+)$/);
    if (!match) return '';
    const item = layout.placements.find((candidate) => candidate.ref === match[1]);
    if (!item) return '';
    const part = circuit.parts.find((candidate) => candidate.ref === match[1]) || item.part;
    const point = pinPosition({ ...item, part }, match[2]);
    return point ? renderNoConnect({ x: point.x, y: point.y, ref: match[1], pin: match[2] }) : '';
  }).join('');
}

export function renderSchematic(circuit, layout, { hash = '', selectedRef = null, title = circuit.title } = {}) {
  const coverageErrors = layoutCoverageErrors(circuit, layout);
  if (coverageErrors.length) throw new Error(`Cannot render schematic with invalid part coverage: ${coverageErrors.map((error) => error.message).join(' ')}`);
  const layoutErrors = validateLayout(circuit, layout);
  if (layoutErrors.length) throw new Error(`Cannot render schematic with invalid layout: ${layoutErrors.map((error) => error.message).join(' ')}`);
  const width = layout.width, height = layout.height;
  const dots = junctionDots(layout, circuit);
  const parts = layout.placements.map((item) => {
    const part = circuit.parts.find((candidate) => candidate.ref === item.ref);
    return part ? renderPart(part, item, circuit, { labeled: layout.mode === 'labeled-pin', selected: selectedRef === part.ref }) : '';
  }).join('');
  const grounds = layout.grounds.map(renderGround).join('');
  const dotsSvg = dots.map((dot) => `<circle class="junction" data-net="${escapeXml(dot.net)}" cx="${dot.x}" cy="${dot.y}" r="4"/>`).join('');
  const safeTitle = String(title).length >  thirtyCharacters() ? `${String(title).slice(0, thirtyCharacters() - 1)}…` : String(title);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="schematic-title schematic-desc" data-layout="${layout.mode}" data-circuit-hash="${escapeXml(hash)}" data-ground="${escapeXml(circuit.ground)}">
<title id="schematic-title">${escapeXml(title)} schematic</title><desc id="schematic-desc">Generated from the validated CircuitLens netlist. Layout mode: ${escapeXml(layout.mode)}.</desc>
<defs><pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#e8edf3" stroke-width="1"/></pattern></defs>
<style>
  .wire{fill:none;stroke:#253554;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}.lead{fill:none;stroke:#253554;stroke-width:2.2;stroke-linecap:round}.symbol{fill:none;stroke:#253554;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}.symbol-strong{stroke-width:3}.symbol-fill{fill:#253554}.signal{fill:none;stroke:#6574a0;stroke-width:1.8;stroke-linecap:round}.ref-label{font:600 15px Inter,Arial,sans-serif;fill:#17233c}.value-label{font:12px Inter,Arial,sans-serif;fill:#526079}.pin-name{font:10px Inter,Arial,sans-serif;fill:#69768c}.net-name text{font:10px Inter,Arial,sans-serif;fill:#69768c}.net-name rect{fill:#fff;stroke:none}.junction{fill:#253554}.ground .symbol,.ground .lead{stroke:#253554}.part.selected .symbol,.part.selected .lead{stroke:#5b5bd6}.part.selected .ref-label{fill:#5b5bd6}.net-label text{font:10px Inter,Arial,sans-serif;fill:#6574a0;paint-order:stroke;stroke:#fff;stroke-width:4px;stroke-linejoin:round}.sheet-title{font:600 18px Inter,Arial,sans-serif;fill:#17233c}.sheet-meta{font:10px Inter,Arial,sans-serif;fill:#69768c}
</style>
<rect width="${width}" height="${height}" fill="#ffffff"/><rect x="20" y="20" width="${width - 40}" height="${height - 40}" rx="4" fill="url(#grid)" stroke="#cbd4e2" stroke-width="1"/>
<text x="38" y="48" class="sheet-title">${escapeXml(safeTitle)}</text><text x="38" y="66" class="sheet-meta">CIRCUITLENS · VALIDATED NETLIST · REV ${escapeXml(circuit.revision)}</text>
<g class="wires">${wireSvg(layout)}</g>${netLabels(layout)}${grounds}${dotsSvg}<g class="parts">${parts}</g><g class="no-connects">${noConnectMarkers(layout, circuit)}</g>
<g class="title-block" transform="translate(${width - 275} ${height - 72})"><rect width="245" height="42" rx="4" fill="#f7f9fc" stroke="#cbd4e2"/><text x="12" y="17" class="sheet-meta">REV ${escapeXml(circuit.revision)} · ${escapeXml(layout.mode.toUpperCase())}</text><text x="12" y="32" class="sheet-meta">${escapeXml(hash || 'NOT HASHED')} · GENERATED SVG</text></g>
</svg>`;
}

function thirtyCharacters() { return 30; }
