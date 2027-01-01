// Automatic schematic layout: place by search, route by A*, verify, fall back to net labels.
// Input: { parts: [{ ref, type: 'R'|'C'|'L'|'D'|'V'|'Q'|'U'|'IC', value?, pins: { name: net } }] }
// Pins: two-pin parts any two names (first = + / anode). Q: b,c,e. U: in-,in+,out,(vcc),(vee).
const GND = /^(gnd|0|agnd|dgnd)$/i, POS = /^(\+\d.*|vcc|vdd)$/i, NEG = /^(-\d.*|vee|vss)$/i;
export const rail = (n) => (GND.test(n) ? 'gnd' : POS.test(n) ? 'pos' : NEG.test(n) ? 'neg' : null);
const key = (x, y) => x + ',' + y;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const CELL = 12;

const rng = (seed) => () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const orients = (p) => (p.type === 'Q' || p.type === 'U' ? 2 : p.type === 'IC' ? 1 : 4);

// Pin offsets (grid units) and outward directions for a part in one orientation.
export function shape(p, o) {
  const names = Object.keys(p.pins), at = {};
  const set = (k, x, y, dx, dy) => { if (k in p.pins) at[k] = { x, y, dx, dy }; };
  if (p.type === 'Q') {
    const m = o ? -1 : 1;
    set('b', -3 * m, 0, -m, 0); set('c', m, -3, 0, -1); set('e', m, 3, 0, 1);
    return { at, w: 2, h: 2 };
  }
  if (p.type === 'U') {
    const s = o ? -1 : 1;
    set('in-', -3, -s, -1, 0); set('in+', -3, s, -1, 0); set('out', 3, 0, 1, 0);
    set('vcc', 0, -3, 0, -1); set('vee', 0, 3, 0, 1);
    return { at, w: 2, h: 2 };
  }
  if (p.type === 'IC') {
    const top = names.filter((k) => rail(p.pins[k]) === 'pos'), bot = names.filter((k) => ['gnd', 'neg'].includes(rail(p.pins[k])));
    const rest = names.filter((k) => !top.includes(k) && !bot.includes(k));
    const right = rest.filter((k) => /out|^q/i.test(k)), left = rest.filter((k) => !right.includes(k));
    const h = Math.max(left.length, right.length, 2) + 3, w = Math.max(7, 3 * Math.max(top.length, bot.length) + 1);
    left.forEach((k, i) => set(k, -w - 1, -h + 5 + 2 * i, -1, 0));
    right.forEach((k, i) => set(k, w + 1, -h + 5 + 2 * i, 1, 0));
    top.forEach((k, i) => set(k, 6 * i - 3 * (top.length - 1), -h - 1, 0, -1));
    bot.forEach((k, i) => set(k, 6 * i - 3 * (bot.length - 1), h + 1, 0, 1));
    return { at, w, h };
  }
  const [a, b] = o % 2 ? [names[1], names[0]] : [names[0], names[1]];
  if (o < 2) { set(a, 0, -3, 0, -1); set(b, 0, 3, 0, 1); return { at, w: 1, h: 2 }; }
  set(a, -3, 0, -1, 0); set(b, 3, 0, 1, 0);
  return { at, w: 2, h: 1 };
}

// How many parts lie between each net and the nearest input source (left-to-right order).
function ranks(parts) {
  const dist = new Map();
  const sig = (p) => Object.values(p.pins).filter((n) => !rail(n));
  let front = parts.filter((p) => p.type === 'V').flatMap(sig);
  if (!front.length && parts.length) front = sig(parts[0]).slice(0, 1);
  front.forEach((n) => dist.set(n, 0));
  while (front.length) {
    const next = [];
    for (const n of front) for (const p of parts) if (Object.values(p.pins).includes(n))
      for (const m of sig(p)) if (!dist.has(m)) { dist.set(m, dist.get(n) + 1); next.push(m); }
    front = next;
  }
  return dist;
}

