// Meter and oscilloscope on any node: what a technician reads at a test point.
import {node} from './netlist.js';
import {resample, rms, avg, max, min} from './measure.js';

const PINS = {Q: ['collector', 'base', 'emitter'], D: ['anode', 'cathode'], OPAMP: ['+ input', '− input', 'output'], POT: ['end', 'wiper', 'other end']};
const TEST_ONLY = new Set(['V', 'E', 'K', 'B', 'I']);        // sources that stand in for the outside world
export const isModelPart = (c, p) => TEST_ONLY.has(p.type) || p.ref === c.load || ['Ra', 'Rb', 'Rt1a', 'Rt1b', 'Rt2a', 'Rt2b'].includes(p.ref);

/** Node names a probe can touch. */
export function netsOf(c) {
  const hide = new Set(['0', 'GND', ...(c.hidden || [])]);
  return [...new Set(c.parts.filter((p) => !isModelPart(c, p)).flatMap((p) => p.nodes || []))].filter((n) => !hide.has(n));
}

/** "Q1 collector, Q6 base": how to find a node on the board or drawing. */
export function where(c, net) {
  return c.parts.filter((p) => !isModelPart(c, p) && p.nodes?.includes(net))
    .map((p) => p.nodes.map((n, i) => (n === net ? `${p.ref}${PINS[p.type] ? ` ${PINS[p.type][i]}` : ''}` : null)).filter(Boolean).join(' and '))
    .join(', ');
}

/** One run with the circuit working normally; `window` is the part of it that readings are taken from. */
async function record(b) {
  const c = b.circuit;
  if (c.input) {
    const freq = b.param('freq') ?? 1000;
    const w = await b.tran({freq});
    const end = w.t[w.t.length - 1];
    return {t: w.t, raw: w.raw, from: end - 5 / freq, to: end, kind: 'signal'};
  }
  const slow = c.analyses.includes('timing');
  const [step, stop] = slow ? [0.002, 14] : [1e-4, 0.6];
  const r = await b.run(`.tran ${step} ${stop} 0 ${step}`, {sources: c.setup(b)});
  return {t: r.time, raw: r, from: stop - (slow ? 1 : 0.1), to: stop, kind: slow ? 'slow' : 'supply'};
}

const trace = (rec, net) => rec.raw[`v(${node(net)})`];

/** {net: {dc, ac, peak}}: DC voltage with no signal, and the AC part while working. */
export async function readNodes(b) {
  const rec = await record(b);
  const op = rec.kind === 'signal' ? await b.op() : null;
  const out = {};
  for (const net of netsOf(b.circuit)) {
    const y = trace(rec, net);
    if (!y) continue;
    const v = resample(rec.t, y, rec.from, rec.to, 2000)[1];
    const mean = avg(v), ac = v.map((x) => x - mean);
    out[net] = {dc: op ? op.nodes[net] : mean, ac: rms(ac), peak: max(ac.map(Math.abs))};
  }
  return out;
}

/** The scope trace at one node over the reading window. */
export async function scope(b, net, points = 600) {
  const rec = await record(b);
  const [t, v] = resample(rec.t, trace(rec, net), rec.from, rec.to, points);
  return {t: Array.from(t, (x) => (x - rec.from) * 1000), v: Array.from(v), lo: min(v), hi: max(v), kind: rec.kind};
}

/** True when two sets of readings cannot be told apart with a meter. */
export function sameReadings(a, b) {
  return Object.keys(a).every((n) => b[n] && Math.abs(a[n].dc - b[n].dc) <= Math.max(0.05, 0.03 * Math.abs(a[n].dc))
    && Math.abs(a[n].ac - b[n].ac) <= Math.max(0.001, 0.08 * a[n].ac));
}
