import {capLoad, shortPeak} from '../core/specsheet.js';
// Power stages, supplies and speaker protection.
import {partsFromSpec} from '../core/netlist.js';
import {interp, max, min} from '../core/bench.js';

const R = (ref, a, b, value) => ({ref, type: 'R', nodes: [a, b], value});
const C = (ref, a, b, value) => ({ref, type: 'C', nodes: [a, b], value});
const Q = (ref, c, b, e, value) => ({ref, type: 'Q', nodes: [c, b, e], value});
const D = (ref, a, k, value) => ({ref, type: 'D', nodes: [a, k], value});
const L = (ref, a, b, value) => ({ref, type: 'L', nodes: [a, b], value});
const V = (ref, p, n, value) => ({ref, type: 'V', nodes: [p, n], value});

const idle = async (b, refs) => {
  const op = await b.op();
  return 1000 * Math.abs(op.rows.find((r) => r.ref === refs)?.i ?? 0);
};

export const poweramp = {
  id: 'ab50', group: 'Power', name: '50 W class AB power amplifier (new block)',
  about: 'A textbook discrete amplifier (differential input, current mirror, voltage stage, Vbe multiplier, emitter follower pairs) on ±35 V. It fills the missing power stage. Generic transistor models; simulated only, not a tested design.',
  parts: [
    V('VCC', 'vp', '0', 'dc 35'), V('VEE', 'vn', '0', 'dc -35'), V('Vin', 'src', '0', 'dc 0 ac 1'),
    C('Cin', 'src', 'a', '4.7u'), R('Rs', 'a', 'b1', '1k'), R('Rbias', 'b1', '0', '22k'), C('Crf', 'b1', '0', '220p'),
    // current source for the input pair and the voltage stage
    D('D1', 'vp', 'd1', '1N4148'), D('D2', 'd1', 'ref', '1N4148'), R('Rref', 'ref', '0', '10k'),
    Q('Q3', 'tail', 'ref', 'e3', '2N5401'), R('Re3', 'vp', 'e3', '150'),
    Q('Q1', 'c1', 'b1', 'e1', '2N5401'), Q('Q2', 'c2', 'fb', 'e2', '2N5401'),
    R('Re1', 'tail', 'e1', '100'), R('Re2', 'tail', 'e2', '100'),
    Q('Q4', 'c2', 'c2', 'm4', '2N5551'), Q('Q5', 'c1', 'c2', 'm5', '2N5551'), R('Rm4', 'm4', 'vn', '100'), R('Rm5', 'm5', 'vn', '100'),
    // voltage amplifier with Miller capacitor
    Q('Q6', 'vl', 'c1', 'e6', 'BD139'), R('Re6', 'e6', 'vn', '100'), C('Cdom', 'vl', 'c1', '100p'),
    Q('Q7', 'vh', 'ref', 'e7', '2N5401'), R('Re7', 'vp', 'e7', '82'),
    // Vbe multiplier sets the output idle current
    Q('Q8', 'vh', 'bm', 'vl', 'BD139'), R('Rb1', 'vh', 'bm', '3k'), R('Rb2', 'bm', 'vl', '1k'), C('Cb', 'vh', 'vl', '100n'),
    // output stage
    Q('Q9', 'vp', 'vh', 'de1', 'BD139'), Q('Q10', 'vn', 'vl', 'de2', 'BD140'), R('Rde', 'de1', 'de2', '220'),
    R('Rbs1', 'de1', 'g1', '4.7'), R('Rbs2', 'de2', 'g2', '4.7'),
    Q('Q11', 'vp', 'g1', 'o1', '2SC5200'), Q('Q12', 'vn', 'g2', 'o2', '2SA1943'),
    R('Re11', 'o1', 'out', '0.22'), R('Re12', 'out', 'o2', '0.22'),
    R('Rf', 'out', 'fb', '22k'), R('Rg', 'fb', 'g', '1k'), C('Cg', 'g', '0', '220u'),
    R('Rz', 'out', 'z', '10'), C('Cz', 'z', '0', '100n'), R('Rload', 'out', '0', '8'),
  ],
  supplies: [{ref: 'VCC', label: '+35 V', volts: 35}, {ref: 'VEE', label: '−35 V', volts: -35}],
  input: {source: 'Vin', node: 'src', rms: 0.5}, output: 'out', load: 'Rload', settle: 0.03,
  loop: {ref: 'Rf'},
  path: [['Input', 'src'], ['Input transistor base', 'b1'], ['Voltage stage output', 'vh'], ['Driver emitter', 'de1'], ['Output emitter', 'o1'], ['Amplifier output', 'out']],
  soa: {refs: ['Q11', 'Q12'], limits: {imax: 15, vmax: 230, pmax: 150}},
  controls: [{ref: 'rsa', kind: 'param', label: 'Heatsink', unit: '°C/W', min: 0.3, max: 4, step: 0.1, def: 1},
    {ref: 'ambient', kind: 'param', label: 'Room temperature', unit: '°C', min: 0, max: 50, step: 5, def: 25}],
  analyses: ['response', 'probe', 'levels', 'thermal', 'specsheet', 'stability', 'waves', 'spectrum', 'level', 'power', 'noise', 'impedance', 'soa', 'dc', 'temperature', 'tolerance', 'sweep'],
  targets: [
    {id: 'gain', label: 'Gain at 1 kHz', unit: 'dB', min: 26, max: 28, claim: '27', get: (b) => b.gain(1000)},
    {id: 'p50', label: 'Output power at 1 kHz, THD below 1 % (0.9 V in)', unit: 'W', min: 45, claim: '50', get: async (b) => {
      const d = await b.drive(0.9, 1000);
      return d.thd < 1 ? d.pout : 0;
    }},
    {id: 'thd', label: 'THD at 1 W, 1 kHz (model estimate)', unit: '%', max: 0.05, claim: '<0.05', get: async (b) => (await b.drive(0.123, 1000)).thd},
    {id: 'offset', label: 'DC offset at the output', unit: 'mV', min: -50, max: 50, claim: '±50', get: async (b) => 1000 * (await b.op()).nodes.out},
    {id: 'idle', label: 'Idle current per output transistor', unit: 'mA', min: 50, max: 130, claim: '60–120', get: (b) => idle(b, 'Q11')},
    {id: 'bw', label: 'Response at 20 kHz against 1 kHz', unit: 'dB', min: -0.5, max: 0.5, claim: '±0.5', get: async (b) => (await b.gain(20000)) - (await b.gain(1000))},
    {id: 'bass', label: 'Response at 20 Hz against 1 kHz', unit: 'dB', min: -0.5, max: 0.5, claim: '±0.5', get: async (b) => (await b.gain(20)) - (await b.gain(1000))},
    {id: 'pm', label: 'Phase margin, resistor load', unit: '°', min: 60, claim: '≥60', get: async (b) => (await b.loopGain()).pm},
    {id: 'gm', label: 'Gain margin, resistor load', unit: 'dB', min: 10, claim: '≥10', get: async (b) => (await b.loopGain()).gm},
    {id: 'cap', label: 'Square-wave overshoot at the amplifier output, 2.2 µF across the load', unit: '%', max: 45, claim: '<45', get: async (b) => (await capLoad(b, 0.2)).overCapped},
    {id: 'short', label: 'Peak output transistor current into shorted leads (0.9 V in)', unit: 'A', max: 15, claim: '<15', get: (b) => shortPeak(b, 0.9)},
  ],
  tune: ['Rb1', 'Rb2', 'Rbias', 'Cg', 'Cin'],
};

