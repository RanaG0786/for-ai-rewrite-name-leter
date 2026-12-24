// All simulation happens here so the page stays responsive.
import {Simulation} from '../node_modules/eecircuit-engine/dist/eecircuit-engine.mjs';
import {createSim} from './core/sim.js';
import {loadCircuits} from './circuits/index.js';
import {Bench} from './core/bench.js';
import {ANALYSES} from './core/analyses.js';
import {optimize} from './core/optimize.js';

let sim, circuits;
const ready = (async () => {
  sim = await createSim(Simulation);
  circuits = await loadCircuits(async (p) => (await fetch(`/specs/${p}`)).json());
})();

const describe = (c) => ({
  id: c.id, name: c.name, group: c.group, about: c.about, tune: c.tune || [],
  controls: c.controls || [], level: c.input?.rms, hasLevel: !!c.input,
  analyses: c.analyses.map((id) => ({id, title: ANALYSES[id].title})),
  targets: c.targets.map(({get, ...t}) => t),
  parts: c.parts.filter((p) => ['R', 'C', 'POT'].includes(p.type) || p.type === 'Q' || p.type === 'D')
    .map((p) => ({ref: p.ref, type: p.type, value: p.value})),
});

async function readTargets(bench) {
  const rows = [];
  for (const t of bench.circuit.targets) {
    let value = null, error = null;
    try { value = await t.get(bench); } catch (e) { error = e.message.slice(0, 200); }
    const ok = !error && (t.min === undefined || value >= t.min) && (t.max === undefined || value <= t.max);
    rows.push({id: t.id, label: t.label, unit: t.unit, claim: t.claim, min: t.min, max: t.max, value, ok, error});
  }
  return rows;
}

const handlers = {
  async list() { return circuits.map(describe); },
  async run({bench, msg}) { return ANALYSES[msg.analysis].run(bench, msg.args); },
  async targets({bench}) { return readTargets(bench); },
  async netlist({bench}) { return bench.text('.op'); },
  async optimise({bench, msg, progress}) {
    const targets = bench.circuit.targets.filter((t) => msg.targets.includes(t.id));
    return optimize(bench, msg.refs, targets, {onStep: (i, cost) => i % 10 === 0 && progress(`search step ${i}, distance ${cost.toFixed(3)}`)});
  },
};

onmessage = async ({data: msg}) => {
  try {
    await ready;
    const circuit = circuits.find((c) => c.id === msg.circuit);
    const bench = circuit && new Bench(sim, circuit, msg.state);
    const result = await handlers[msg.type]({bench, msg, progress: (text) => postMessage({id: msg.id, progress: text})});
    postMessage({id: msg.id, result});
  } catch (e) {
    postMessage({id: msg.id, error: e.message});
  }
};
