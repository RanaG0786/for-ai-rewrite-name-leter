// node --test : every analysis of every circuit must run and give finite curves, plus numbers
// that were checked against the separate Python code and against hand formulas.
import test from 'node:test';
import fs from 'node:fs/promises';
import {loadCircuits} from '../public/circuits/index.js';
import assert from 'node:assert/strict';
import {setup, checkTargets} from './common.mjs';
import {ANALYSES} from '../public/core/analyses.js';
import {stock, E24} from '../public/core/optimize.js';
import {parseValue} from '../public/core/netlist.js';
import {harmonics} from '../public/core/measure.js';
import {Bench} from '../public/core/bench.js';
import {readNodes, sameReadings, netsOf} from '../public/core/probe.js';
import {LESSONS} from '../public/lessons.js';
import {faultList, withFault} from '../public/core/faults.js';

const {sim, bench, circuits} = await setup();
const targets = async (id) => Object.fromEntries((await checkTargets(bench(id))).map((r) => [r.id, r]));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} is not ${b} ± ${tol}`);

test('value parsing and stock values', () => {
  assert.equal(parseValue('4.7kΩ'), 4700);
  assert.equal(parseValue('B50K BASS'), 50000);
  near(parseValue('150pF'), 150e-12, 1e-18, 'pF');
  assert.equal(stock(4650, E24), 4700);
  assert.equal(stock(9.9, E24), 10);
});

test('harmonic fit finds 1 % second harmonic', () => {
  const t = Float64Array.from({length: 4000}, (_, i) => i * 2.5e-6);
  const y = t.map((x) => Math.sin(2e3 * Math.PI * x) + 0.01 * Math.sin(4e3 * Math.PI * x));
  near(harmonics(t, y, 1000).thd, 1, 0.01, 'THD');
});

test('V-SHUNT matches the Python manual figures', async () => {
  const a = await targets('vshunt_a'), b = await targets('vshunt_b');
  near(a.bassUp.value, 3.72, 0.03, 'Rev A bass');
  near(b.bassUp.value, 7.89, 0.03, 'Rev B bass');
  near(b.trebUp.value, 6.40, 0.03, 'Rev B treble');
  near(b.l50.value, 7.75, 0.03, 'Rev B loudness');
  near(b.v15.value, -15.68, 0.05, 'volume law');
});

test('Rev C meets every claim except the noise figure', async () => {
  const failed = (await checkTargets(bench('vshunt_c'))).filter((r) => !r.ok).map((r) => r.id);
  assert.deepEqual(failed, ['snr']);
});

test('booster bias matches the Python figures', async () => {
  near((await targets('booster_a')).idle25.value, 85, 2, 'Rev A idle');
  assert.ok((await targets('booster_a')).drift.value > 90);
  assert.ok((await targets('booster_b')).drift.value < 0);
});

test('supply ripple agrees with I / (2 f C)', async () => {
  const t = await targets('psu35');
  near(t.ripple.value, 1.5 / (2 * 50 * 0.01), 0.45, 'ripple');
});

for (const c of circuits) {
  test(`all analyses run: ${c.id}`, async () => {
    for (const id of c.analyses) {
      const t = Date.now();
      const r = await ANALYSES[id].run(bench(c.id));
      for (const ch of r.charts) for (const s of ch.series) {
        assert.ok(s.x.length === s.y.length && s.x.length > 0, `${id}: ${ch.title}: ${s.name} is empty`);
        assert.ok(s.y.every(Number.isFinite), `${id}: ${ch.title}: ${s.name} has a non-number`);
      }
      if (process.env.TIMES) console.log(c.id, id, Date.now() - t, 'ms');
    }
  });
}

test('50 W amplifier: Rev B limits a shorted output and is calmer into a capacitive load', async () => {
  const a = await targets('ab50'), b = await targets('ab50_b');
  assert.ok(a.short.value > 40 && b.short.value < 15, `short ${a.short.value} -> ${b.short.value}`);
  assert.ok(b.cap.value < a.cap.value / 1.5, `overshoot ${a.cap.value} -> ${b.cap.value}`);
  near(b.p50.value, a.p50.value, 0.5, 'power unchanged');
  assert.ok(b.thd.value < 0.01 && Math.abs(b.offset.value) < 50);
});

test('phono stage meets the RIAA curve within 0.5 dB', async () => {
  assert.ok((await targets('riaa')).riaa.value <= 0.5);
});

test('loop gain: Rev B keeps its margins with capacitive loads, Rev A does not', async () => {
  for (const c of [0, 1e-7, 2.2e-6]) {
    const r = await bench('ab50_b').loopGain(c);
    assert.ok(r.pm >= 60 && r.gm >= 10, `Rev B ${c}: ${r.pm}, ${r.gm}`);
  }
  assert.ok((await bench('ab50').loopGain(1e-7)).gm < 3);
});

test('drawings are made from the circuits simulated today (node export.mjs was run)', async () => {
  const saved = JSON.parse(await fs.readFile(new URL('../../text2circuit/lab_circuits.json', import.meta.url), 'utf8'));
  const circuits = await loadCircuits(async (p) => JSON.parse(await fs.readFile(new URL(`../../${p}`, import.meta.url), 'utf8')));
  assert.deepEqual(saved, JSON.parse(JSON.stringify(Object.fromEntries(circuits.map((c) => [c.id, c.parts.map((p) => ({ref: p.ref, type: p.type, nodes: p.nodes, value: String(p.value)}))])))));
});

test('a simulation that fails never returns the previous circuit\'s results', async () => {
  await sim('* good\nV1 a 0 dc 5\nR1 a 0 1k\n.tran 1u 10u\n.end');
  await assert.rejects(sim('* bad\nV1 a 0 dc 7\nR1 a 0 1k\n.save @nothing[id]\n.tran 1u 10u\n.end'));
});

test('probe and level diagram agree with the amplifier gain', async () => {
  const r = await ANALYSES.levels.run(bench('ab50_b'));
  const row = r.tables[0].rows.find((x) => x[2] === 'spk');
  near(Number(row[5]), await bench('ab50_b').gain(1000), 0.1, 'gain at the speaker');
});

test('worst-case heat agrees with the class AB formula, 2 V² / (π² R), plus idle', async () => {
  const r = await ANALYSES.thermal.run(bench('ab50_b'));
  near(parseFloat(r.tables[0].rows[1][1]), 2 * 35 ** 2 / (Math.PI ** 2 * 8), 3, 'watts');
});

test('a shorted input resistor to ground is visible to the meter, an unchanged circuit is not', async () => {
  const b = bench('riaa');
  const good = await readNodes(b);
  assert.ok(sameReadings(good, await readNodes(bench('riaa'))));
  const f = faultList(b.circuit).find((x) => x.ref === 'Rin' && x.mode === 'short');
  assert.ok(!sameReadings(good, await readNodes(new Bench(b.sim, withFault(b.circuit, f)))));
});

test('linking R_bias3 lowers preamp noise by about 3 dB and leaves the gain alone', async () => {
  const b = bench('vshunt_c');
  const linked = new Bench(b.sim, withFault(b.circuit, faultList(b.circuit).find((f) => f.ref === 'R_bias3' && f.mode === 'short')));
  const uv = async (x) => parseFloat((await ANALYSES.noise.run(x)).tables[0].rows[2][1]);
  near(20 * Math.log10(await uv(b) / await uv(linked)), 2.9, 0.3, 'dB');
  near(await linked.gain(1000), await b.gain(1000), 0.01, 'gain');
});

test('every lesson step names a real circuit, test, part and node', () => {
  for (const l of LESSONS) {
    const c = circuits.find((x) => x.id === l.circuit);
    assert.ok(c, l.title);
    for (const s of l.steps) {
      assert.ok(c.analyses.includes(s.tab), `${l.title}: ${s.tab}`);
      for (const ref of [...Object.keys(s.values ?? {}), ...(s.fault ? [s.fault.ref] : [])]) assert.ok(c.parts.some((p) => p.ref === ref), `${l.title}: ${ref}`);
      if (s.net) assert.ok(netsOf(c).includes(s.net), `${l.title}: ${s.net}`);
    }
  }
});

test('a 5 mV cartridge reaches full power only with the higher phono gain', async () => {
  const chain = await bench('vshunt_c').with({pos: {VR3: 1}}).gain(1000);
  const volts = async (values) => 0.005 * 10 ** ((await bench('riaa').with({values}).gain(1000) + chain) / 20);
  assert.ok(await volts({}) < 0.863);
  assert.ok(await volts({Rg: 130, Cg: 330e-6}) > 0.863);
});

test('every exported SPICE deck matches the circuit and runs', async () => {
  for (const c of circuits) {
    const deck = await fs.readFile(new URL(`../../text2circuit/netlists/spice/${c.id}.cir`, import.meta.url), 'utf8');
    assert.equal(deck, bench(c.id).text('.op'), `${c.id}: run node export.mjs`);
    const r = await sim(deck);
    assert.ok(Object.keys(r).some((k) => k.startsWith('v(')), c.id);
  }
});
