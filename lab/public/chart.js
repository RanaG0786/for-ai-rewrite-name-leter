// Small SVG chart: log/linear axes, bars, limit lines, cursor readout, drag to zoom, SVG/CSV export.
const NS = 'http://www.w3.org/2000/svg';
export const COLORS = ['#1668c7', '#d4550a', '#0f8a5f', '#b0306f', '#6a4cc2', '#8a6d00', '#00819c', '#555f6d'];

const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  parent?.appendChild(n);
  return n;
};

export function short(v) {
  if (!Number.isFinite(v)) return '—';
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e6 || a < 1e-4) return v.toExponential(1).replace('.0e', 'e');
  if (a >= 1000) return `${Number((v / 1000).toPrecision(3))}k`;
  return String(Number(v.toPrecision(3)));
}

function linearTicks(a, b, n = 6) {
  const raw = (b - a) / n, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * mag >= raw) * mag;
  const out = [];
  for (let v = Math.ceil(a / step - 1e-9) * step; v <= b + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-6 ? 0 : v);
  return out;
}

function logTicks(a, b) {
  const decades = Math.log10(b / a);
  const marks = decades > 4 ? [1] : decades > 1.2 ? [1, 2, 5] : [1, 1.5, 2, 3, 4, 5, 7];
  const out = [];
  for (let d = Math.floor(Math.log10(a)); d <= Math.ceil(Math.log10(b)); d++) {
    for (const m of marks) { const v = m * 10 ** d; if (v >= a * 0.999 && v <= b * 1.001) out.push(v); }
  }
  return out.length >= 2 ? out : linearTicks(a, b, 4);
}

