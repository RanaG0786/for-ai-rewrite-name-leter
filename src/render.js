import { escapeXml, renderGround, renderPart } from './symbols.js';
import { pinPosition } from './layout.js';
import { PART_TYPES } from './model.js';

const key = (point) => `${Math.round(point.x * 100) / 100},${Math.round(point.y * 100) / 100}`;
const onSegment = (point, a, b) => {
  const cross = (point.x - a.x) * (b.y - a.y) - (point.y - a.y) * (b.x - a.x);
  if (Math.abs(cross) > 0.01) return false;
  return point.x >= Math.min(a.x, b.x) - 0.01 && point.x <= Math.max(a.x, b.x) + 0.01 && point.y >= Math.min(a.y, b.y) - 0.01 && point.y <= Math.max(a.y, b.y) + 0.01;
};

function segments(layout) {
  const result = [];
  layout.wires.forEach((wire, wireIndex) => wire.points.forEach((point, index) => {
    if (index > 0) result.push({ wireIndex, net: wire.net, a: wire.points[index - 1], b: point });
  }));
  return result;
}

function intersection(a, b, c, d) {
  if (a.x === b.x && c.y === d.y) {
    const point = { x: a.x, y: c.y };
    return onSegment(point, a, b) && onSegment(point, c, d) ? point : null;
  }
  if (a.y === b.y && c.x === d.x) {
    const point = { x: c.x, y: a.y };
    return onSegment(point, a, b) && onSegment(point, c, d) ? point : null;
  }
  if (a.x === b.x && c.x === d.x && a.x === c.x) return null;
  if (a.y === b.y && c.y === d.y && a.y === c.y) return null;
  return null;
}

export function junctionDots(layout, circuit) {
  if (!layout.wires.length) return [];
  const lines = segments(layout);
  const candidates = new Map();
  const add = (point) => candidates.set(key(point), point);
  lines.forEach((line) => { add(line.a); add(line.b); });
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const point = intersection(lines[i].a, lines[i].b, lines[j].a, lines[j].b);
    if (point) add(point);
  }
  const pins = [];
  for (const item of layout.placements) for (const pin of PART_TYPES[item.type]?.pins || []) {
    const point = pinPosition(item, pin);
    const part = circuit.parts.find((candidate) => candidate.ref === item.ref);
    if (point && part) pins.push({ point, net: part.pins[pin], endpoint: `${item.ref}.${pin}` });
  }
  const dots = [];
  for (const point of candidates.values()) {
    const incident = lines.filter((line) => onSegment(point, line.a, line.b));
    const nets = new Set(incident.map((line) => line.net));
    const incidentPins = pins.filter((pin) => onSegment(pin.point, point, point) && Math.abs(pin.point.x - point.x) < 0.01 && Math.abs(pin.point.y - point.y) < 0.01);
    const tJunction = incident.length === 2 && incident.some((line) => (Math.abs(line.a.x - point.x) < 0.01 && Math.abs(line.a.y - point.y) < 0.01) || (Math.abs(line.b.x - point.x) < 0.01 && Math.abs(line.b.y - point.y) < 0.01)) && incident.some((line) => !((Math.abs(line.a.x - point.x) < 0.01 && Math.abs(line.a.y - point.y) < 0.01) || (Math.abs(line.b.x - point.x) < 0.01 && Math.abs(line.b.y - point.y) < 0.01)));
    const pinLanding = incident.length === 1 && incidentPins.length > 0 && !incident.some((line) => (Math.abs(line.a.x - point.x) < 0.01 && Math.abs(line.a.y - point.y) < 0.01) || (Math.abs(line.b.x - point.x) < 0.01 && Math.abs(line.b.y - point.y) < 0.01));
    if (nets.size === 1 && (incident.length >= 3 || tJunction || pinLanding)) dots.push({ ...point, net: [...nets][0] });
  }
  return dots;
}