// DC paths (never through capacitors): which pin of each is nearer the positive supply.
function dcPaths(parts) {
  const links = parts.flatMap((p) => p.type === 'Q' ? [[p, 'c', 'e']] : 'RLD'.includes(p.type) ? [[p, ...Object.keys(p.pins)]] : []);
  const steps = (want) => {
    const d = new Map(); links.forEach(([p, a, b]) => [p.pins[a], p.pins[b]].forEach((n) => want(n) && d.set(n, 0)));
    for (let changed = true; changed;) { changed = false;
      for (const [p, a, b] of links) for (const [u, v] of [[p.pins[a], p.pins[b]], [p.pins[b], p.pins[a]]])
        if (d.has(u) && !rail(v) && !(d.get(v) <= d.get(u) + 1)) { d.set(v, d.get(u) + 1); changed = true; } }
    return d;
  };
  // A capacitor to ground ends a chain only if that net has no other DC path to ground.
  const low = (n) => ['gnd', 'neg'].includes(rail(n));
  const dcDown = steps(low);
  for (const p of parts) if (p.type === 'C') { const [a, b] = Object.keys(p.pins);
    for (const [x, y] of [[a, b], [b, a]]) if (low(p.pins[y]) && !rail(p.pins[x]) && !dcDown.has(p.pins[x])) links.push([p, x, y]); }
  const up = steps((n) => rail(n) === 'pos'), down = steps(low);
  const level = (n) => (rail(n) === 'pos' ? 1 : rail(n) ? 0 : up.has(n) && down.has(n) ? down.get(n) / (up.get(n) + down.get(n)) : null);
  return links.flatMap(([p, a, b]) => {
    const la = level(p.pins[a]), lb = level(p.pins[b]);
    return la === null || lb === null || la === lb ? [] : [{ ref: p.ref, hi: la > lb ? a : b, lo: la > lb ? b : a }];
  });
}

const crosses = (a, b, c, d) => {
  const o = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
};

