// node opt.mjs <circuit> [ref,ref,...]  : run the optimiser and print the result.
import {setup, checkTargets} from './test/common.mjs';
import {optimize} from './public/core/optimize.js';
const {bench} = await setup();
const b = bench(process.argv[2]);
const refs = process.argv[3]?.split(',') ?? b.circuit.tune;
const targets = b.circuit.targets.filter((t) => !(process.argv[4] || 'snr').split(',').includes(t.id));
const t = Date.now();
const r = await optimize(b, refs, targets, {iterations: 250, restarts: 3});
console.log(JSON.stringify(r.values), '\ncost', r.before.cost, '->', r.after.cost, (Date.now() - t) / 1000, 's', b.runs);
console.log((await checkTargets(b.with({values: r.values}))).map((x) => `${x.id}=${x.value}${x.ok ? '' : '✗'}`).join(' '));