function wireSvg(layout) {
  return layout.wires.map((wire, index) => `<polyline class="wire" data-net="${escapeXml(wire.net)}" data-wire="${index}" points="${wire.points.map((point) => `${point.x},${point.y}`).join(' ')}"/>`).join('');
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

export function renderSchematic(circuit, layout, { hash = '', selectedRef = null, title = circuit.title } = {}) {
  const width = layout.width, height = layout.height;
  const dots = junctionDots(layout, circuit);
  const parts = layout.placements.map((item) => {
    const part = circuit.parts.find((candidate) => candidate.ref === item.ref);
    return part ? renderPart(part, item, circuit, { labeled: layout.mode === 'labeled-pin', selected: selectedRef === part.ref }) : '';
  }).join('');
  const grounds = layout.grounds.map(renderGround).join('');
  const dotsSvg = dots.map((dot) => `<circle class="junction" data-net="${escapeXml(dot.net)}" cx="${dot.x}" cy="${dot.y}" r="4"/>`).join('');
  const safeTitle = String(title).length >  thirtyCharacters() ? `${String(title).slice(0, thirtyCharacters() - 1)}…` : String(title);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="schematic-title schematic-desc" data-layout="${layout.mode}" data-circuit-hash="${escapeXml(hash)}">
<title id="schematic-title">${escapeXml(title)} schematic</title><desc id="schematic-desc">Generated from the validated CircuitLens netlist. Layout mode: ${escapeXml(layout.mode)}.</desc>
<defs><pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#e8edf3" stroke-width="1"/></pattern></defs>
<style>
  .wire{fill:none;stroke:#253554;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}.lead{fill:none;stroke:#253554;stroke-width:2.2;stroke-linecap:round}.symbol{fill:none;stroke:#253554;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}.symbol-strong{stroke-width:3}.symbol-fill{fill:#253554}.signal{fill:none;stroke:#6574a0;stroke-width:1.8;stroke-linecap:round}.ref-label{font:600 15px Inter,Arial,sans-serif;fill:#17233c}.value-label{font:12px Inter,Arial,sans-serif;fill:#526079}.pin-name{font:10px Inter,Arial,sans-serif;fill:#69768c}.net-name text{font:10px Inter,Arial,sans-serif;fill:#69768c}.net-name rect{fill:#fff;stroke:none}.junction{fill:#253554}.ground .symbol,.ground .lead{stroke:#253554}.part.selected .symbol,.part.selected .lead{stroke:#5b5bd6}.part.selected .ref-label{fill:#5b5bd6}.net-label text{font:10px Inter,Arial,sans-serif;fill:#6574a0;paint-order:stroke;stroke:#fff;stroke-width:4px;stroke-linejoin:round}.sheet-title{font:600 18px Inter,Arial,sans-serif;fill:#17233c}.sheet-meta{font:10px Inter,Arial,sans-serif;fill:#69768c}
</style>
<rect width="${width}" height="${height}" fill="#ffffff"/><rect x="20" y="20" width="${width - 40}" height="${height - 40}" rx="4" fill="url(#grid)" stroke="#cbd4e2" stroke-width="1"/>
<text x="38" y="48" class="sheet-title">${escapeXml(safeTitle)}</text><text x="38" y="66" class="sheet-meta">CIRCUITLENS · VALIDATED NETLIST · REV ${escapeXml(circuit.revision)}</text>
<g class="wires">${wireSvg(layout)}</g>${netLabels(layout)}${grounds}${dotsSvg}<g class="parts">${parts}</g>
<g class="title-block" transform="translate(${width - 275} ${height - 72})"><rect width="245" height="42" rx="4" fill="#f7f9fc" stroke="#cbd4e2"/><text x="12" y="17" class="sheet-meta">REV ${escapeXml(circuit.revision)} · ${escapeXml(layout.mode.toUpperCase())}</text><text x="12" y="32" class="sheet-meta">${escapeXml(hash || 'NOT HASHED')} · GENERATED SVG</text></g>
</svg>`;
}

function thirtyCharacters() { return 30; }
