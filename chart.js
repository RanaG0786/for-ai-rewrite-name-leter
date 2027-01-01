import { escapeXml } from './src/symbols.js';

export function simulationChart(simulation) {
  if (!simulation || simulation.status !== 'SIMULATED' || !simulation.traces?.length) return '';
  if (!simulation.x?.length) return '';
  const width = 720, height = 270, left = 58, right = 18, top = 22, bottom = 42;
  const traces = simulation.traces.slice(0, 5).map((trace, index) => ({ ...trace, color: ['#5b5bd6', '#138a72', '#d17b28', '#c44747', '#39859c'][index] }));
  const allValues = traces.flatMap((trace) => trace.values).filter(Number.isFinite);
  const xValues = simulation.x.filter(Number.isFinite);
  if (!allValues.length || !xValues.length) return '<p>No plottable points were returned.</p>';
  let minX = Math.min(...xValues), maxX = Math.max(...xValues), minY = Math.min(...allValues), maxY = Math.max(...allValues);
  if (minX === maxX) maxX = minX + 1;
  if (minY === maxY) { minY -= 1; maxY += 1; }
  const yPad = (maxY - minY) * 0.08; minY -= yPad; maxY += yPad;
  const sx = (value) => left + (value - minX) / (maxX - minX) * (width - left - right);
  const sy = (value) => top + (maxY - value) / (maxY - minY) * (height - top - bottom);
  const sampleIndexes = (length) => length <= 350 ? Array.from({ length }, (_, index) => index) : Array.from({ length: 350 }, (_, index) => Math.round(index * (length - 1) / 349));
  const grid = Array.from({ length: 5 }, (_, index) => {
    const y = top + index * (height - top - bottom) / 4;
    const value = maxY - index * (maxY - minY) / 4;
    return `<line x1="${left}" y1="${y}" x2="${width - right}" y2="${y}" stroke="#e5eaf1"/><text x="${left - 8}" y="${y + 4}" text-anchor="end" class="axis-text">${formatTick(value)}</text>`;
  }).join('');
  const lines = traces.map((trace) => {
    const indexes = sampleIndexes(trace.values.length).filter((index) => Number.isFinite(trace.values[index]) && Number.isFinite(simulation.x[index]));
    const points = indexes.map((index) => `${sx(simulation.x[index]).toFixed(2)},${sy(trace.values[index]).toFixed(2)}`).join(' ');
    return `<polyline points="${points}" fill="none" stroke="${trace.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><title>${escapeXml(trace.name)}</title></polyline>`;
  }).join('');
  const legend = traces.map((trace, index) => `<g transform="translate(${left + index * 125} 12)"><line x1="0" y1="0" x2="18" y2="0" stroke="${trace.color}" stroke-width="2"/><text x="23" y="4" class="legend-text">${escapeXml(trace.name)}</text></g>`).join('');
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Simulation chart"><style>.axis-text{font:10px Inter,Arial,sans-serif;fill:#7a879b}.legend-text{font:10px Inter,Arial,sans-serif;fill:#526079}.axis-title{font:11px Inter,Arial,sans-serif;fill:#526079}</style>${grid}<line x1="${left}" y1="${height - bottom}" x2="${width - right}" y2="${height - bottom}" stroke="#aebbd0"/><text x="${left}" y="${height - 12}" class="axis-title">${escapeXml(simulation.xLabel || 'Point')}</text><text x="14" y="${top + 5}" class="axis-title">Magnitude / value</text>${lines}${legend}</svg>`;
}

function formatTick(value) {
  const absolute = Math.abs(value);
  if (absolute >= 10000 || (absolute > 0 && absolute < 0.001)) return value.toExponential(1);
  return String(Number(value.toPrecision(3)));
}

export function simulationTable(simulation) {
  if (!simulation?.traces?.length) return '';
  const rows = simulation.traces.slice(0, 12).map((trace) => {
    const first = trace.values[0], last = trace.values.at(-1);
    return `<tr><td>${escapeXml(trace.name)}</td><td>${escapeXml(trace.type)}</td><td>${first ?? '—'}</td><td>${last ?? '—'}</td><td>${trace.values.length}</td></tr>`;
  }).join('');
  return `<div class="table-scroll"><table class="data-table"><thead><tr><th>Signal</th><th>Type</th><th>First</th><th>Last</th><th>Points</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