// Rev B adds what the service manuals show and Rev A lacked: an output inductor so a capacitive load
// cannot upset the feedback loop, a voltage-dependent current limiter, and a current limit on the
// voltage stage so the limiter cannot overload it.
export const ab50b = {
  ...poweramp,
  id: 'ab50_b', name: '50 W class AB amplifier, Rev B (protected)',
  about: 'Rev A plus an output inductor with damping resistor, a current limiter on both output halves and a current limit on the voltage stage. The limiter protects for a short time only; a fuse or the protection relay must still cut a lasting short. Simulated only.',
  parts: [
    ...poweramp.parts.filter((p) => !['Q9', 'Q10', 'Rload', 'Re6'].includes(p.ref)),
    // smaller emitter resistor, so the 8 mA working current stays well under the 20 mA limit of Q15
    R('Re6', 'e6', 'vn', '33'),
    // stoppers give the limiter something to pull against
    R('Rst1', 'vh', 'b9', '100'), R('Rst2', 'vl', 'b10', '100'),
    Q('Q9', 'vp', 'b9', 'de1', 'BD139'), Q('Q10', 'vn', 'b10', 'de2', 'BD140'),
    Q('Q13', 'k13', 's13', 'out', '2N5551'), D('D3', 'b9', 'k13', '1N4148'),
    R('Rl1', 'o1', 's13', '470'), R('Rl2', 's13', 'out', '750'), R('Rl3', 's13', '0', '10k'),
    Q('Q14', 'k14', 's14', 'out', '2N5401'), D('D4', 'k14', 'b10', '1N4148'),
    R('Rl4', 'o2', 's14', '470'), R('Rl5', 's14', 'out', '750'), R('Rl6', 's14', '0', '10k'),
    Q('Q15', 'c1', 'e6', 'vn', '2N5551'),
    L('Lout', 'out', 'spk', '1.5u'), R('Rl', 'out', 'spk', '10'), R('Rload', 'spk', '0', '8'),
  ],
  output: 'spk', ampOutput: 'out',
  path: [...poweramp.path, ['Speaker', 'spk']],
};