function cost(parts, state, dist, dc) {
  const nets = new Map(); let c = 0, minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  const centres = [];
  parts.forEach((p, i) => {
    const s = state[i], x = s.x ?? s.cx * CELL, y = s.y ?? s.cy * CELL, sh = shape(p, s.o);
    centres.push({ x, y });
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    const r = [];
    for (const [k, q] of Object.entries(sh.at)) {
      const n = p.pins[k], kind = rail(n);
      if (kind) c += kind === 'pos' ? (q.dy === -1 ? 0 : q.dy === 1 ? 60 : 20) : (q.dy === 1 ? 0 : q.dy === -1 ? 60 : 20);
      else {
        if (!nets.has(n)) nets.set(n, []);
        nets.get(n).push({ x: x + q.x, y: y + q.y, dx: q.dx, dy: q.dy, i });
        r.push({ rank: dist.get(n) ?? 0, q });
      }
    }
    if (r.length === 2 && r[0].rank !== r[1].rank && (r[0].q.x - r[1].q.x) * (r[0].rank - r[1].rank) < 0) c += 45; // backwards
    if (r.length === 2 && p.type !== 'Q' && r[0].q.x === r[1].q.x) c += 35; // series part standing up
    if (p.type === 'V') c += s.cx * 12;
  });
  // Supply-to-ground chains: higher pin on top, and the chain stays in one column.
  const above = new Map(), below = new Map(), push = (m, n, v) => m.set(n, [...(m.get(n) ?? []), v]);
  for (const d of dc) {
    const i = parts.findIndex((p) => p.ref === d.ref), s = state[i], at = shape(parts[i], s.o).at;
    const px = s.x ?? s.cx * CELL, py = s.y ?? s.cy * CELL;
    const hi = { x: px + at[d.hi].x, y: py + at[d.hi].y }, lo = { x: px + at[d.lo].x, y: py + at[d.lo].y };
    if (hi.y >= lo.y) c += 50;
    push(below, parts[i].pins[d.hi], hi); push(above, parts[i].pins[d.lo], lo);
  }
  for (const [n, ups] of above) for (const u of ups) for (const d of below.get(n) ?? []) {
    if (rail(n)) continue;
    c += Math.min(40, Math.abs(u.x - d.x) * 8) + (d.y < u.y ? 30 : 0);
  }
  // Parts and their ground or supply symbols must not sit on each other.
  const rects = parts.map((p, i) => {
    const s = state[i], x = s.x ?? s.cx * CELL, y = s.y ?? s.cy * CELL, sh = shape(p, s.o);
    let x1 = x - sh.w, x2 = x + sh.w, y1 = y - sh.h, y2 = y + sh.h;
    for (const [k, q] of Object.entries(sh.at)) if (rail(p.pins[k])) {
      x1 = Math.min(x1, x + q.x + 3 * q.dx - 1); x2 = Math.max(x2, x + q.x + 3 * q.dx + 1);
      y1 = Math.min(y1, y + q.y + 3 * q.dy); y2 = Math.max(y2, y + q.y + 3 * q.dy);
    }
    return [x1, y1, x2, y2];
  });
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j];
    if (a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]) c += 150;
  }
  const edges = [];
  for (const [n, pins] of nets) {
    pins.sort((a, b) => a.x - b.x || a.y - b.y);
    for (let j = 1; j < pins.length; j++) {
      const a = pins[j - 1], b = pins[j];
      edges.push({ n, a, b });
      c += Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + (a.x !== b.x && a.y !== b.y ? 5 : 0);
      for (const [u, v] of [[a, b], [b, a]]) if ((v.x - u.x) * u.dx + (v.y - u.y) * u.dy < 0) c += 6;
      centres.forEach((m, i) => { // a straight run that passes through another part
        if (i === a.i || i === b.i) return;
        if ((a.y === b.y && m.y === a.y && m.x > a.x && m.x < b.x) || (a.x === b.x && m.x === a.x && (m.y - a.y) * (m.y - b.y) < 0)) c += 40;
      });
    }
  }
  for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length; j++)
    if (edges[i].n !== edges[j].n && crosses(edges[i].a, edges[i].b, edges[j].a, edges[j].b)) c += 20;
  return c + (maxX - minX + maxY - minY) * 0.5;
}

function place(parts, seed, steps) {
  const rand = rng(seed), dist = ranks(parts), dc = dcPaths(parts), int = (n) => Math.floor(rand() * n);
  const cols = Math.ceil(Math.sqrt(parts.length)) + 2, rows = cols;
  const free = []; for (let x = 0; x < cols; x++) for (let y = 0; y < rows; y++) free.push([x, y]);
  const state = parts.map((p) => { const [cx, cy] = free.splice(int(free.length), 1)[0]; return { cx, cy, o: int(orients(p)) }; });
  let now = cost(parts, state, dist, dc), best = now, bestState = structuredClone(state);
  for (let k = 0; k < steps; k++) {
    const t = 60 * Math.pow(0.5 / 60, k / steps), i = int(parts.length), old = { ...state[i] };
    let other = -1, oldOther;
    if (rand() < 0.3) state[i].o = int(orients(parts[i]));
    else {
      const near = rand() < 0.6;
      const cx = near ? Math.max(0, Math.min(cols - 1, old.cx + int(3) - 1)) : int(cols);
      const cy = near ? Math.max(0, Math.min(rows - 1, old.cy + int(3) - 1)) : int(rows);
      other = state.findIndex((s, j) => j !== i && s.cx === cx && s.cy === cy);
      if (other >= 0) { oldOther = { ...state[other] }; state[other].cx = old.cx; state[other].cy = old.cy; }
      state[i].cx = cx; state[i].cy = cy;
    }
    const next = cost(parts, state, dist, dc);
    if (next <= now || rand() < Math.exp((now - next) / t)) { now = next; if (now < best) { best = now; bestState = structuredClone(state); } }
    else { state[i] = old; if (other >= 0) state[other] = oldOther; }
  }
  return bestState;
}

