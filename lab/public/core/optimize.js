// "How can the circuit meet the targets?" Searches part values, then snaps them to stock values.
import {parseValue} from './netlist.js';

export const E24 = [1, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2, 2.2, 2.4, 2.7, 3, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1];
export const E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];

/** Stock value `steps` places away from the one nearest to v. */
export function stock(v, series, steps = 0) {
  const all = [];
  for (let d = -13; d <= 8; d++) for (const m of series) all.push(Number((m * 10 ** d).toPrecision(3)));
  let best = 0;
  for (let i = 1; i < all.length; i++) if (Math.abs(Math.log(all[i] / v)) < Math.abs(Math.log(all[best] / v))) best = i;
  return all[Math.max(0, Math.min(all.length - 1, best + steps))];
}

/** 0 when inside the limits (with a small margin), otherwise the distance in "tolerance units". */
export function violation(t, value) {
  if (!Number.isFinite(value)) return 100;
  const span = t.min !== undefined && t.max !== undefined ? (t.max - t.min) / 2 : Math.max(Math.abs(t.max ?? t.min) * 0.1, 0.1);
  const margin = span * 0.1;
  if (t.min !== undefined && value < t.min + margin) return (t.min + margin - value) / span;
  if (t.max !== undefined && value > t.max - margin) return (value - (t.max - margin)) / span;
  return 0;
}

export async function score(bench, targets) {
  let cost = 0;
  const values = {};
  for (const t of targets) {
    let v;
    try { v = await t.get(bench); } catch { v = NaN; }
    values[t.id] = v;
    const e = violation(t, v);
    cost += e * e;
  }
  return {cost, values};
}

/** Nelder-Mead in log10(value) space. */
async function simplex(f, start, {iterations, step = 0.15, onStep}) {
  const n = start.length;
  let pts = [start, ...start.map((_, i) => start.map((x, j) => x + (i === j ? step : 0)))];
  let vals = [];
  for (const p of pts) vals.push(await f(p));
  for (let it = 0; it < iterations; it++) {
    const order = vals.map((v, i) => i).sort((a, b) => vals[a] - vals[b]);
    pts = order.map((i) => pts[i]);
    vals = order.map((i) => vals[i]);
    if (vals[0] === 0) break;
    const centre = start.map((_, j) => pts.slice(0, n).reduce((a, p) => a + p[j], 0) / n);
    const move = (k) => centre.map((c, j) => c + k * (c - pts[n][j]));
    const r = move(1), fr = await f(r);
    if (fr < vals[0]) {
      const e = move(2), fe = await f(e);
      [pts[n], vals[n]] = fe < fr ? [e, fe] : [r, fr];
    } else if (fr < vals[n - 1]) {
      [pts[n], vals[n]] = [r, fr];
    } else {
      const c = move(fr < vals[n] ? 0.5 : -0.5), fc = await f(c);
      if (fc < Math.min(fr, vals[n])) [pts[n], vals[n]] = [c, fc];
      else for (let i = 1; i <= n; i++) { pts[i] = pts[i].map((x, j) => pts[0][j] + (x - pts[0][j]) / 2); vals[i] = await f(pts[i]); }
    }
    onStep?.(it, Math.min(...vals));
  }
  const best = vals.indexOf(Math.min(...vals));
  return pts[best];
}

/**
 * bench: starting point; refs: parts that may change; targets: what must be met.
 * Returns stock values and the before/after readings.
 */
export async function optimize(bench, refs, targets, {iterations = 150, restarts = 2, range = 1, onStep} = {}) {
  // Parts listed together in circuit.ties (mirror pairs) move as one variable.
  const ties = bench.circuit.ties || [];
  const groups = [];
  for (const ref of refs) {
    if (groups.some((g) => g.includes(ref))) continue;
    groups.push(ties.find((t) => t.includes(ref)) ?? [ref]);
  }
  const parts = groups.map((g) => bench.circuit.parts.find((p) => p.ref === g[0])).filter(Boolean);
  const startValues = parts.map((p) => parseValue(bench.state.values[p.ref] ?? p.value));
  const x0 = startValues.map(Math.log10);
  const series = parts.map((p) => (p.type === 'C' ? E12 : E24));
  const clamp = (x) => x.map((v, i) => Math.max(x0[i] - range, Math.min(x0[i] + range, v)));
  const patch = (vals) => Object.fromEntries(groups.flatMap((g, i) => g.map((ref) => [ref, vals[i]])));
  const evaluate = async (vals) => (await score(bench.with({values: patch(vals)}), targets)).cost;
  const f = async (x) => {
    const c = clamp(x);
    // A weak pull toward the start keeps values that do not matter from wandering.
    return (await evaluate(c.map((v) => 10 ** v))) + 0.001 * c.reduce((a, v, i) => a + (v - x0[i]) ** 2, 0);
  };
  const before = await score(bench, targets);
  let x = x0;
  for (let k = 0; k < restarts; k++) x = clamp(await simplex(f, x, {iterations, step: 0.2 / (k + 1), onStep}));

  let vals = x.map((v, i) => stock(10 ** v, series[i]));
  let best = await evaluate(vals);
  for (let pass = 0; pass < 6 && best > 0; pass++) {
    let changed = false;
    for (let i = 0; i < parts.length; i++) {
      for (const step of [-2, -1, 1, 2]) {
        const trial = vals.slice();
        trial[i] = stock(vals[i], series[i], step);
        const c = await evaluate(trial);
        if (c < best - 1e-9) { best = c; vals = trial; changed = true; }
      }
    }
    if (!changed) break;
  }
  const after = await score(bench.with({values: patch(vals)}), targets);
  if (after.cost >= before.cost) return {values: patch(startValues), before, after: before, improved: false};
  return {values: patch(vals), before, after, improved: true};
}