/** LA4440 booster DC network from the spec, with assumed ideal transformers for signal runs. */
export function booster(spec, {id, name, about}) {
  const net = partsFromSpec(spec);  // resistors, capacitors, pot
  const pins = {};
  for (const [n, list] of Object.entries(spec.nets)) for (const p of list) pins[p] = n;
  const parts = net.filter((p) => p.type === 'R' || p.type === 'C');
  for (const p of spec.parts) {
    if (p.type === 'npn') parts.push(Q(p.ref, pins[`${p.ref}.C`], pins[`${p.ref}.B`], pins[`${p.ref}.E`], p.value));
    if (p.type === 'potentiometer') parts.push(R(p.ref, pins[`${p.ref}.2`], pins[`${p.ref}.3`], '1.5k'));
  }
  const ct = pins['T1.CT'];
  parts.push(
    V('VCC', '+12V', '0', 'dc 12'), V('Vin', 'sig', '0', 'dc 0 ac 1'),
    {ref: 'E1', type: 'E', nodes: ['a1', ct, 'sig', '0'], value: 1},
    {ref: 'E2', type: 'E', nodes: ['a2', ct, 'sig', '0'], value: -1},
    R('Rt1a', 'a1', pins['T1.s1'], '0.5'), R('Rt1b', 'a2', pins['T1.s2'], '0.5'),
    R('Rt2a', pins['T2.p1'], 'w1', '0.1'), R('Rt2b', pins['T2.p2'], 'w2', '0.1'),
    {ref: 'L1', type: 'L', nodes: ['w1', '0'], value: '100m'}, {ref: 'L2', type: 'L', nodes: ['0', 'w2'], value: '100m'},
    {ref: 'L3', type: 'L', nodes: ['out', '0'], value: '100m'},
    {ref: 'K12', type: 'K', coils: ['L1', 'L2'], value: 0.9999}, {ref: 'K13', type: 'K', coils: ['L1', 'L3'], value: 0.9999},
    {ref: 'K23', type: 'K', coils: ['L2', 'L3'], value: 0.9999},
    R('Rload', 'out', '0', '4'),
  );
  return {
    id, name, about, group: 'Power', parts,
    supplies: [{ref: 'VCC', label: '+12 V', volts: 12}],
    input: {source: 'Vin', node: 'sig', rms: 0.7}, hidden: ['a1', 'a2', 'w1', 'w2', 'sig'],
    path: [['Driver base', pins['Q1_DRV.B']], ['Driver emitter', pins['Q1_DRV.E']], ['Power emitter', pins['Q1_PWR.E']], ['Output', 'out']], output: 'out', load: 'Rload', settle: 0.05,
    soa: {refs: ['Q1_PWR', 'Q2_PWR'], limits: {imax: 15, vmax: 230, pmax: 150}},
    analyses: ['waves', 'probe', 'levels', 'spectrum', 'level', 'power', 'soa', 'dc', 'temperature', 'response', 'sweep'],
    targets: [
      {id: 'idle25', label: 'Idle current per side at 25 °C', unit: 'mA', min: 15, max: 130, claim: '15–130', get: (b) => idle(b.with({temp: 25}), 'Q1_PWR')},
      {id: 'drift', label: 'Idle current change, 25 to 70 °C', unit: 'mA', max: 10, claim: '<10', get: async (b) => (await idle(b.with({temp: 70}), 'Q1_PWR')) - (await idle(b.with({temp: 25}), 'Q1_PWR'))},
    ],
    tune: ['R9', 'R10', 'RV1'],
  };
}

