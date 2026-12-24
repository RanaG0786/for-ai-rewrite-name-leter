// Heat in the output transistors: dissipation from transient simulation, temperatures from a thermal chain
// junction -> case (datasheet) -> insulator -> one shared heatsink -> room air.
import {devName, node} from './netlist.js';
import {resample, avg, max} from './measure.js';

/** 2SC5200 (Toshiba, 2016): 150 W at 25 °C case, Tj max 150 °C. The 2SA1943 is assumed the same. */
export const LIMITS = {tjMax: 150, pmax: 150, rjc: 125 / 150, rcs: 0.5};

/** Share of the 25 °C power limit left at a case temperature. */
export const derate = (tc, l = LIMITS) => Math.max(0, Math.min(1, (l.tjMax - tc) / (l.tjMax - 25)));

/** Average and peak power in each output transistor and the output power, at one drive level. */
export async function dissipation(b, vrms) {
  const c = b.circuit;
  const parts = c.soa.refs.map((r) => c.parts.find((p) => p.ref === r));
  const w = await b.tran({rms: vrms, save: parts.map((p) => `@${devName(p).toLowerCase()}[ic]`)});
  const end = w.t[w.t.length - 1], u = (y) => resample(w.t, y, end - 5 / w.freq, end, 2000)[1];
  const volt = (net) => (node(net) === '0' ? new Float64Array(w.t.length) : w.raw[`v(${node(net)})`]);
  const each = parts.map((p) => {
    const vc = volt(p.nodes[0]), ve = volt(p.nodes[2]), ic = w.raw[`i(@${devName(p).toLowerCase()}[ic])`];
    const power = u(Float64Array.from(vc, (v, i) => Math.abs((v - ve[i]) * ic[i])));
    return {ref: p.ref, average: avg(power), peak: max(power)};
  });
  const vo = u(w.vout);
  return {each, pout: avg(vo.map((x) => x * x)) / b.loadOhms()};
}

export function temperatures(d, rsa, ambient, l = LIMITS) {
  const total = d.each.reduce((s, q) => s + q.average, 0), hottest = max(d.each.map((q) => q.average));
  const sink = ambient + total * rsa, tc = sink + hottest * l.rcs;
  return {total, hottest, sink, tc, tj: tc + hottest * l.rjc};
}

/** Largest heatsink resistance that keeps the heatsink at or below `sinkMax`. */
export const sinkNeeded = (total, ambient, sinkMax) => (sinkMax - ambient) / total;
