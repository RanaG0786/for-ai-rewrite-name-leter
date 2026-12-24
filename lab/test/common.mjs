import fs from 'node:fs/promises';
import {Simulation} from 'eecircuit-engine';
import {createSim} from '../public/core/sim.js';
import {loadCircuits} from '../public/circuits/index.js';
import {Bench} from '../public/core/bench.js';

const root = new URL('../../', import.meta.url);
export async function setup() {
  const sim = await createSim(Simulation);
  const circuits = await loadCircuits(async (p) => JSON.parse(await fs.readFile(new URL(p, root), 'utf8')));
  return {sim, circuits, bench: (id, state) => new Bench(sim, circuits.find((c) => c.id === id), state)};
}

export async function checkTargets(b) {
  const rows = [];
  for (const t of b.circuit.targets) {
    let value = NaN, error;
    try { value = await t.get(b); } catch (e) { error = e.message.slice(0, 200); }
    const ok = !error && (t.min === undefined || value >= t.min) && (t.max === undefined || value <= t.max);
    rows.push({id: t.id, value: Number.isFinite(value) ? Number(value.toPrecision(4)) : value, ok, error});
  }
  return rows;
}
