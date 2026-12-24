// node export.mjs : write every lab circuit's parts to ../text2circuit/lab_circuits.json,
// so the drawings are made from exactly what is simulated.
import fs from 'node:fs/promises';
import {loadCircuits} from './public/circuits/index.js';
import {Bench} from './public/core/bench.js';

const root = new URL('../', import.meta.url);
const circuits = await loadCircuits(async (p) => JSON.parse(await fs.readFile(new URL(p, root), 'utf8')));
const out = Object.fromEntries(circuits.map((c) => [c.id, c.parts.map((p) => ({ref: p.ref, type: p.type, nodes: p.nodes, value: String(p.value)}))]));
await fs.writeFile(new URL('text2circuit/lab_circuits.json', root), JSON.stringify(out, null, 1) + '\n');
console.log(`${circuits.length} circuits`);

// Plain SPICE decks of the same circuits (default settings, DC operating point), for other simulators.
const dir = new URL('text2circuit/netlists/spice/', root);
await fs.mkdir(dir, {recursive: true});
for (const c of circuits) await fs.writeFile(new URL(`${c.id}.cir`, dir), new Bench(null, c, {values: {}, pos: {}, sw: {}, select: {}, params: {}}).text('.op'));
console.log(`${circuits.length} SPICE decks in text2circuit/netlists/spice`);