const loadAmps = (b) => b.param('load');
export const psu35 = {
  id: 'psu35', group: 'Supply and protection', name: '±35 V supply for the power amplifier (new block)',
  about: 'Centre-tapped transformer (2 × 26 V AC), bridge rectifier, two reservoir capacitors. Transformer resistance and diode model are assumptions.',
  parts: [
    V('Va', 'a', '0', 'dc 0'), V('Vb', '0', 'b', 'dc 0'), R('Ra', 'a', 'a2', '0.25'), R('Rb', 'b', 'b2', '0.25'),
    D('D1', 'a2', 'vp', '1N5408'), D('D2', 'b2', 'vp', '1N5408'), D('D3', 'vn', 'a2', '1N5408'), D('D4', 'vn', 'b2', '1N5408'),
    C('C1', 'vp', '0', '10000u'), C('C2', '0', 'vn', '10000u'), R('Rbl1', 'vp', '0', '4.7k'), R('Rbl2', '0', 'vn', '4.7k'),
    {ref: 'Ip', type: 'B', nodes: ['vp', '0'], value: 'i=0'}, {ref: 'In', type: 'B', nodes: ['0', 'vn'], value: 'i=0'},
  ],
  controls: [{ref: 'load', kind: 'param', label: 'Load current per rail', unit: 'A', min: 0, max: 5, step: 0.1, def: 1.5},
    {ref: 'vac', kind: 'param', label: 'Secondary voltage', unit: 'V AC', min: 18, max: 35, step: 0.5, def: 26},
    {ref: 'hz', kind: 'param', label: 'Mains frequency', unit: 'Hz', min: 50, max: 60, step: 10, def: 50}],
  setup(b) {
    const amp = b.param('vac') * Math.SQRT2, f = b.param('hz'), i = loadAmps(b);
    return {Va: `dc 0 sin(0 ${amp} ${f})`, Vb: `dc 0 sin(0 ${amp} ${f})`, Ip: `i=${i}*tanh(v(n_vp))`, In: `i=${i}*tanh(-v(n_vn))`};
  },
  rails: [{net: 'vp', label: '+ rail'}, {net: 'vn', label: '− rail'}], diode: 'D1', raw: {ref: 'Va', label: 'transformer'},
  analyses: ['supply', 'probe', 'levels', 'dc'],
  targets: [
    {id: 'ripple', label: 'Ripple, peak to peak, at the set load', unit: 'V', max: 2.5, claim: '<2.5', get: async (b) => (await supplyRun(b)).ripple},
    {id: 'volts', label: 'Lowest rail voltage at the set load', unit: 'V', min: 32, claim: '>32', get: async (b) => (await supplyRun(b)).low},
    {id: 'peak', label: 'First inrush peak in one diode', unit: 'A', max: 100, claim: '<100 (fit soft start)', get: async (b) => (await supplyRun(b)).inrush},
  ],
  tune: ['C1', 'C2'],
};

