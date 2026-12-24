// All simulation happens here so the page stays responsive.
import {Simulation} from '../node_modules/eecircuit-engine/dist/eecircuit-engine.mjs';
import {createSim} from './core/sim.js';
import {loadCircuits} from './circuits/index.js';
import {Bench} from './core/bench.js';
import {ANALYSES} from './core/analyses.js';
import {optimize} from './core/optimize.js';
import {faultList, withFault} from './core/faults.js';
import {netsOf, where, readNodes, scope, sameReadings} from './core/probe.js';

let sim, circuits;
const cache = new Map();      // shared, so repeating a test is instant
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

const withCache = (bench) => { bench.cache = cache; return bench; };
const faultBench = (bench, f) => withCache(new Bench(bench.sim, withFault(bench.circuit, f), bench.state));
const quizNets = (c) => netsOf(c);

// The quiz: one hidden fault. The page only holds its number; readings come from the faulty circuit.
const quiz = {
  async quizNew({bench}) {
    const faults = faultList(bench.circuit);
    const healthy = await readNodes(bench);
    for (let tries = 0; tries < 40; tries++) {
      const secret = Math.floor(Math.random() * faults.length);
      try {
        if (sameReadings(healthy, await readNodes(faultBench(bench, faults[secret])))) continue;
        return {secret, output: bench.circuit.output ?? bench.circuit.rails?.[0]?.net, faults: faults.map((f) => f.name), nets: quizNets(bench.circuit).map((n) => [n, where(bench.circuit, n)])};
      } catch { /* this fault does not simulate: pick another */ }
    }
    throw new Error('No fault that shows on a meter was found for this circuit.');
  },
  async quizRead({bench, msg}) {
    const bad = faultBench(bench, faultList(bench.circuit)[msg.secret]);
    const [good, seen] = [await readNodes(bench), await readNodes(bad)];
    const [g, s] = [await scope(bench, msg.net), await scope(bad, msg.net)];
    return {good: good[msg.net], seen: seen[msg.net], chart: {title: `Scope on ${msg.net}`, xLabel: 'Time (ms)', yLabel: 'V',
      series: [{name: 'this unit', x: s.t, y: s.v}, {name: 'healthy unit', x: g.t, y: g.v, dash: true}]}};
  },
  async quizAnswer({bench, msg}) {
    const faults = faultList(bench.circuit);
    const right = msg.guess === msg.secret;
    let same = false;
    if (!right) {
      try { same = sameReadings(await readNodes(faultBench(bench, faults[msg.secret])), await readNodes(faultBench(bench, faults[msg.guess]))); } catch { /* guess does not simulate */ }
    }
    return {right, same, answer: faults[msg.secret].name};
  },
};

const handlers = {
  ...quiz,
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
    const bench = circuit && withCache(new Bench(sim, circuit, msg.state));
    const result = await handlers[msg.type]({bench, msg, progress: (text) => postMessage({id: msg.id, progress: text})});
    postMessage({id: msg.id, result});
  } catch (e) {
    postMessage({id: msg.id, error: e.message});
  }
};
