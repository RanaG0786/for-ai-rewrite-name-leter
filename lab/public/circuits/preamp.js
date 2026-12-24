// V-SHUNT preamp (from the text2circuit specs) and a RIAA phono stage.
import {partsFromSpec} from '../core/netlist.js';
import {interp, max, min} from '../core/bench.js';
import {riaaDb} from '../core/measure.js';

const relative = async (bench, patch, f) => {
  const unity = bench.with({pos: {VR1: 0.5, VR2: 0.5, VR3: 0.87}, sw: {SW1: false}});
  return (await unity.with(patch).gain(f)) - (await unity.gain(f));
};
const at = (patch) => (b) => b.with({pos: {VR1: 0.5, VR2: 0.5, VR3: 0.87}, sw: {SW1: false}}).with(patch);
const flatness = async (b) => {
  const a = await at({})(b).ac();
  const ref = interp(a.f, a.gain, 1000);
  const dev = Array.from(a.f).flatMap((f, i) => (f >= 20 && f <= 20000 ? [a.gain[i] - ref] : []));
  return Math.max(max(dev), -min(dev));
};
const loud = (f) => async (b) => {
  const on = await at({pos: {VR3: 0.15}, sw: {SW1: true}})(b).gain(f);
  return on - (await at({pos: {VR3: 0.15}})(b).gain(f));
};

/** Datasheet claims from uploads/V-SHUNT-ULTIMATE-FINAL-DATASHEET.md. */
export const VSHUNT_TARGETS = [
  {id: 'gmax', label: 'Maximum gain', unit: 'dB', min: 5.3, max: 6.3, claim: '+5.8', get: (b) => at({pos: {VR3: 1}})(b).gain(1000)},
  {id: 'unity', label: 'Gain at 87 % volume', unit: 'dB', min: -0.5, max: 0.5, claim: '0', get: (b) => at({})(b).gain(1000)},
  {id: 'flat', label: 'Deviation 20 Hz–20 kHz, tones centred', unit: 'dB', max: 0.2, claim: '±0.2', get: flatness},
  {id: 'bassUp', label: 'Bass boost at 50 Hz', unit: 'dB', min: 8.5, max: 10.5, claim: '+9.5', get: (b) => relative(b, {pos: {VR1: 1}}, 50)},
  {id: 'bassDn', label: 'Bass cut at 50 Hz', unit: 'dB', min: -10.5, max: -8.5, claim: '−9.5', get: (b) => relative(b, {pos: {VR1: 0}}, 50)},
  {id: 'trebUp', label: 'Treble boost at 10 kHz', unit: 'dB', min: 8, max: 10, claim: '+9', get: (b) => relative(b, {pos: {VR2: 1}}, 10000)},
  {id: 'trebDn', label: 'Treble cut at 10 kHz', unit: 'dB', min: -10, max: -8, claim: '−9', get: (b) => relative(b, {pos: {VR2: 0}}, 10000)},
  {id: 'mid', label: '1 kHz change, both tones at maximum', unit: 'dB', min: -0.5, max: 0.5, claim: '<0.5', get: (b) => relative(b, {pos: {VR1: 1, VR2: 1}}, 1000)},
  {id: 'v15', label: 'Volume at 15 %', unit: 'dB', min: -16.7, max: -14.7, claim: '−15.7', get: (b) => at({pos: {VR3: 0.15}})(b).gain(1000)},
  {id: 'v50', label: 'Volume at 50 %', unit: 'dB', min: -9.3, max: -7.3, claim: '−8.3', get: (b) => at({pos: {VR3: 0.5}})(b).gain(1000)},
  {id: 'l50', label: 'Loudness at 15 %, 50 Hz', unit: 'dB', min: 5, max: 9, claim: '+6…+8', get: loud(50)},
  {id: 'l100', label: 'Loudness at 15 %, 100 Hz', unit: 'dB', min: 5, max: 8, claim: '+6…+7', get: loud(100)},
  {id: 'l1k', label: 'Loudness at 15 %, 1 kHz', unit: 'dB', min: 3, max: 6, claim: '+4…+5', get: loud(1000)},
  {id: 'l10k', label: 'Loudness at 15 %, 10 kHz', unit: 'dB', min: 4, max: 9, claim: '+5…+8', get: loud(10000)},
  {id: 'lfade', label: 'Loudness change at 87 % volume', unit: 'dB', max: 1, claim: '<1', get: async (b) => {
    let worst = 0;
    for (const f of [50, 100, 1000, 10000]) worst = Math.max(worst, Math.abs((await at({sw: {SW1: true}})(b).gain(f)) - (await at({})(b).gain(f))));
    return worst;
  }},
  {id: 'zout', label: 'Output impedance at 1 kHz', unit: 'Ω', min: 90, max: 110, claim: '100', get: async (b) => {
    const z = await at({})(b).outputImpedance();
    return interp(z.f, z.z, 1000);
  }},
  {id: 'zin', label: 'Input impedance at 1 kHz', unit: 'kΩ', min: 44, max: 50, claim: '47', get: async (b) => {
    const z = await at({})(b).inputImpedance();
    return interp(z.f, z.z, 1000) / 1000;
  }},
  {id: 'snr', label: 'A-weighted SNR, 1 V out, unity', unit: 'dB', min: 110, claim: '>110', get: async (b) => {
    const n = await at({})(b).noise();
    return -20 * Math.log10(n.weighted);
  }},
];