export const psu15 = {
  ...psu35, id: 'psu15', name: '±15 V regulated supply for the preamp (new block)',
  about: 'Centre-tapped 2 × 15 V AC, bridge, 2200 µF, then a behavioural model of a 7815/7915 regulator (2 V dropout). It shows when ripple breaks through.',
  parts: [
    ...psu35.parts.filter((p) => !['C1', 'C2', 'Ip', 'In', 'Rbl1', 'Rbl2'].includes(p.ref)),
    C('C1', 'vp', '0', '2200u'), C('C2', '0', 'vn', '2200u'),
    {ref: 'Up', type: 'B', nodes: ['vp', 'op'], value: 'i=max(0,min(1.5,20*(min(15,v({vp})-2)-v({op}))))'},
    {ref: 'Un', type: 'B', nodes: ['on', 'vn'], value: 'i=max(0,min(1.5,20*(v({on})-max(-15,v({vn})+2))))'},
    C('C3', 'op', '0', '100u'), C('C4', '0', 'on', '100u'),
    {ref: 'Lp', type: 'B', nodes: ['op', '0'], value: 'i=0'}, {ref: 'Ln', type: 'B', nodes: ['0', 'on'], value: 'i=0'},
  ],
  controls: [{ref: 'load', kind: 'param', label: 'Load current per rail', unit: 'A', min: 0, max: 1, step: 0.01, def: 0.08},
    {ref: 'vac', kind: 'param', label: 'Secondary voltage', unit: 'V AC', min: 10, max: 22, step: 0.5, def: 15},
    {ref: 'hz', kind: 'param', label: 'Mains frequency', unit: 'Hz', min: 50, max: 60, step: 10, def: 50}],
  setup(b) {
    const amp = b.param('vac') * Math.SQRT2, f = b.param('hz'), i = loadAmps(b);
    return {Va: `dc 0 sin(0 ${amp} ${f})`, Vb: `dc 0 sin(0 ${amp} ${f})`, Lp: `i=${i}*tanh(v(n_op))`, Ln: `i=${i}*tanh(-v(n_on))`};
  },
  rails: [{net: 'op', label: '+15 V out'}, {net: 'on', label: '−15 V out'}, {net: 'vp', label: '+ reservoir'}],
  targets: [
    {id: 'ripple', label: 'Ripple on the regulated rail', unit: 'mV', max: 10, claim: '<10', get: async (b) => 1000 * (await supplyRun(b)).ripple},
    {id: 'volts', label: 'Regulated voltage', unit: 'V', min: 14.5, max: 15.5, claim: '15 ± 0.5', get: async (b) => (await supplyRun(b)).low},
  ],
};

/** Start-up transient of a supply; steady values come from the last two mains cycles. */
export async function supplyRun(b) {
  const c = b.circuit, f = b.param('hz'), T = 1 / f;
  const end = 30 * T;
  const d = c.diode.toLowerCase();
  const sources = c.setup(b);
  const r = await b.run(`.tran ${T / 400} ${end} 0 ${T / 400}`, {sources, save: [`@${d}[id]`]});
  const t = r.time;
  const first = Array.from(t).findIndex((x) => x >= end - 2 * T);
  const rails = c.rails.map((rail) => ({...rail, v: r[`v(n_${rail.net})`]}));
  const tail = rails[0].v.slice(first);
  const id = r[`i(@${d}[id])`];
  return {
    t, rails, id, ripple: max(tail) - min(tail) < 1e-6 ? 0 : max(tail) - min(tail), low: min(tail), high: max(tail),
    inrush: max(id), repetitive: max(id.slice(first)), secondary: r[`i(${c.raw.ref.toLowerCase()})`],
  };
}