/** spec from analyses.js; returns a DOM element. */
export function drawChart(spec) {
  const box = document.createElement('figure');
  box.className = 'chart';
  const hidden = new Set();
  let zoom = null;
  const W = 760, H = 330, M = {l: 62, r: 16, t: 14, b: 42};

  const head = document.createElement('figcaption');
  head.innerHTML = `<strong></strong><span class="readout"></span><button data-a="csv">CSV</button><button data-a="svg">SVG</button>`;
  head.querySelector('strong').textContent = spec.title;
  const readout = head.querySelector('.readout');
  const holder = document.createElement('div');
  const legend = document.createElement('div');
  legend.className = 'legend';
  box.append(head, holder, legend);

  const color = (s, i) => s.color || COLORS[i % COLORS.length];

  function render() {
    holder.textContent = '';
    const svg = el('svg', {viewBox: `0 0 ${W} ${H}`, xmlns: NS, 'font-family': 'system-ui, sans-serif', 'font-size': 11}, holder);
    el('rect', {width: W, height: H, fill: '#fff'}, svg);
    const shown = spec.series.filter((s) => !hidden.has(s.name));
    const xAll = [], yAll = [];
    const xLog = spec.xLog, yLog = spec.yLog;
    let x0 = zoom?.[0] ?? spec.xMin, x1 = zoom?.[1] ?? spec.xMax;
    for (const s of shown) {
      for (let i = 0; i < s.x.length; i++) {
        const x = s.x[i], y = s.y[i];
        if ((x0 !== undefined && x < x0) || (x1 !== undefined && x > x1) || (xLog && x <= 0) || (yLog && y <= 0)) continue;
        xAll.push(x); yAll.push(y);
      }
    }
    for (const h of spec.hLines || []) yAll.push(h.y);
    if (!xAll.length) return;
    const lo = (a) => a.reduce((m, v) => Math.min(m, v), Infinity), hi = (a) => a.reduce((m, v) => Math.max(m, v), -Infinity);
    x0 ??= lo(xAll); x1 ??= hi(xAll);
    if (spec.bars) { const pad = (x1 - x0) / Math.max(2 * (shown[0].x.length - 1), 2) || 1; x0 -= pad * 1.2; x1 += pad * 1.2; }
    let y0 = spec.yMin ?? lo(yAll), y1 = spec.yMax ?? hi(yAll);
    if (yLog) { y0 = y0 / 1.3; y1 = y1 * 1.3; } else {
      // A flat line should look flat, not like amplified rounding noise.
      const floor = Math.max(Math.abs(y1), Math.abs(y0)) * 0.02 || 1;
      if (y1 - y0 < floor) { const c = (y0 + y1) / 2; y0 = c - floor / 2; y1 = c + floor / 2; }
      const pad = (y1 - y0) * 0.07;
      if (spec.yMin === undefined) y0 -= pad;
      if (spec.yMax === undefined) y1 += pad;
    }
    if (x1 === x0) x1 = x0 + 1;
    const sx = (v) => M.l + (W - M.l - M.r) * (xLog ? Math.log(v / x0) / Math.log(x1 / x0) : (v - x0) / (x1 - x0));
    const sy = (v) => H - M.b - (H - M.t - M.b) * (yLog ? Math.log(v / y0) / Math.log(y1 / y0) : (v - y0) / (y1 - y0));

    for (const v of xLog ? logTicks(x0, x1) : linearTicks(x0, x1, 8)) {
      el('line', {x1: sx(v), x2: sx(v), y1: M.t, y2: H - M.b, stroke: '#e3e7ee'}, svg);
      el('text', {x: sx(v), y: H - M.b + 15, 'text-anchor': 'middle', fill: '#444'}, svg).textContent = short(v);
    }
    for (const v of yLog ? logTicks(y0, y1) : linearTicks(y0, y1)) {
      el('line', {x1: M.l, x2: W - M.r, y1: sy(v), y2: sy(v), stroke: '#e3e7ee'}, svg);
      el('text', {x: M.l - 6, y: sy(v) + 4, 'text-anchor': 'end', fill: '#444'}, svg).textContent = short(v);
    }
    el('rect', {x: M.l, y: M.t, width: W - M.l - M.r, height: H - M.t - M.b, fill: 'none', stroke: '#9aa3b2'}, svg);
    el('text', {x: (M.l + W - M.r) / 2, y: H - 8, 'text-anchor': 'middle', fill: '#222'}, svg).textContent = spec.xLabel;
    el('text', {x: 14, y: (M.t + H - M.b) / 2, 'text-anchor': 'middle', fill: '#222', transform: `rotate(-90 14 ${(M.t + H - M.b) / 2})`}, svg).textContent = spec.yLabel;
    const clip = `clip${Math.random().toString(36).slice(2)}`;
    el('rect', {x: M.l, y: M.t, width: W - M.l - M.r, height: H - M.t - M.b}, el('clipPath', {id: clip}, svg));
    const plot = el('g', {'clip-path': `url(#${clip})`}, svg);
    for (const h of spec.hLines || []) {
      el('line', {x1: M.l, x2: W - M.r, y1: sy(h.y), y2: sy(h.y), stroke: '#b00020', 'stroke-dasharray': '3 3'}, plot);
      el('text', {x: W - M.r - 4, y: sy(h.y) - 3, 'text-anchor': 'end', fill: '#b00020'}, plot).textContent = h.label;
    }
    spec.series.forEach((s, i) => {
      if (hidden.has(s.name)) return;
      const ok = (k) => !(xLog && s.x[k] <= 0) && !(yLog && s.y[k] <= 0) && Number.isFinite(s.y[k]);
      if (spec.bars) {
        const w = Math.max(3, (W - M.l - M.r) / (s.x.length * (spec.series.length + 1)) * 0.9);
        const base = sy(Math.max(y0, Math.min(y1, spec.yMin ?? 0)));
        s.x.forEach((x, k) => { if (ok(k)) el('rect', {x: sx(x) - w / 2 + (i - (spec.series.length - 1) / 2) * w, width: w, y: Math.min(sy(s.y[k]), base), height: Math.abs(base - sy(s.y[k])), fill: color(s, i), opacity: s.ghost ? 0.4 : 0.9}, plot); });
        return;
      }
      if (!s.noLine) {
        let d = '', pen = false;
        // Long records: keep the lowest and highest sample of each slice, so peaks are not lost.
        const stride = spec.xy ? 1 : Math.max(1, Math.floor(s.x.length / 1500));
        const picks = [];
        for (let a = 0; a < s.x.length; a += stride) {
          let lo = a, hi = a;
          for (let k = a + 1; k < Math.min(a + stride, s.x.length); k++) { if (s.y[k] < s.y[lo]) lo = k; if (s.y[k] > s.y[hi]) hi = k; }
          picks.push(Math.min(lo, hi));
          if (lo !== hi) picks.push(Math.max(lo, hi));
        }
        for (const k of picks) {
          if (!ok(k)) { pen = false; continue; }
          d += `${pen ? 'L' : 'M'}${sx(s.x[k]).toFixed(2)} ${sy(s.y[k]).toFixed(2)}`;
          pen = true;
        }
        el('path', {d, fill: 'none', stroke: color(s, i), 'stroke-width': s.ghost ? 1.3 : 1.8, 'stroke-linejoin': 'round', ...(s.dash ? {'stroke-dasharray': '6 4'} : {}), ...(s.ghost ? {opacity: 0.55} : {})}, plot);
      }
      if (s.points) s.x.forEach((x, k) => { if (ok(k)) el('circle', {cx: sx(x), cy: sy(s.y[k]), r: 3, fill: s.noLine ? 'none' : color(s, i), stroke: color(s, i), 'stroke-width': 1.5}, plot); });
    });

    const cross = el('line', {y1: M.t, y2: H - M.b, stroke: '#333', 'stroke-width': 0.7, visibility: 'hidden'}, svg);
    const band = el('rect', {y: M.t, height: H - M.t - M.b, fill: '#1668c7', opacity: 0.12, visibility: 'hidden'}, svg);
    const toX = (ev) => {
      const r = svg.getBoundingClientRect();
      const px = Math.max(M.l, Math.min(W - M.r, (ev.clientX - r.left) * W / r.width));
      const f = (px - M.l) / (W - M.l - M.r);
      return {px, x: xLog ? x0 * (x1 / x0) ** f : x0 + f * (x1 - x0)};
    };
    let from = null;
    svg.onpointerdown = (ev) => { if (!spec.xy && !spec.bars) from = toX(ev); };
    svg.onpointerup = (ev) => {
      if (!from) return;
      const to = toX(ev);
      if (Math.abs(to.px - from.px) > 8) { zoom = [Math.min(from.x, to.x), Math.max(from.x, to.x)]; render(); }
      from = null;
    };
    svg.ondblclick = () => { zoom = null; render(); };
    svg.onpointerleave = () => { cross.setAttribute('visibility', 'hidden'); readout.textContent = ''; from = null; band.setAttribute('visibility', 'hidden'); };
    svg.onpointermove = (ev) => {
      const {px, x} = toX(ev);
      if (from) { band.setAttribute('x', Math.min(px, from.px)); band.setAttribute('width', Math.abs(px - from.px)); band.setAttribute('visibility', 'visible'); }
      if (spec.xy) return;
      cross.setAttribute('x1', px); cross.setAttribute('x2', px); cross.setAttribute('visibility', 'visible');
      const parts = shown.slice(0, 6).map((s) => {
        let best = 0;
        for (let k = 1; k < s.x.length; k++) if (Math.abs(sx(s.x[k]) - px) < Math.abs(sx(s.x[best]) - px)) best = k;
        return `${s.name} ${short(s.y[best])}`;
      });
      readout.textContent = `x ${short(x)} · ${parts.join(' · ')}`;
    };
  }

  spec.series.forEach((s, i) => {
    const item = document.createElement('button');
    item.innerHTML = `<i style="background:${color(s, i)};opacity:${s.ghost ? 0.5 : 1}"></i>`;
    item.append(s.name);
    item.onclick = () => { hidden.has(s.name) ? hidden.delete(s.name) : hidden.add(s.name); item.classList.toggle('off'); render(); };
    legend.append(item);
  });

  const save = (name, text, type) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], {type}));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const file = spec.title.replace(/\W+/g, '_').toLowerCase();
  head.querySelector('[data-a=svg]').onclick = () => save(`${file}.svg`, holder.innerHTML, 'image/svg+xml');
  head.querySelector('[data-a=csv]').onclick = () => save(`${file}.csv`, spec.series.map((s) => `"${s.name}: ${spec.xLabel}","${spec.yLabel}"\n${s.x.map((x, k) => `${x},${s.y[k]}`).join('\n')}`).join('\n\n'), 'text/csv');
  render();
  return box;
}