export function vshunt(spec, {id, name, about, values = {}}) {
  const parts = partsFromSpec(spec).map((p) => (p.ref in values ? {...p, value: values[p.ref]} : p));
  parts.push({ref: 'Vin', type: 'V', nodes: ['L_IN', '0'], value: 'dc 0 ac 1'});
  parts.push({ref: 'Rload', type: 'R', nodes: ['L_OUT', '0'], value: 100e3});
  return {
    id, name, about, group: 'Preamp', parts, input: {source: 'Vin', node: 'L_IN', rms: 0.1}, output: 'L_OUT', load: 'Rload',
    swing: 13, settle: 0.02,
    path: [['Input', 'L_IN'], ['After buffer', 'NODE_A'], ['After tone stage', 'NODE_B'], ['Volume wiper', 'VOL_WIPER'], ['Output', 'L_OUT']],
    controls: [
      {ref: 'VR1', kind: 'pot', label: 'Bass', def: 0.5}, {ref: 'VR2', kind: 'pot', label: 'Treble', def: 0.5},
      {ref: 'VR3', kind: 'pot', label: 'Volume', def: 0.87}, {ref: 'SW1', kind: 'sw', label: 'Loudness', def: false},
    ],
    curves: {ref: 'VR1', also: ['VR2', 'VR3']},
    analyses: ['response', 'probe', 'levels', 'specsheet', 'controls', 'waves', 'spectrum', 'level', 'noise', 'impedance', 'dc', 'tolerance', 'sweep'],
    targets: VSHUNT_TARGETS,
    tune: ['R1', 'R2', 'Cb', 'Ct1', 'Ct2', 'Rs_b1', 'Rs_b2', 'Rs_t1', 'Rs_t2'],
    ties: [['R1', 'R2'], ['Ct1', 'Ct2'], ['Rs_b1', 'Rs_b2'], ['Rs_t1', 'Rs_t2']],
  };
}

const riaaError = async (b) => {
  const a = await b.ac();
  const ref = interp(a.f, a.gain, 1000);
  let worst = 0;
  a.f.forEach((f, i) => { if (f >= 20 && f <= 20000) worst = Math.max(worst, Math.abs(a.gain[i] - ref - riaaDb(f))); });
  return worst;
};

export const riaa = {
  id: 'riaa', group: 'Preamp', name: 'RIAA phono stage (new block)',
  about: 'Turntable input that the project does not have yet. One op-amp, feedback network shaped to the RIAA curve. Simulated only.',
  parts: [
    {ref: 'Vin', type: 'V', nodes: ['src', '0'], value: 'dc 0 ac 1'},
    {ref: 'Cin', type: 'C', nodes: ['src', 'inp'], value: '1u'},
    {ref: 'Rin', type: 'R', nodes: ['inp', '0'], value: '47k'},
    {ref: 'U1', type: 'OPAMP', nodes: ['inp', 'inn', 'o'], value: 'NE5532'},
    {ref: 'R1', type: 'R', nodes: ['o', 'mid'], value: '110k'},
    {ref: 'C1', type: 'C', nodes: ['o', 'mid'], value: '27n'},
    {ref: 'R2', type: 'R', nodes: ['mid', 'inn'], value: '9.1k'},
    {ref: 'C2', type: 'C', nodes: ['mid', 'inn'], value: '8.2n'},
    {ref: 'Rg', type: 'R', nodes: ['inn', 'g'], value: '200'},
    {ref: 'Cg', type: 'C', nodes: ['g', '0'], value: '220u'},
    {ref: 'Co', type: 'C', nodes: ['o', 'o2'], value: '4.7u'},
    {ref: 'Ro', type: 'R', nodes: ['o2', 'out'], value: '100'},
    {ref: 'Rload', type: 'R', nodes: ['out', '0'], value: '47k'},
  ],
  path: [['Input', 'src'], ['Op-amp input', 'inp'], ['Op-amp output', 'o'], ['Output', 'out']],
  input: {source: 'Vin', node: 'src', rms: 0.005}, output: 'out', load: 'Rload', swing: 13, settle: 0.1,
  analyses: ['response', 'probe', 'levels', 'specsheet', 'riaa', 'waves', 'spectrum', 'level', 'noise', 'impedance', 'dc', 'tolerance', 'sweep'],
  targets: [
    {id: 'riaa', label: 'Largest error from the RIAA curve, 20 Hz–20 kHz', unit: 'dB', max: 0.5, claim: '±0.5', get: riaaError},
    {id: 'gain', label: 'Gain at 1 kHz', unit: 'dB', min: 34, max: 40, claim: '34–40', get: (b) => b.gain(1000)},
    {id: 'snr', label: 'A-weighted SNR at 5 mV input', unit: 'dB', min: 70, claim: '>70', get: async (b) => {
      const n = await b.noise();
      return 20 * Math.log10(0.005 * 10 ** ((await b.gain(1000)) / 20) / n.weighted);
    }},
  ],
  tune: ['R1', 'R2', 'C1', 'C2', 'Rg'],
};
