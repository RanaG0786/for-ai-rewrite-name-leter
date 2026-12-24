// node report.mjs : run every check, curve and part fault of the new blocks and write the results to
// ../text2circuit/manual/lab_report.json. blocks_manual.py turns that file into service manuals.
import fs from 'node:fs/promises';
import {setup, checkTargets} from './test/common.mjs';
import {Bench} from './public/core/bench.js';
import {ANALYSES} from './public/core/analyses.js';
import {supplyRun, relayRun} from './public/circuits/power.js';

const BLOCKS = {
  ab50_b: ['response', 'stability', 'level', 'power', 'dc'], riaa: ['response', 'riaa', 'level', 'noise', 'dc'],
  psu35: ['supply'], psu15: ['supply'], protect: ['timing'],
};
const {sim, circuits, bench} = await setup();
const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

/** The few readings a repairer would take with a meter or scope. */
const READ = {
  ab50_b: async (b) => {
    const op = await b.op();
    const amps = (ref) => 1000 * Math.abs(op.rows.find((r) => r.ref === ref)?.i ?? 0);
    return {'Output DC (V)': round(op.nodes.out), 'Q11 mA': round(amps('Q11'), 0), 'Q12 mA': round(amps('Q12'), 0),
      'Gain 1 kHz (dB)': round(await b.gain(1000), 1)};
  },
  riaa: async (b) => ({'Output DC (V)': round((await b.op()).nodes.o), 'Gain 100 Hz (dB)': round(await b.gain(100), 1),
    'Gain 1 kHz (dB)': round(await b.gain(1000), 1), 'Gain 10 kHz (dB)': round(await b.gain(10000), 1)}),
  psu35: async (b) => supply(b), psu15: async (b) => supply(b),
  protect: async (b) => {
    const at = async (c) => relayRun(b.with({select: {case: c}}));
    const [m, p, n] = [await at('music'), await at('dcpos'), await at('dcneg')];
    return {'Relay on after (s)': round(m.on, 1) ?? 'never', '+DC trip (s)': m.on === Infinity || p.on === Infinity ? 'off' : round(p.trip) ?? 'no trip',
      '−DC trip (s)': m.on === Infinity || n.on === Infinity ? 'off' : round(n.trip) ?? 'no trip'};
  },
};
async function supply(b) {
  const r = await supplyRun(b);
  const out = {};
  for (const rail of r.rails.slice(0, 2)) {
    const tail = Array.from(rail.v).slice(-1600);
    out[`${rail.label} (V)`] = round(tail.reduce((a, x) => a + x, 0) / tail.length, 1);
  }
  return {...out, 'Ripple (V p-p)': round(r.ripple, 3)};
}

/** Open and short faults on each real part (test sources and loads are left alone). */
function faults(c) {
  const out = [];
  const skip = new Set(['Rload', 'Ra', 'Rb']);
  for (const p of c.parts) {
    if (skip.has(p.ref) || !['R', 'C', 'D', 'Q', 'L'].includes(p.type)) continue;
    const short = (a, b) => ({ref: `R_${p.ref}_short`, type: 'R', nodes: [a, b], value: '0.5'});
    // Open = the lead lifted off the board; the 1 GΩ to ground only stops the loose end floating.
    const lifted = (leads) => [
      ...c.parts.map((x) => (x === p ? {...p, nodes: p.nodes.map((n, i) => (leads.includes(i) ? `x_${p.ref}_${i}` : n))} : x)),
      ...leads.map((i) => ({ref: `R_${p.ref}_open${i}`, type: 'R', nodes: [`x_${p.ref}_${i}`, '0'], value: '1G'})),
    ];
    if (p.type === 'Q') {
      out.push([`${p.ref} open (all leads)`, lifted([0, 1, 2])]);
      out.push([`${p.ref} shorted C–E`, [...c.parts, short(p.nodes[0], p.nodes[2])]]);
    } else {
      out.push([`${p.ref} open`, lifted([0])]);
      if (p.type !== 'L') out.push([`${p.ref} shorted`, [...c.parts, short(...p.nodes)]]);
    }
  }
  return out;
}

const report = {};
for (const [id, names] of Object.entries(BLOCKS)) {
  const c = circuits.find((x) => x.id === id);
  const b = bench(id);
  console.log(id);
  const analyses = [];
  for (const name of names) {
    const a = await ANALYSES[name].run(b);
    analyses.push({name, title: ANALYSES[name].title, ...a});
  }
  const targets = (await checkTargets(b)).map((r) => ({...r, label: c.targets.find((t) => t.id === r.id).label,
    claim: c.targets.find((t) => t.id === r.id).claim, unit: c.targets.find((t) => t.id === r.id).unit}));
  const healthy = await READ[id](b);
  const table = [];
  for (const [fault, parts] of faults(c)) {
    let got;
    try { got = await READ[id](new Bench(sim, {...c, parts})); } catch { got = null; }
    table.push({fault, got});
  }
  report[id] = {name: c.name, about: c.about, analyses, targets, healthy, faults: table};
}
await fs.writeFile(new URL('../text2circuit/manual/lab_report.json', import.meta.url),
  JSON.stringify(report, (k, v) => (typeof v === 'number' ? Number(v.toPrecision(5)) : v)) + '\n');
console.log('done');
