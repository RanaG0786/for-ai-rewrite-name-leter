import { shape } from './layout.mjs';
const U = 10, esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
export function svg(r) {
  const out = [], L = (x1, y1, x2, y2, c = 'w') => out.push(`<line class="${c}" x1="${x1 * U}" y1="${y1 * U}" x2="${x2 * U}" y2="${y2 * U}"/>`);
  const P = (d, c = 's') => out.push(`<path class="${c}" d="${d}"/>`);
  const T = (x, y, s, a = 'start', c = '') => out.push(`<text x="${x * U}" y="${y * U}" text-anchor="${a}" class="${c}">${esc(s)}</text>`);
  for (const w of r.wires) { for (const e of w.edges) L(...e); for (const d of w.dots) { const [x, y] = d.split(','); out.push(`<circle cx="${x * U}" cy="${y * U}" r="3.5"/>`); } }
  for (const b of r.boxes) {
    const { p, x, y, o } = b, X = x * U, Y = y * U, at = shape(p, o).at;
    if (p.type === 'Q') {
      const m = o ? -1 : 1;
      L(x - 3 * m, y, x - m * 0.8, y); P(`M${X - 8 * m} ${Y - 14}V${Y + 14}M${X - 8 * m} ${Y - 6}L${X + 10 * m} ${Y - 18}V${Y - 30}M${X - 8 * m} ${Y + 6}L${X + 10 * m} ${Y + 18}V${Y + 30}`);
      P(`M${X + 8 * m} ${Y + 17}l${-9 * m} -1l${4 * m} -6z`, 'f'); T(x + 2 * m, y, p.ref, m > 0 ? 'start' : 'end', 'b'); T(x + 2 * m, y + 1.5, p.value, m > 0 ? 'start' : 'end');
    } else if (p.type === 'U') {
      P(`M${X - 20} ${Y - 24}L${X + 22} ${Y}L${X - 20} ${Y + 24}Z`);
      for (const [k, q] of Object.entries(at)) {
        const inner = k === 'out' ? [2.2, 0] : k === 'vcc' ? [0, -1.2] : k === 'vee' ? [0, 1.2] : [-2, q.y];
        L(x + q.x, y + q.y, x + inner[0], y + inner[1]);
        if (k === 'in-' || k === 'in+') T(x - 1.6, y + q.y + 0.4, k === 'in-' ? '−' : '+');
      }
      T(x + 1, y - 2.2, p.ref, 'start', 'b'); T(x + 1, y + 3, p.value);
    } else if (p.type === 'IC') {
      out.push(`<rect class="s" x="${(x - b.w) * U}" y="${(y - b.h) * U}" width="${2 * b.w * U}" height="${2 * b.h * U}"/>`);
      for (const [k, q] of Object.entries(at)) {
        L(x + q.x, y + q.y, x + q.x - q.dx, y + q.y - q.dy);
        T(x + q.x - q.dx * 1.4, y + q.y - q.dy * 1.8 + 0.4, k, q.dx < 0 ? 'start' : q.dx > 0 ? 'end' : 'middle');
        if (p.numbers?.[k] !== undefined) T(x + q.x - q.dx * 0.5 + (q.dy ? 0.7 : 0), y + q.y - q.dy * 0.5 - (q.dx ? 0.4 : 0), p.numbers[k], 'middle', 'p');
      }
      T(x, y, p.ref, 'middle', 'b'); T(x, y + 1.5, p.value, 'middle');
    } else {
      const v = o < 2, names = Object.keys(p.pins), flip = o % 2 ? -1 : 1;
      const m = (a, c) => (v ? `${X + c} ${Y + a * flip}` : `${X + a * flip} ${Y + c}`);
      const gap = p.type === 'C' ? 4 : p.type === 'V' ? 13 : 16;
      for (const s of [-1, 1]) P(`M${m(30 * s, 0)}L${m(gap * s, 0)}`, 'w');
      if (p.type === 'R') P(`M${m(-16, 0)}L${[[-13, -7], [-8, 7], [-3, -7], [3, 7], [8, -7], [13, 7]].map(([a, c]) => m(a, c)).join('L')}L${m(16, 0)}`);
      else if (p.type === 'C') P(`M${m(-4, -12)}L${m(-4, 12)}M${m(4, -12)}L${m(4, 12)}`);
      else if (p.type === 'L') P(`M${m(-16, 0)}${[-8, 0, 8, 16].map((a) => `Q${m(a - 4, -11)} ${m(a, 0)}`).join('')}`);
      else if (p.type === 'D') P(`M${m(-9, -10)}L${m(-9, 10)}L${m(9, 0)}Z M${m(9, -10)}L${m(9, 10)}M${m(-16, 0)}L${m(-9, 0)}M${m(9, 0)}L${m(16, 0)}`);
      else { out.push(`<circle class="s" cx="${X}" cy="${Y}" r="13"/>`); T(x + (v ? 0 : -0.7), y - (v ? 0.2 : -0.4), '+', 'middle'); }
      if (p.led) P(`M${m(-6, -13)}L${m(2, -23)}M${m(2, -12)}L${m(10, -22)}M${m(-2, -22)}L${m(2, -23)}L${m(2, -18)}M${m(6, -21)}L${m(10, -22)}L${m(10, -17)}`, 'w');
      if (v) { T(x + 1.6, y - 0.1, p.ref, 'start', 'b'); T(x + 1.6, y + 1.4, p.value); }
      else { T(x, y - 2.8, p.ref, 'middle', 'b'); T(x, y - 1.5, p.value, 'middle'); }
    }
  }
  for (const s of r.symbols) {
    const x = s.x + s.dx, y = s.y + s.dy;
    L(s.x, s.y, x, y);
    const down = s.kind === 'gnd';
    if (s.dy !== (down ? 1 : -1)) L(x, y, x, y + (down ? 1 : -1));
    const yy = s.dy === (down ? 1 : -1) ? y : y + (down ? 1 : -1);
    if (down) P(`M${x * U - 10} ${yy * U}h20M${x * U - 6} ${yy * U + 4}h12M${x * U - 2} ${yy * U + 8}h4`);
    else { P(`M${x * U - 9} ${yy * U}h18`); T(x, yy + (s.kind === 'neg' ? 1.5 : -0.6), s.net, 'middle'); }
  }
  for (const [net, pins] of r.terms) {
    const label = r.labelled.includes(net) || pins.length === 1;
    for (const q of label ? pins : []) { L(q.x, q.y, q.x + q.dx, q.y + q.dy); T(q.x + q.dx * 1.3, q.y + q.dy * 1.8, net, q.dx < 0 ? 'end' : q.dx > 0 ? 'start' : 'middle', 'n'); }
  }
  const x = (r.lo.x + 5) * U, y = (r.lo.y + 3) * U;
  const W = (r.hi.x - r.lo.x - 10) * U, H = (r.hi.y - r.lo.y - 6) * U;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${W} ${H}" width="${W}" height="${H}"><style>line,path,rect,circle.s{fill:none;stroke:#111;stroke-width:1.4}.s{stroke-width:2}circle,.f{fill:#111}circle.s{fill:none}text{font:12px Arial,sans-serif}.b{font-weight:bold}.n{fill:#06c}.p{font-size:10px}</style><rect x="${x}" y="${y}" width="${W}" height="${H}" style="fill:#fff;stroke:none"/>${out.join('')}</svg>`;
}
