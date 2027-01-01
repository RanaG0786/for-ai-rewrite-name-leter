import { LIBRARY_SCALE, libraryBounds, libraryPoint } from './tscircuit.js';

const xml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]);
const fmt = (value) => String(Number(value.toFixed(3)));

function textAnchor(anchor) {
  if (['top_left', 'bottom_left', 'middle_left'].includes(anchor)) return 'start';
  if (['top_right', 'bottom_right', 'middle_right'].includes(anchor)) return 'end';
  return 'middle';
}

function textDy(anchor, fontSize) {
  if (['top_left', 'top_right'].includes(anchor)) return fontSize;
  if (anchor === 'center') return fontSize / 2;
  if (anchor === 'middle_top') return fontSize * 0.75;
  if (['middle_left', 'middle_right'].includes(anchor)) return fontSize * 0.375;
  return 0;
}

function primitiveSvg(primitive, variant) {
  const transparent = primitive.color === 'transparent';
  if (primitive.type === 'path') {
    const points = primitive.points.map((point) => libraryPoint(point, variant.center));
    const data = points.map((point, index) => `${index ? 'L' : 'M'}${fmt(point.x)},${fmt(point.y)}`).join(' ');
    const classes = ['symbol'];
    if (primitive.fill) classes.push('symbol-fill');
    if (transparent) classes.push('library-transparent');
    const width = primitive.strokeWidth === undefined ? '' : ` stroke-width="${fmt(primitive.strokeWidth * LIBRARY_SCALE)}"`;
    return `<path d="${data}${primitive.closed ? ' Z' : ''}" class="${classes.join(' ')}"${width}/>`;
  }
  if (primitive.type === 'circle') {
    const center = libraryPoint(primitive, variant.center);
    const classes = ['symbol'];
    if (primitive.fill) classes.push('symbol-fill');
    if (transparent) classes.push('library-transparent');
    return `<circle cx="${fmt(center.x)}" cy="${fmt(center.y)}" r="${fmt(primitive.radius * LIBRARY_SCALE)}" class="${classes.join(' ')}"${transparent ? ' stroke="transparent"' : ''}/>`;
  }
  if (primitive.type === 'text') {
    const center = libraryPoint(primitive, variant.center);
    const fontSize = (primitive.fontSize || 0.1) * LIBRARY_SCALE;
    const dy = textDy(primitive.anchor, fontSize);
    return `<text x="${fmt(center.x)}" y="${fmt(center.y)}" dy="${fmt(dy)}" text-anchor="${textAnchor(primitive.anchor)}" class="library-text${transparent ? ' library-transparent' : ''}" style="font-size:${fmt(fontSize)}px">${xml(primitive.text)}</text>`;
  }
  return '';
}

export function libraryArtwork(variant, { showPorts = false, includePlaceholders = false, ref = '', value = '' } = {}) {
  const primitives = variant.primitives.map((primitive) => {
    if (primitive.type === 'text' && ['{REF}', '{VAL}'].includes(primitive.text)) {
      if (!includePlaceholders) return '';
      return primitiveSvg({ ...primitive, text: primitive.text === '{REF}' ? ref : value }, variant);
    }
    return primitiveSvg(primitive, variant);
  }).join('');
  const ports = showPorts ? variant.ports.map((port) => {
    const point = libraryPoint(port, variant.center);
    const label = port.labels[0] || '';
    return `<g class="library-port" data-port-label="${xml(label)}"><circle cx="${fmt(point.x)}" cy="${fmt(point.y)}" r="3"/><text x="${fmt(point.x + 7)}" y="${fmt(point.y - 7)}">${xml(label)}</text></g>`;
  }).join('') : '';
  return `<g class="library-symbol" data-symbol-source="tscircuit" data-symbol-variant="${xml(variant.name)}">${primitives}${ports}</g>`;
}

export function renderLibraryPreview(variant) {
  const bounds = libraryBounds(variant);
  const padding = 38;
  const minX = bounds.minX - padding, minY = bounds.minY - padding;
  const width = Math.max(1, bounds.width + padding * 2), height = Math.max(1, bounds.height + padding * 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${fmt(minX)} ${fmt(minY)} ${fmt(width)} ${fmt(height)}" role="img" aria-label="${xml(variant.name)} symbol preview" data-symbol-preview="${xml(variant.name)}"><title>${xml(variant.name)}</title><style>.symbol{fill:none;stroke:#253554;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}.symbol-fill{fill:#253554}.library-text{font-family:monospace;fill:#526079}.library-transparent{stroke:transparent;fill:none}.library-port circle{fill:#fff;stroke:#6574a0;stroke-width:1.5}.library-port text{font:10px monospace;fill:#6574a0}</style>${libraryArtwork(variant, { showPorts: true })}</svg>`;
}