// Small shifts that straighten wires, without letting parts touch.
function polish(parts, state) {
  const dist = ranks(parts), dc = dcPaths(parts);
  const s = state.map((q) => ({ ...q, x: q.cx * CELL, y: q.cy * CELL }));
  const clear = (i) => { const a = shape(parts[i], s[i].o);
    return s.every((q, j) => { if (i === j) return true; const b = shape(parts[j], q.o);
      return Math.abs(q.x - s[i].x) >= a.w + b.w + 5 || Math.abs(q.y - s[i].y) >= a.h + b.h + 4; }); };
  let now = cost(parts, s, dist, dc);
  for (let pass = 0; pass < 6; pass++) for (let i = 0; i < parts.length; i++) for (const axis of ['x', 'y']) {
    const start = s[i][axis]; let bestAt = start;
    for (let d = -8; d <= 8; d++) {
      s[i][axis] = start + d; if (!d || !clear(i)) continue;
      const c = cost(parts, s, dist, dc); if (c < now) { now = c; bestAt = start + d; }
    }
    s[i][axis] = bestAt;
  }
  return { state: s, cost: now };
}

// Grid points covered by a ground or supply symbol.
const symbolCells = (s) => [1, 2, 3].flatMap((d) => [-1, 0, 1].map((o) => [s.x + d * s.dx + o * Math.abs(s.dy), s.y + d * s.dy + o * Math.abs(s.dx)]));

