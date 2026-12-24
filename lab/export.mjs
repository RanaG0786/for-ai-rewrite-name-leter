// node export.mjs : write every lab circuit's parts to ../text2circuit/lab_circuits.json,
// so the drawings are made from exactly what is simulated.
import fs from 'node:fs/promises';
import {loadCircuits} from './public/circuits/index.js';

const root = new URL('../', import.meta.url);
const circuits = await loadCircuits(async (p) => JSON.parse(await fs.readFile(new URL(p, root), 'utf8')));
const out = Object.fromEntries(circuits.map((c) => [c.id, c.parts.map((p) => ({ref: p.ref, type: p.type, nodes: p.nodes, value: String(p.value)}))]));
await fs.writeFile(new URL('text2circuit/lab_circuits.json', root), JSON.stringify(out, null, 1) + '\n');
console.log(`${circuits.length} circuits`);
