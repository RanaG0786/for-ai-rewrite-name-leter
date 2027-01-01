import { formatQuantity } from './units.js';
import { localPins, pinPosition } from './layout.js';

export function escapeXml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]);
}
const line = (x1, y1, x2, y2, extra = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${extra}/>`;
const circle = (cx, cy, r, extra = '') => `<circle cx="${cx}" cy="${cy}" r="${r}" ${extra}/>`;
const path = (data, extra = '') => `<path d="${data}" ${extra}/>`;
const text = (x, y, value, extra = '') => `<text x="${x}" y="${y}" ${extra}>${escapeXml(value)}</text>`;
const polygon = (points, extra = '') => `<polygon points="${points}" ${extra}/>`;
const lead = (x1, x2, y = 0) => line(x1, y, x2, y, 'class="lead"');
const resistorBody = () => path('M-35 0 L-28-12 L-18 12 L-8-12 L2 12 L12-12 L22 12 L35 0', 'class="symbol"');
const diodeBody = (kind = 'diode') => `${lead(-60, -15)}${lead(15, 60)}${polygon('-15,-18 -15,18 15,0', 'class="symbol symbol-fill"')}${line(15, -22, 15, 22, 'class="symbol"')}${kind === 'zener' ? path('M15-22 L22-29 M15 22 L8 29', 'class="symbol"') : ''}${kind === 'led' ? `${path('M-2-25 L18-45 M18-45 L10-43 M18-45 L16-37', 'class="signal"')}${path('M12-18 L32-38 M32-38 L24-36 M32-38 L30-30', 'class="signal"')}` : ''}`;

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
    case 'switch': return `${lead(-60, -25)}${lead(25, 60)}${circle(-25, 0, 4, 'class="symbol symbol-fill"')}${circle(25, 0, 4, 'class="symbol symbol-fill"')}${line(-25, 0, 18, -22, 'class="symbol"')}`;
    case 'fuse': return `${lead(-60, -35)}${lead(35, 60)}${`<rect x="-35" y="-15" width="70" height="30" rx="3" class="symbol"/>`}${line(-35, 0, 35, 0, 'class="symbol"')}`;
    case 'speaker': return `${lead(-60, -28)}${lead(28, 60)}${circle(0, 0, 28, 'class="symbol"')}${polygon('-12,-13 -12,13 14,0', 'class="symbol"')}`;
    default: return `${lead(-60, 60)}`;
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
    const points = npn ? '25,31 38,43 29,45' : '25,31 38,19 29,17';
    arrow = polygon(points, `class="symbol symbol-fill" data-arrow="${npn ? 'away' : 'toward'}"`);
  } else arrow = line(30, 30, 45, 45, 'class="symbol"');
  return `${gate}${collector}${emitter}${arrow}`;
}

function opampArt() {
  return `${polygon('-55,-45 -55,45 60,0', 'class="symbol"')}${line(-75, -30, -55, -30, 'class="lead"')}${line(-75, 30, -55, 30, 'class="lead"')}${line(60, 0, 75, 0, 'class="lead"')}${line(0, -65, 0, -45, 'class="lead"')}${line(0, 45, 0, 65, 'class="lead"')}${text(-38, -24, '−', 'class="pin-name"')}${text(-38, 38, '+', 'class="pin-name"')}`;
}

function transformerArt(part) {
  const ct = part.type === 'transformer_ct';
  return `${line(-65, -30, -35, -30, 'class="lead"')}${line(-65, 30, -35, 30, 'class="lead"')}${line(35, -30, 65, -30, 'class="lead"')}${line(35, 30, 65, 30, 'class="lead"')}${path('M-35-30 Q-15-30-15-15 Q-15 0-35 0 Q-15 0-15 15 Q-15 30-35 30', 'class="symbol"')}${path('M35-30 Q15-30 15-15 Q15 0 35 0 Q15 0 15 15 Q15 30 35 30', 'class="symbol"')}${line(0, -48, 0, 48, 'class="symbol symbol-strong"')}${ct ? line(0, 48, 0, 65, 'class="lead"') : ''}`;
}

function relayArt() {
  return `${`<rect x="-55" y="-35" width="45" height="70" rx="4" class="symbol"/>`}${line(-65, -30, -55, -30, 'class="lead"')}${line(-65, 30, -55, 30, 'class="lead"')}${path('M-45-20 Q-25-20-25 0 T-45 20', 'class="symbol"')}${line(65, -30, 35, -30, 'class="lead"')}${line(65, 30, 35, 30, 'class="lead"')}${circle(35, -30, 4, 'class="symbol symbol-fill"')}${circle(35, 30, 4, 'class="symbol symbol-fill"')}${line(35, -30, 55, 15, 'class="symbol"')}`;
}

function potentiometerArt() {
  return `${lead(-60, -35)}${lead(35, 60)}${resistorBody()}${line(0, -45, 0, -12, 'class="symbol"')}${polygon('-6-20 6-20 0-8', 'class="symbol symbol-fill"')}`;
}

function terminalArt(part) {
  return `${lead(-60, -12)}${circle(0, 0, 12, 'class="symbol"')}${part.type === 'testpoint' ? circle(0, 0, 4, 'class="symbol symbol-fill"') : ''}`;
}

export function symbolArt(part) {
  if (twoTerminalArt(part) !== undefined && ['resistor', 'capacitor', 'capacitor_polar', 'inductor', 'diode', 'led', 'zener', 'battery', 'dc_source', 'ac_source', 'switch', 'fuse', 'speaker'].includes(part.type)) return twoTerminalArt(part);
  if (['npn', 'pnp', 'nmos', 'pmos'].includes(part.type)) return transistorArt(part);
  if (part.type === 'opamp') return opampArt();
  if (part.type === 'transformer' || part.type === 'transformer_ct') return transformerArt(part);
  if (part.type === 'relay') return relayArt();
  if (part.type === 'potentiometer') return potentiometerArt();
  if (part.type === 'port' || part.type === 'testpoint') return terminalArt(part);
  return twoTerminalArt(part);
}

function labelPosition(item) {
  if (item.rotation % 180 === 90) return { ref: { x: item.x + 52, y: item.y - 8, anchor: 'start' }, value: { x: item.x + 52, y: item.y + 14, anchor: 'start' } };
  return { ref: { x: item.x, y: item.y - 48, anchor: 'middle' }, value: { x: item.x, y: item.y + 52, anchor: 'middle' } };
}

function pinLabel(item, pin) {
  const local = localPins(item.type)[pin];
  const point = pinPosition(item, pin);
  if (!local || !point) return '';
  if (Math.abs(local.x) >= Math.abs(local.y)) return text(point.x + (local.x < 0 ? -8 : 8), point.y - 8, pin, `class="pin-name" text-anchor="${local.x < 0 ? 'end' : 'start'}"`);
  return text(point.x + 8, point.y + (local.y < 0 ? -8 : 15), pin, 'class="pin-name"');
}

export function renderPart(part, item, circuit, { labeled = false, selected = false } = {}) {
  const labels = labelPosition(item);
  const value = formatQuantity(part.value);
  const pinLabels = Object.keys(part.pins).map((pin) => pinLabel(item, pin)).join('');
  const netLabels = labeled ? Object.entries(part.pins).map(([pin, net]) => {
    const point = pinPosition(item, pin);
    if (!point) return '';
    const anchor = point.x < item.x ? 'end' : 'start';
    const dx = point.x < item.x ? -10 : 10;
    return `<g class="net-label" data-net="${escapeXml(net)}">${text(point.x + dx, point.y + 22, net, `text-anchor="${anchor}"`)}</g>`;
  }).join('') : '';
  return `<g class="part${selected ? ' selected' : ''}" data-ref="${escapeXml(part.ref)}" data-type="${escapeXml(part.type)}"><g transform="translate(${item.x} ${item.y}) rotate(${item.rotation || 0})">${symbolArt(part)}</g>${text(labels.ref.x, labels.ref.y, part.ref, `class="ref-label" text-anchor="${labels.ref.anchor}"`)}${text(labels.value.x, labels.value.y, value, `class="value-label" text-anchor="${labels.value.anchor}"`)}${pinLabels}${netLabels}</g>`;
}

export function renderGround(item) {
  return `<g class="ground" data-ref="${escapeXml(item.ref)}" data-pin="${escapeXml(item.pin)}" transform="translate(${item.x} ${item.y})">${line(0, 0, 0, 12, 'class="lead"')}${line(-18, 12, 18, 12, 'class="symbol symbol-strong"')}${line(-12, 20, 12, 20, 'class="symbol"')}${line(-6, 28, 6, 28, 'class="symbol"')}</g>`;
}