export const protection = {
  id: 'protect', group: 'Supply and protection', name: 'Speaker turn-on delay and DC protection (new block)',
  about: 'Holds the speaker relay open for a few seconds after power-on and drops it when the amplifier output shows DC. Transistor version of the usual protector; simulated only.',
  parts: [
    V('V12', 'v12', '0', 'dc 0'), V('Vamp', 'amp', '0', 'dc 0'),
    R('Rt', 'v12', 't', '100k'), C('Ct', 't', '0', '47u'),
    {ref: 'Dz', type: 'D', nodes: ['z', 't'], value: 'ZENER5V1'}, R('Rz', 'z', 'bq', '10k'), R('Rpd', 'bq', '0', '47k'),
    Q('Q1', 'coil', 'bq', 'e1', '2N5551'), Q('Q2', 'coil', 'e1', '0', 'BD139'), R('Rbe', 'e1', '0', '10k'),
    R('Rcoil', 'v12', 'cm', '400'), {ref: 'Lcoil', type: 'L', nodes: ['cm', 'coil'], value: '100m'}, D('Dfly', 'coil', 'v12', '1N4148'),
    R('Rs', 'amp', 's', '10k'), C('Cs', 's', '0', '220u'),
    Q('Qpos', 't', 's', '0', '2N5551'), Q('Qneg', 't', '0', 's', '2N5551'),
  ],
  controls: [{ref: 'case', kind: 'select', label: 'Amplifier output', def: 'music',
    options: [['music', 'music: 20 Hz, 28 V peak'], ['dcpos', 'fails to +10 V at 7 s'], ['dcneg', 'fails to −10 V at 7 s']]}],
  setup(b) {
    const k = b.state.select.case ?? 'music';
    const amp = {music: 'dc 0 sin(0 28 20)', dcpos: 'dc 0 pwl(0 0 7 0 7.001 10 14 10)', dcneg: 'dc 0 pwl(0 0 7 0 7.001 -10 14 -10)'}[k];
    return {V12: 'dc 0 pwl(0 0 0.05 12)', Vamp: amp};
  },
  analyses: ['timing', 'probe', 'levels'],
  targets: [
    {id: 'delay', label: 'Turn-on delay', unit: 's', min: 2, max: 6, claim: '2–6', get: async (b) => (await relayRun(b.with({select: {case: 'music'}}))).on},
    {id: 'music', label: 'Relay drop-outs while playing 20 Hz at full level', unit: '', max: 0, claim: '0', get: async (b) => (await relayRun(b.with({select: {case: 'music'}}))).drops},
    {id: 'pos', label: 'Trip time for +10 V DC', unit: 's', max: 1.5, claim: '<1.5', get: async (b) => (await relayRun(b.with({select: {case: 'dcpos'}}))).trip},
    {id: 'neg', label: 'Trip time for −10 V DC', unit: 's', max: 1.5, claim: '<1.5', get: async (b) => (await relayRun(b.with({select: {case: 'dcneg'}}))).trip},
  ],
  tune: ['Rt', 'Ct', 'Rs', 'Cs'],
};

export async function relayRun(b) {
  const r = await b.run('.tran 2m 14 0 2m', {sources: b.circuit.setup(b)});
  const t = r.time, amps = r['i(lcoil)'];
  let on = Infinity, drops = 0, trip = Infinity, state = false;
  for (let i = 0; i < t.length; i++) {
    const now = state ? Math.abs(amps[i]) > 0.012 : Math.abs(amps[i]) > 0.022;  // relay pull-in and drop-out
    if (now && !state && on === Infinity) on = t[i];
    if (!now && state) {
      drops++;
      if (t[i] > 7 && trip === Infinity) trip = t[i] - 7;
    }
    state = now;
  }
  return {t, coil: amps, timer: r['v(n_t)'], sense: r['v(n_s)'], amp: r['v(n_amp)'], on, drops, trip};
}
