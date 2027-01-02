import { formatQuantity } from './units.js';
import { boxGeometry, localPins, mirrorPoint, mirrorScale, pinPosition, rotatePoint } from './layout.js';
import { partPinNames } from './model.js';
import { libraryBounds, variantForPart } from './tscircuit.js';
import { libraryArtwork } from './tscircuit-render.js';

export function escapeXml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]);
}
const line = (x1, y1, x2, y2, extra = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${extra}/>`;
const circle = (cx, cy, r, extra = '') => `<circle cx="${cx}" cy="${cy}" r="${r}" ${extra}/>`;
const path = (data, extra = '') => `<path d="${data}" ${extra}/>`;
const text = (x, y, value, extra = '') => `<text x="${x}" y="${y}" ${extra}>${escapeXml(value)}</text>`;
const polygon = (points, extra = '') => `<polygon points="${points}" ${extra}/>`;
const rect = (x, y, width, height, extra = '') => `<rect x="${x}" y="${y}" width="${width}" height="${height}" ${extra}/>`;
const lead = (x1, x2, y = 0) => line(x1, y, x2, y, 'class="lead"');
const resistorBody = () => path('M-35 0 L-28-12 L-18 12 L-8-12 L2 12 L12-12 L22 12 L35 0', 'class="symbol"');
const diodeBody = (kind = 'diode') => `${lead(-60, -15)}${lead(15, 60)}${polygon('-15,-18 -15,18 15,0', 'class="symbol symbol-fill"')}${line(15, -22, 15, 22, 'class="symbol"')}${kind === 'zener' ? path('M15-22 L22-29 M15 22 L8 29', 'class="symbol"') : ''}${kind === 'led' ? `${path('M-2-25 L18-45 M18-45 L10-43 M18-45 L16-37', 'class="signal"')}${path('M12-18 L32-38 M32-38 L24-36 M32-38 L30-30', 'class="signal"')}` : ''}`;

// Adapted from Chris Pikul's MIT-licensed Source-COM-Current.svg. The drawing
// is normalized to the existing -60/+60 pin coordinates; its leads are extended
// to those pins and no external editor metadata is emitted.
function currentSourceArt() {
  return `<g data-symbol="current-source" data-artwork="mit-chris-pikul-electronic-symbols">${lead(-60, -28)}${lead(28, 60)}${circle(0, 0, 28, 'class="symbol"')}${path('M-21 0 H9', 'class="symbol symbol-strong"')}${polygon('21,0 6.5,-8.4 6.5,8.4', 'class="symbol symbol-fill"')}</g>`;
}

function microphoneArt() {
  return `<g data-symbol="microphone">${lead(-60, -28)}${lead(28, 60)}${circle(0, 0, 28, 'class="symbol"')}${rect(-10, -14, 20, 28, 'rx="5" class="symbol"')}${path('M-6 -7 H6 M-6 0 H6 M-6 7 H6', 'class="signal"')}${path('M34 -16 Q42 -8 34 0 M40 -22 Q52 -8 40 6', 'class="signal"')}</g>`;
}

function twoTerminalArt(part) {
  switch (part.type) {
    case 'resistor': return `${lead(-60, -35)}${lead(35, 60)}${resistorBody()}`;
    case 'capacitor': return `${lead(-60, -10)}${lead(10, 60)}${line(-10, -23, -10, 23, 'class="symbol symbol-strong"')}${line(10, -23, 10, 23, 'class="symbol symbol-strong"')}`;
    case 'capacitor_polar': return `${lead(-60, -10)}${lead(10, 60)}${line(-10, -23, -10, 23, 'class="symbol symbol-strong"')}${path('M10-23 Q22 0 10 23', 'class="symbol symbol-strong"')}${text(38, -28, '+', 'class="pin-name"')}`;
    case 'inductor': return `${lead(-60, -35)}${lead(35, 60)}${path('M-35 0 A9 9 0 0 1-17 0 A9 9 0 0 1 1 0 A9 9 0 0 1 19 0 A9 9 0 0 1 37 0', 'class="symbol"')}`;
    case 'diode': return diodeBody();
    case 'led': return diodeBody('led');
    case 'zener': return diodeBody('zener');
    case 'battery': return `${lead(-60, -12)}${lead(12, 60)}${line(-12, -26, -12, 26, 'class="symbol symbol-strong"')}${line(12, -15, 12, 15, 'class="symbol symbol-strong"')}${text(-25, -32, '+', 'class="pin-name"')}${text(25, -32, '−', 'class="pin-name"')}`;
    case 'dc_source': return `${lead(-60, -28)}${lead(28, 60)}${circle(0, 0, 28, 'class="symbol"')}${text(-8, 6, '+', 'class="pin-name"')}${text(12, 6, '−', 'class="pin-name"')}`;
    case 'ac_source': return `${lead(-60, -28)}${lead(28, 60)}${circle(0, 0, 28, 'class="symbol"')}${path('M-17 0 Q-8-18 0 0 T17 0', 'class="symbol"')}`;
    case 'current_source': return currentSourceArt();
    case 'microphone': return microphoneArt();
    case 'switch': return `${lead(-60, -25)}${lead(25, 60)}${circle(-25, 0, 4, 'class="symbol symbol-fill"')}${circle(25, 0, 4, 'class="symbol symbol-fill"')}${line(-25, 0, 18, -22, 'class="symbol"')}`;
    case 'fuse': return `${lead(-60, -35)}${lead(35, 60)}${rect(-35, -15, 70, 30, 'rx="3" class="symbol"')}${line(-35, 0, 35, 0, 'class="symbol"')}`;
    case 'speaker': return `${lead(-60, -28)}${lead(28, 60)}${circle(0, 0, 28, 'class="symbol"')}${polygon('-12,-13 -12,13 14,0', 'class="symbol"')}`;
    default: return '';
  }
}

function transistorArt(part) {
  const npn = part.type === 'npn' || part.type === 'nmos';
  const mos = part.type === 'nmos' || part.type === 'pmos';
  const gate = mos ? line(-60, 0, -12, 0, 'class="lead"') + line(-12, -28, -12, 28, 'class="symbol symbol-strong"') + line(-12, -18, 0, -18, 'class="symbol"') + line(-12, 18, 0, 18, 'class="symbol"') : line(-60, 0, 0, 0, 'class="lead"') + line(0, -30, 0, 30, 'class="symbol symbol-strong"');
  const collector = line(0, -20, 45, -45, 'class="symbol"') + line(45, -45, 45, -60, 'class="lead"');
  const emitter = line(0, 20, 45, 45, 'class="symbol"') + line(45, 45, 45, 60, 'class="lead"');
  let arrow = '';
  if (!mos) {
    // Derive the arrowhead from the emitter branch. NPN points outwards;
    // PNP reverses the same head so it points towards the base.
    const start = { x: 0, y: 20 }, end = { x: 45, y: 45 };
    const dx = end.x - start.x, dy = end.y - start.y;
    const length = Math.hypot(dx, dy), ux = dx / length, uy = dy / length;
    const point = (distance, offset = 0) => ({
      x: Number((start.x + ux * distance - uy * offset).toFixed(6)),
      y: Number((start.y + uy * distance + ux * offset).toFixed(6)),
    });
    const center = 32, halfLength = 9, halfWidth = 8;
    const tip = point(npn ? center + halfLength : center - halfLength);
    const baseDistance = npn ? center - halfLength : center + halfLength;
    const baseA = point(baseDistance, halfWidth), baseB = point(baseDistance, -halfWidth);
    const points = [tip, baseA, baseB].map((item) => `${item.x},${item.y}`).join(' ');
    arrow = polygon(points, `class="symbol symbol-fill" data-arrow="${npn ? 'away' : 'toward'}"`);
  } else arrow = line(30, 30, 45, 45, 'class="symbol"');
  return `${gate}${collector}${emitter}${arrow}`;
}

function jfetArt() {
  return `<g data-symbol="jfet">${line(-60, 0, -20, 0, 'class="lead"')}${polygon('-20,-7 -4,0 -20,7', 'class="symbol symbol-fill" data-arrow="gate"')}${line(-4, 0, 0, 0, 'class="lead"')}${line(0, -30, 0, 30, 'class="symbol symbol-strong"')}${line(0, -20, 45, -45, 'class="symbol"')}${line(45, -45, 45, -60, 'class="lead"')}${line(0, 20, 45, 45, 'class="symbol"')}${line(45, 45, 45, 60, 'class="lead"')}</g>`;
}

function bridgeDiode(x, y, rotation) {
  return `<g transform="translate(${x} ${y}) rotate(${rotation})" data-diode="bridge">${polygon('-9,-7 -9,7 7,0', 'class="symbol symbol-fill"')}${line(7, -9, 7, 9, 'class="symbol"')}</g>`;
}

function bridgeArt() {
  return `<g data-symbol="bridge">${line(-75, 0, -45, 0, 'class="lead"')}${line(0, -75, 0, -45, 'class="lead"')}${line(45, 0, 75, 0, 'class="lead"')}${line(0, 45, 0, 75, 'class="lead"')}${polygon('0,-45 45,0 0,45 -45,0', 'class="symbol"')}${bridgeDiode(-22, -22, -45)}${bridgeDiode(22, -22, 45)}${bridgeDiode(22, 22, 135)}${bridgeDiode(-22, 22, 225)}${text(-28, -8, '~', 'class="pin-name"')}${text(12, -28, '~', 'class="pin-name"')}${text(28, 5, '+', 'class="pin-name"')}${text(-5, 28, '−', 'class="pin-name"')}</g>`;
}

function opampArt() {
  return `${polygon('-55,-45 -55,45 60,0', 'class="symbol"')}${line(-75, -30, -55, -30, 'class="lead"')}${line(-75, 30, -55, 30, 'class="lead"')}${line(60, 0, 75, 0, 'class="lead"')}${line(0, -65, 0, -45, 'class="lead"')}${line(0, 45, 0, 65, 'class="lead"')}${text(-38, -24, '−', 'class="pin-name"')}${text(-38, 38, '+', 'class="pin-name"')}`;
}

function transformerArt(part) {
  const ct = part.type === 'transformer_ct' || part.pins?.CT !== undefined;
  return `${line(-65, -30, -35, -30, 'class="lead"')}${line(-65, 30, -35, 30, 'class="lead"')}${line(35, -30, 65, -30, 'class="lead"')}${line(35, 30, 65, 30, 'class="lead"')}${path('M-35-30 Q-15-30-15-15 Q-15 0-35 0 Q-15 0-15 15 Q-15 30-35 30', 'class="symbol"')}${path('M35-30 Q15-30 15-15 Q15 0 35 0 Q15 0 15 15 Q15 30 35 30', 'class="symbol"')}${line(0, -48, 0, 48, 'class="symbol symbol-strong"')}${ct ? line(0, 48, 0, 65, 'class="lead"') : ''}`;
}

function relayArt() {
  return `${rect(-55, -35, 45, 70, 'rx="4" class="symbol"')}${line(-65, -30, -55, -30, 'class="lead"')}${line(-65, 30, -55, 30, 'class="lead"')}${path('M-45-20 Q-25-20-25 0 T-45 20', 'class="symbol"')}${line(65, -30, 35, -30, 'class="lead"')}${line(65, 30, 35, 30, 'class="lead"')}${circle(35, -30, 4, 'class="symbol symbol-fill"')}${circle(35, 30, 4, 'class="symbol symbol-fill"')}${line(35, -30, 55, 15, 'class="symbol"')}`;
}

function potentiometerArt() {
  return `${lead(-60, -35)}${lead(35, 60)}${resistorBody()}${line(0, -45, 0, -12, 'class="symbol"')}${polygon('-6-20 6-20 0-8', 'class="symbol symbol-fill"')}`;
}

function terminalArt(part) {
  return `${lead(-60, -12)}${circle(0, 0, 12, 'class="symbol"')}${part.type === 'testpoint' ? circle(0, 0, 4, 'class="symbol symbol-fill"') : ''}`;
}

function boxArt(part) {
  const { width, height, entries, pins, edges } = boxGeometry(part);
  const leads = entries.map((entry) => {
    const pin = pins[entry.name], edge = edges[entry.name];
    return pin && edge ? line(pin.x, pin.y, edge.x, edge.y, 'class="lead"') : '';
  }).join('');
  const labels = entries.map((entry) => {
    const edge = edges[entry.name];
    if (!edge) return '';
    const left = edge.x < 0;
    const label = typeof entry.job === 'string' && entry.job ? `${entry.name} ${entry.job}` : entry.name;
    return text(left ? edge.x + 8 : edge.x - 8, edge.y + 4, label, `class="pin-name" text-anchor="${left ? 'start' : 'end'}"`);
  }).join('');
  const unit = typeof part.properties?.unit === 'string' ? part.properties.unit : typeof part.label === 'string' ? part.label : '';
  return `${rect(-width / 2, -height / 2, width, height, 'rx="3" class="symbol"')}${leads}${labels}${unit ? text(0, -height / 2 + 16, unit, 'class="pin-name" text-anchor="middle"') : ''}`;
}

function groundSymbolArt() {
  return `<g class="ground-symbol" data-symbol="ground">${line(-60, 0, 0, 0, 'class="lead"')}${line(-18, 0, 18, 0, 'class="symbol symbol-strong"')}${line(-12, 8, 12, 8, 'class="symbol"')}${line(-6, 16, 6, 16, 'class="symbol"')}</g>`;
}

function supplySymbolArt(part) {
  return `<g class="supply-label" data-symbol="supply">${line(-60, 0, -20, 0, 'class="lead"')}${polygon('-20,-8 -4,0 -20,8', 'class="symbol symbol-fill"')}${line(-4, 0, 20, 0, 'class="lead"')}${text(24, -8, formatQuantity(part.value), 'class="pin-name"')}</g>`;
}

export function symbolArt(part) {
  const variant = variantForPart(part);
  if (variant) return libraryArtwork(variant);
  if (part.type === 'port' && part.properties?.symbol === 'ground') return groundSymbolArt();
  if (part.type === 'port' && part.properties?.symbol === 'supply') return supplySymbolArt(part);
  if (['resistor', 'capacitor', 'capacitor_polar', 'inductor', 'diode', 'led', 'zener', 'battery', 'dc_source', 'ac_source', 'current_source', 'microphone', 'switch', 'fuse', 'speaker'].includes(part.type)) return twoTerminalArt(part);
  if (part.type === 'bridge') return bridgeArt();
  if (['npn', 'pnp', 'nmos', 'pmos'].includes(part.type)) return transistorArt(part);
  if (part.type === 'jfet') return jfetArt();
  if (part.type === 'opamp') return opampArt();
  if (['ic', 'ic_unit', 'connector'].includes(part.type)) return boxArt(part);
  if (part.type === 'transformer' || part.type === 'transformer_ct') return transformerArt(part);
  if (part.type === 'relay') return relayArt();
  if (part.type === 'potentiometer') return potentiometerArt();
  if (part.type === 'port' || part.type === 'testpoint') return terminalArt(part);
  return '';
}

function labelPosition(item, part = item.part) {
  const type = part?.type || item.type;
  const variant = part ? variantForPart(part) : null;
  const rotation = ((Number(item.rotation ?? 0) % 360) + 360) % 360;
  if (variant) {
    const bounds = libraryBounds(variant);
    if (rotation === 90 || rotation === 270) {
      const right = rotation === 90 ? -bounds.minY : bounds.maxY;
      return { ref: { x: item.x + right + 34, y: item.y - 8, anchor: 'start' }, value: { x: item.x + right + 34, y: item.y + 14, anchor: 'start' } };
    }
    const centerX = (bounds.minX + bounds.maxX) / 2;
    return { ref: { x: item.x + centerX, y: item.y + bounds.minY - 28, anchor: 'middle' }, value: { x: item.x + centerX, y: item.y + bounds.maxY + 42, anchor: 'middle' } };
  }
  let horizontal = 52;
  if (type === 'bridge') horizontal = 110;
  else if (['jfet', 'npn', 'pnp', 'nmos', 'pmos'].includes(type)) horizontal = 90;
  else if (type === 'opamp') horizontal = 100;
  else if (type === 'transformer' || type === 'transformer_ct') horizontal = 90;
  else if (type === 'potentiometer') horizontal = 80;
  else if (['ic', 'ic_unit', 'connector'].includes(type)) horizontal = boxGeometry(part || { type }).width / 2 + 35;
  if (rotation === 90 || rotation === 270) return { ref: { x: item.x + horizontal, y: item.y - 8, anchor: 'start' }, value: { x: item.x + horizontal, y: item.y + 14, anchor: 'start' } };
  if (rotation === 0 && item.labelSide === 'right' && (type === 'npn' || type === 'pnp')) {
    return { ref: { x: item.x + horizontal, y: item.y - 8, anchor: 'start' }, value: { x: item.x + horizontal, y: item.y + 14, anchor: 'start' } };
  }
  let refY = -48, valueY = 52;
  if (type === 'bridge') { refY = -110; valueY = 125; }
  else if (['jfet', 'npn', 'pnp', 'nmos', 'pmos'].includes(type)) { refY = -90; valueY = 105; }
  else if (type === 'opamp') { refY = -100; valueY = 110; }
  else if (type === 'transformer' || type === 'transformer_ct') { refY = -80; valueY = 110; }
  else if (type === 'potentiometer') { refY = -80; valueY = 75; }
  else if (['ic', 'ic_unit', 'connector'].includes(type)) {
    const { height } = boxGeometry(part || { type });
    refY = -height / 2 - 32; valueY = height / 2 + 34;
  }
  return { ref: { x: item.x, y: item.y + refY, anchor: 'middle' }, value: { x: item.x, y: item.y + valueY, anchor: 'middle' } };
}

function placementTransform(item) {
  const scale = mirrorScale(item.mirror), rotation = item.rotation ?? 0;
  if (!scale || !Number.isFinite(Number(rotation)) || !Number.isFinite(item.x) || !Number.isFinite(item.y)) throw new Error('Invalid placement transform.');
  const scaleText = scale.x === 1 && scale.y === 1 ? '' : ` scale(${scale.x} ${scale.y})`;
  return `translate(${item.x} ${item.y}) rotate(${rotation})${scaleText}`;
}

function preserveTextUnderMirror(svg, mirror) {
  const scale = mirrorScale(mirror);
  if (!scale || (scale.x === 1 && scale.y === 1)) return svg;
  return svg.replace(/<text\b([^>]*)>/g, (match, attributes) => {
    if (/\btransform\s*=/.test(attributes)) throw new Error('Mirrored artwork text with a pre-existing transform is not supported.');
    const xMatch = attributes.match(/\bx="([^"]*)"/), yMatch = attributes.match(/\by="([^"]*)"/);
    const x = xMatch ? Number(xMatch[1]) : 0, y = yMatch ? Number(yMatch[1]) : 0;
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Invalid artwork text coordinates.');
    const point = mirrorPoint({ x, y }, mirror);
    const xText = String(Number(point.x.toFixed(3))), yText = String(Number(point.y.toFixed(3)));
    let next = attributes;
    if (xMatch) next = next.replace(/\bx="[^"]*"/, `x="${xText}"`); else next = ` x="${xText}"${next}`;
    if (yMatch) next = next.replace(/\by="[^"]*"/, `y="${yText}"`); else next = ` y="${yText}"${next}`;
    return `<text${next} transform="scale(${scale.x} ${scale.y})">`;
  });
}

function pinLabel(item, pin, part) {
  const placed = { ...item, part };
  const local = localPins(item.type, part)[pin];
  if (!local) return '';
  const point = pinPosition(placed, pin);
  if (!point) return '';
  const transformed = rotatePoint(mirrorPoint(local, item.mirror), item.rotation ?? 0);
  const geometry = `data-pin="${escapeXml(pin)}" data-pin-x="${point.x}" data-pin-y="${point.y}"`;
  if (Math.abs(transformed.x) >= Math.abs(transformed.y)) return text(point.x + (transformed.x < 0 ? -8 : 8), point.y - 8, pin, `class="pin-name" ${geometry} text-anchor="${transformed.x < 0 ? 'end' : 'start'}"`);
  return text(point.x + 8, point.y + (transformed.y < 0 ? -8 : 15), pin, `class="pin-name" ${geometry}`);
}

export function renderPart(part, item, circuit, { labeled = false, selected = false } = {}) {
  const transform = placementTransform(item);
  const placed = { ...item, part };
  const labels = labelPosition(item, part);
  const value = formatQuantity(part.value);
  const pinLabels = partPinNames(part).map((pin) => pinLabel(item, pin, part)).join('');
  const netLabels = labeled ? Object.entries(part.pins).map(([pin, net]) => {
    const point = pinPosition(placed, pin);
    if (!point) return '';
    const anchor = point.x < item.x ? 'end' : 'start';
    const dx = point.x < item.x ? -10 : 10;
    return `<g class="net-label" data-net="${escapeXml(net)}" data-pin="${escapeXml(pin)}" data-pin-x="${point.x}" data-pin-y="${point.y}">${text(point.x + dx, point.y + 22, net, `text-anchor="${anchor}"`)}</g>`;
  }).join('') : '';
  const artwork = preserveTextUnderMirror(symbolArt(part), item.mirror);
  return `<g class="part${selected ? ' selected' : ''}" data-ref="${escapeXml(part.ref)}" data-type="${escapeXml(part.type)}"><g transform="${transform}">${artwork}</g>${text(labels.ref.x, labels.ref.y, part.ref, `class="ref-label" text-anchor="${labels.ref.anchor}"`)}${text(labels.value.x, labels.value.y, value, `class="value-label" text-anchor="${labels.value.anchor}"`)}${pinLabels}${netLabels}</g>`;
}

export function renderGround(item) {
  return `<g class="ground" data-ref="${escapeXml(item.ref)}" data-pin="${escapeXml(item.pin)}" transform="translate(${item.x} ${item.y})">${line(0, 0, 0, 12, 'class="lead"')}${line(-18, 12, 18, 12, 'class="symbol symbol-strong"')}${line(-12, 20, 12, 20, 'class="symbol"')}${line(-6, 28, 6, 28, 'class="symbol"')}</g>`;
}

export function renderNoConnect(item) {
  return `<g class="no-connect" data-ref="${escapeXml(item.ref)}" data-pin="${escapeXml(item.pin)}" transform="translate(${item.x} ${item.y})">${path('M-5 -5 L5 5 M-5 5 L5 -5', 'class="symbol symbol-strong"')}</g>`;
}