function route(parts, state) {
  const soft = new Set(), blocked = new Set(), owner = new Map(), terms = new Map(), symbols = [], pinList = [], boxes = [];
  parts.forEach((p, i) => {
    // Big ICs need extra room so neighbouring cells do not collide.
    const s = state[i], sh = shape(p, s.o), x = s.x ?? s.cx * CELL, y = s.y ?? s.cy * CELL;
    boxes.push({ p, o: s.o, x, y, w: sh.w, h: sh.h });
    if (p.type !== 'IC' && s.o < 2) for (let a = sh.w + 1; a <= sh.w + 5; a++) for (let b = -1; b <= 2; b++) soft.add(key(x + a, y + b));
    for (let a = -sh.w; a <= sh.w; a++) for (let b = -sh.h; b <= sh.h; b++) blocked.add(key(x + a, y + b));
    for (const [k, q] of Object.entries(sh.at)) {
      const n = p.pins[k], pin = { ref: p.ref, pin: k, net: n, x: x + q.x, y: y + q.y, dx: q.dx, dy: q.dy };
      pinList.push(pin);
      const mine = rail(n) ? `${n}#${p.ref}.${k}` : n;
      for (let d = 0; d <= 1; d++) owner.set(key(pin.x + d * q.dx, pin.y + d * q.dy), mine);
      for (let d = 1; d <= 3 - Math.max(Math.abs(q.x), 0) ; d++) blocked.delete(key(pin.x + d * q.dx, pin.y + d * q.dy));
      blocked.delete(key(pin.x, pin.y));
      if (rail(n)) { symbols.push({ ...pin, kind: rail(n) }); for (const c of symbolCells(pin)) blocked.add(key(...c)); }
      else { if (!terms.has(n)) terms.set(n, []); terms.get(n).push(pin); }
    }
  });
  const xs = boxes.map((b) => b.x), ys = boxes.map((b) => b.y);
  const lo = { x: Math.min(...xs) - 12, y: Math.min(...ys) - 12 }, hi = { x: Math.max(...xs) + 12, y: Math.max(...ys) + 12 };
  const use = new Map(), wires = [], labelled = [];
  const span = (n) => { const t = terms.get(n); return Math.max(...t.map((q) => q.x)) - Math.min(...t.map((q) => q.x)) + Math.max(...t.map((q) => q.y)) - Math.min(...t.map((q) => q.y)); };
  for (const net of [...terms.keys()].filter((n) => terms.get(n).length > 1).sort((a, b) => span(a) - span(b))) {
    const pins = terms.get(net), tree = new Set([key(pins[0].x, pins[0].y)]), edges = [];
    let failed = false;
    for (const target of pins.slice(1)) {
      const goal = key(target.x, target.y), heap = [], seen = new Map(), from = new Map();
      const push = (cost, x, y, d) => { const id = `${x},${y},${d}`; if (seen.has(id) && seen.get(id) <= cost) return false;
        seen.set(id, cost); let i = heap.push({ cost, x, y, d, id }) - 1;
        while (i && heap[(i - 1) >> 1].cost > heap[i].cost) { const j = (i - 1) >> 1; [heap[i], heap[j]] = [heap[j], heap[i]]; i = j; } return true; };
      const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0;
        for (;;) { let m = i; for (const j of [2 * i + 1, 2 * i + 2]) if (j < heap.length && heap[j].cost < heap[m].cost) m = j;
          if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } } return top; };
      for (const t of tree) { const [x, y] = t.split(',').map(Number); if (!(use.get(t)?.length > 1)) push(0, x, y, -1); }
      let end = null;
      while (heap.length) {
        const s = pop(); if (s.cost > seen.get(s.id)) continue;
        if (key(s.x, s.y) === goal) { end = s; break; }
        const here = (use.get(key(s.x, s.y)) ?? []).filter((u) => u.net !== net);
        DIRS.forEach(([dx, dy], d) => {
          const x = s.x + dx, y = s.y + dy, k = key(x, y), axis = dx ? 'h' : 'v';
          if (x < lo.x || x > hi.x || y < lo.y || y > hi.y || blocked.has(k) || (owner.has(k) && owner.get(k) !== net)) return;
          if (here.length && d !== s.d) return; // never turn on another net
          const there = (use.get(k) ?? []).filter((u) => u.net !== net);
          if (there.some((u) => u.bend || u.axis.has(axis) || u.axis.size > 1)) return; // only a clean crossing
          const step = 1 + (s.d >= 0 && s.d !== d ? 4 : 0) + (there.length ? 10 : 0) + (soft.has(k) ? 6 : 0);
          if (push(s.cost + step, x, y, d)) from.set(`${x},${y},${d}`, s);
        });
      }
      if (!end) { failed = true; break; }
      for (let s = end; from.has(s.id); s = from.get(s.id)) {
        const p = from.get(s.id); edges.push([p.x, p.y, s.x, s.y]); tree.add(key(s.x, s.y)); tree.add(key(p.x, p.y));
      }
    }
    if (failed) { labelled.push(net); continue; }
    const deg = new Map();
    for (const [x1, y1, x2, y2] of edges) {
      for (const k of [key(x1, y1), key(x2, y2)]) {
        let u = (use.get(k) ?? []).find((v) => v.net === net);
        if (!u) { u = { net, axis: new Set(), bend: false }; use.set(k, [...(use.get(k) ?? []), u]); }
        u.axis.add(x1 === x2 ? 'v' : 'h'); u.bend = u.axis.size > 1;
        deg.set(k, (deg.get(k) ?? 0) + 1);
      }
    }
    for (const q of pins) { const k = key(q.x, q.y); deg.set(k, (deg.get(k) ?? 0) + 1); }
    wires.push({ net, edges, dots: [...deg].filter(([, n]) => n > 2).map(([k]) => k) });
  }
  const crossings = [...use.values()].filter((u) => u.length > 1).length;
  const bends = [...use.values()].flat().filter((u) => u.bend).length;
  const length = wires.reduce((s, w) => s + w.edges.length, 0);
  return { boxes, pins: pinList, symbols, wires, labelled, terms, crossings, bends, length, lo, hi,
    score: labelled.length * 10000 + crossings * 60 + bends * 8 + length };
}

// Independent check: rebuild connections from the lines and dots only.
export function verify(r) {
  const parent = new Map(), find = (a) => { if (!parent.has(a)) parent.set(a, a); while (parent.get(a) !== a) a = parent.get(a); return a; };
  const join = (a, b) => parent.set(find(a), find(b));
  const at = new Map(), dots = new Set(r.wires.flatMap((w) => w.dots));
  r.wires.flatMap((w) => w.edges).forEach(([x1, y1, x2, y2], i) => {
    for (const k of [key(x1, y1), key(x2, y2)]) { if (!at.has(k)) at.set(k, []); at.get(k).push({ id: 'e' + i, axis: x1 === x2 ? 'v' : 'h' }); }
  });
  for (const [k, list] of at) {
    const plain = list.length === 4 && !dots.has(k);
    for (const e of list) join(e.id, plain ? k + e.axis : k);
  }
  const problems = [], seen = new Map();
  for (const [net, pins] of r.terms) {
    if (r.labelled.includes(net) || pins.length < 2) continue;
    const roots = new Set(pins.map((q) => find(key(q.x, q.y))));
    if (roots.size !== 1) problems.push(`net ${net} is broken`);
    for (const x of roots) { if (seen.has(x)) problems.push(`nets ${seen.get(x)} and ${net} are joined`); seen.set(x, net); }
  }
  for (const b of r.boxes) for (const w of r.wires) for (const [x1, y1, x2, y2] of w.edges)
    if (Math.abs((x1 + x2) / 2 - b.x) < b.w && Math.abs((y1 + y2) / 2 - b.y) < b.h) problems.push(`wire ${w.net} runs through ${b.p.ref}`);
  const used = new Set(r.wires.flatMap((w) => w.edges.flatMap(([a, b, c, d]) => [key(a, b), key(c, d)])));
  for (const s of r.symbols) for (const [x, y] of symbolCells(s).slice(0, 6)) {
    if (used.has(key(x, y))) problems.push(`a wire runs over the ${s.net} symbol at ${s.ref}`);
    for (const b of r.boxes) if (b.p.ref !== s.ref && Math.abs(x - b.x) <= b.w && Math.abs(y - b.y) <= b.h) problems.push(`${s.net} symbol of ${s.ref} sits on ${b.p.ref}`);
  }
  return problems;
}

export function layout(circuit, { tries = 10, steps } = {}) {
  const parts = circuit.parts;
  // Supply batteries (rail to rail) go in their own block; everything else is searched.
  const supply = parts.filter((p) => p.type === 'V' && Object.values(p.pins).every(rail));
  const main = parts.filter((p) => !supply.includes(p));
  let best = null;
  for (let t = 0; t < tries; t++) {
    const raw = place(main, 1000 + 77 * t, steps ?? 20000 + 3000 * main.length);
    const tidy = polish(main, raw);
    // Route the straightened version and the roomy one; keep whichever is better.
    for (const [state, placed] of [[tidy.state, tidy.cost], [raw.map((q) => ({ ...q, x: q.cx * CELL, y: q.cy * CELL })), tidy.cost * 1.2 + 50]]) {
      const top = Math.min(...state.map((s) => s.y)), left = Math.min(...state.map((s) => s.x));
      const all = [...state, ...supply.map((p, i) => ({ x: left + i * 10, y: top - 12, o: Object.values(p.pins).findIndex((n) => rail(n) !== 'gnd') === 1 ? 1 : 0 }))];
      const r = route([...main, ...supply], all);
      r.problems = verify(r);
      r.score += placed * 2 + r.problems.length * 1e6;
      if (!best || r.score < best.score) best = r;
    }
  }
  return best;
}
