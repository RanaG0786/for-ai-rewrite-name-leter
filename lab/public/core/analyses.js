// Every analysis returns {charts, tables, notes}. The page only draws; all numbers are made here,
// so the Node tests exercise exactly what the user sees.
import {node, parseValue, devName, formatValue} from './netlist.js';
import {db, mag, interp, max, min, avg, groupDelayUs, resample, aWeight, integrateNoise, riaaDb, harmonics} from './measure.js';
import {supplyRun, relayRun} from '../circuits/power.js';
import {specSheet} from './specsheet.js';
import {netsOf, where, readNodes, scope} from './probe.js';
import {LIMITS, derate, dissipation, temperatures, sinkNeeded} from './thermal.js';

const A = (a) => Array.from(a);
const line = (name, x, y, extra = {}) => ({name, x: A(x), y: A(y), ...extra});
const chart = (title, xLabel, yLabel, series, extra = {}) => ({title, xLabel, yLabel, series, ...extra});
const freq = (title, yLabel, series, extra = {}) => chart(title, 'Frequency (Hz)', yLabel, series, {xLog: true, xMin: 20, xMax: 20000, ...extra});
const logSpace = (a, b, n) => Array.from({length: n}, (_, i) => a * (b / a) ** (i / (n - 1)));
const fmt = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '—');

const levels = (bench, n = 12) => {
  const c = bench.circuit;
  const nominal = bench.param('level') ?? c.input.rms;
  return logSpace(nominal / 30, nominal * (c.maxDrive ?? 3), n);
};

const uniform = (w, y, cycles = 5, n = 1000) => {
  const end = w.t[w.t.length - 1];
  return resample(w.t, y, end - cycles / w.freq, end, n)[1];
};

export const ANALYSES = {
  probe: {title: 'Probe (meter and scope)', async run(b, {net} = {}) {
    const c = b.circuit, nets = netsOf(c);
    const at = nets.includes(net) ? net : [c.output, c.rails?.[0]?.net, 'coil'].find((n) => nets.includes(n)) ?? nets[0];
    const all = await readNodes(b), r = all[at], s = await scope(b, at);
    const slow = s.kind !== 'signal';
    const charts = [chart(`Scope on ${at}`, 'Time (ms)', 'V', [line(at, s.t, s.v)])];
    const rows = [['Reading', 'Value'], ['Where to put the probe', where(c, at)],
      [slow ? 'Average voltage' : 'DC voltage, no signal', formatValue(r.dc, 'V')],
      [slow ? 'Ripple or change, rms' : 'Signal, rms', formatValue(r.ac, 'V')], ['Signal, peak', formatValue(r.peak, 'V')],
      ['Lowest and highest', `${formatValue(s.lo, 'V')} to ${formatValue(s.hi, 'V')}`]];
    if (!slow) {
      const freqHz = b.param('freq') ?? 1000, level = b.param('level') ?? c.input.rms;
      rows.push(['Level', `${fmt(db(r.ac), 1)} dBV`], ['Gain from the input', `${fmt(db(r.ac / level), 1)} dB`]);
      // The same circuit with this node as its output gives response and spectrum at the test point.
      const here = new b.constructor(b.sim, {...c, output: at}, b.state);
      here.cache = b.cache;
      const a = await here.ac();
      charts.push(freq(`Response from input to ${at}`, 'dB', [line(at, a.f, a.gain)], {xMin: 10, xMax: 100000}));
      const w = await b.tran({freq: freqHz});
      const h = harmonics(w.t, w.raw[`v(${node(at)})`], freqHz);
      if (h.amp[0] > 1e-6) {
        charts.push(chart(`Spectrum at ${at}`, 'Harmonic', 'dB below fundamental', [line(at, h.amp.map((_, i) => i + 1), h.amp.map((x) => db(x / h.amp[0])))], {bars: true, yMin: -160, yMax: 0}));
        rows.push(['THD at this point', `${fmt(h.thd, 4)} %`]);
      }
    }
    return {charts, tables: [{title: `Node ${at}`, rows}], net: at, nets: nets.map((n) => [n, where(c, n)])};
  }},

  levels: {title: 'Signal levels and test points', async run(b) {
    const c = b.circuit, all = await readNodes(b);
    const signal = !!c.input;
    const level = signal ? b.param('level') ?? c.input.rms : 0;
    const charts = [];
    const tables = [{title: signal ? `Test points: DC with no signal; signal with ${formatValue(level, 'V')} rms in at ${formatValue(b.param('freq') ?? 1000, 'Hz')}` : 'Test points, working normally',
      rows: [['Node', 'Find it at', signal ? 'DC' : 'Average', signal ? 'Signal rms' : 'Ripple rms'],
        ...Object.entries(all).map(([n, r]) => [n, where(c, n), formatValue(Math.abs(r.dc) < 5e-4 ? 0 : r.dc, 'V'), formatValue(r.ac < 1e-6 ? 0 : r.ac, 'V')])]}];
    const path = (c.path || []).filter(([, n]) => all[n]);
    if (signal && path.length) {
      charts.push(chart('Level along the signal path', 'Stage', 'dBV', [line('level', path.map((_, i) => i + 1), path.map(([, n]) => db(all[n].ac)), {points: true})]));
      tables.unshift({title: 'Level diagram', rows: [['Stage', 'Point', 'Node', 'Signal rms', 'Level (dBV)', 'Gain from input (dB)'],
        ...path.map(([label, n], i) => [i + 1, label, n, formatValue(all[n].ac, 'V'), fmt(db(all[n].ac), 1), fmt(db(all[n].ac / level), 1)])]});
    }
    return {charts, tables};
  }},

  response: {title: 'Frequency response', async run(b) {
    const a = await b.ac();
    return {charts: [
      freq('Gain', 'dB', [line('out / in', a.f, a.gain)]),
      freq('Phase', 'degrees', [line('phase', a.f, a.phase)]),
      freq('Group delay', 'µs', [line('delay', a.f, groupDelayUs(a.f, a.phase))]),
    ], tables: [{title: 'Spot values', rows: [['Frequency', 'Gain (dB)', 'Against 1 kHz (dB)', 'Phase (°)'],
      ...[20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].map((f) => [f, fmt(interp(a.f, a.gain, f)),
        fmt(interp(a.f, a.gain, f) - interp(a.f, a.gain, 1000)), fmt(interp(a.f, a.phase, f), 1)])]}]};
  }},

  stability: {title: 'Stability (loop gain)', async run(b) {
    const loads = [['resistor only', 0], ['+ 100 nF', 1e-7], ['+ 2.2 µF', 2.2e-6]];
    const res = [];
    for (const [name, cap] of loads) res.push({name, ...(await b.loopGain(cap))});
    return {charts: [
      chart('Loop gain', 'Frequency (Hz)', 'dB', res.map((r) => line(r.name, r.f, r.gain)), {xLog: true, hLines: [{y: 0, label: '0 dB'}]}),
      chart('Loop phase', 'Frequency (Hz)', 'degrees', res.map((r) => line(r.name, r.f, r.phase)), {xLog: true, hLines: [{y: -180, label: '−180°'}]}),
    ], tables: [{title: 'Margins', rows: [['Load', 'Crossover', 'Phase margin', 'Gain margin'],
      ...res.map((r) => [r.name, r.crossover ? formatValue(r.crossover, 'Hz') : '—', r.pm === null ? '—' : `${fmt(r.pm, 0)}°`, r.gm === null ? '—' : `${fmt(r.gm, 1)} dB`])]}],
    notes: ['Phase margin of 60° or more and gain margin of 10 dB or more are the usual aims. A negative figure means the amplifier would oscillate. Real transistors and wiring add delay that these models do not have, so keep extra margin.']};
  }},

  specsheet: {title: 'Spec sheet', run: specSheet},

  controls: {title: 'Control curves', async run(b) {
    const charts = [];
    for (const k of b.circuit.controls.filter((c) => c.kind === 'pot')) {
      const series = [];
      for (const x of k.ref === 'VR3' ? [0.05, 0.15, 0.3, 0.5, 0.87, 1] : [0, 0.25, 0.5, 0.75, 1]) {
        const a = await b.with({pos: {[k.ref]: x}}).ac();
        series.push(line(`${Math.round(x * 100)} %`, a.f, a.gain));
      }
      charts.push(freq(`${k.label} control`, 'dB', series));
    }
    if (b.circuit.controls.some((c) => c.ref === 'SW1')) {
      const series = [];
      for (const x of [0.1, 0.25, 0.5]) {
        for (const on of [false, true]) {
          const a = await b.with({pos: {VR3: x}, sw: {SW1: on}}).ac();
          series.push(line(`${x * 100} % ${on ? 'loudness' : 'normal'}`, a.f, a.gain, {dash: !on}));
        }
      }
      charts.push(freq('Loudness off (dashed) and on', 'dB', series));
      const law = [0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.87, 0.95, 1];
      const y = [];
      for (const x of law) y.push(await b.with({pos: {VR3: x}, sw: {SW1: false}}).gain(1000));
      charts.push(chart('Volume law at 1 kHz', 'Knob (%)', 'dB', [
        line('simulated', law.map((x) => x * 100), y, {points: true}),
        line('datasheet', [15, 50, 87, 100], [-15.7, -8.3, 0, 5.8], {points: true, noLine: true})]));
    }
    return {charts};
  }},

  riaa: {title: 'RIAA accuracy', async run(b) {
    const a = await b.ac();
    const ref = interp(a.f, a.gain, 1000);
    const rel = A(a.gain).map((g) => g - ref);
    return {charts: [
      freq('Response against the ideal RIAA curve', 'dB (1 kHz = 0)', [line('circuit', a.f, rel), line('ideal RIAA', a.f, A(a.f).map(riaaDb), {dash: true})]),
      freq('Error', 'dB', [line('circuit − ideal', a.f, rel.map((g, i) => g - riaaDb(a.f[i])))], {hLines: [{y: 0.5, label: '+0.5'}, {y: -0.5, label: '−0.5'}]}),
    ]};
  }},

  waves: {title: 'Waveforms', async run(b) {
    const w = await b.tran({});
    const ms = A(w.t).map((t) => t * 1000);
    const charts = [chart('Input and output voltage', 'Time (ms)', 'V', [line('input', ms, w.vin), line('output', ms, w.vout)]),
      chart('Transfer curve (output against input)', 'Input (V)', 'Output (V)', [line('out vs in', w.vin, w.vout)], {xy: true})];
    const load = b.loadOhms();
    if (load && load < 100) {
      const i = A(w.vout).map((v) => v / load);
      charts.push(chart('Load current', 'Time (ms)', 'A', [line('current', ms, i)]));
      charts.push(chart('Power in the load', 'Time (ms)', 'W', [line('instantaneous', ms, i.map((x, k) => x * w.vout[k])),
        line('average', [ms[0], ms.at(-1)], Array(2).fill(avg(uniform(w, Float64Array.from(i, (x, k) => x * w.vout[k])))), {dash: true})]));
    }
    const supplies = Object.entries(w.supplies);
    if (supplies.length) charts.push(chart('Supply current', 'Time (ms)', 'A', supplies.map(([name, s]) => line(name, ms, s.current))));
    for (const f of [100, 1000, 10000]) {
      const q = await b.tran({square: true, freq: f, cycles: 3, points: 500});
      charts.push(chart(`${formatValue(f, 'Hz')} square wave`, 'Time (ms)', 'V',
        [line('output', A(q.t).map((t) => t * 1000), q.vout)]));
    }
    return {charts};
  }},

  spectrum: {title: 'Spectrum and THD', async run(b) {
    const d = await b.drive(b.param('level') ?? b.circuit.input.rms, b.param('freq') ?? 1000);
    const rel = d.amp.map((a) => db(a / d.amp[0]));
    const fs = [40, 100, 1000, 5000, 10000, 20000];
    const byFreq = [];
    for (const f of fs) byFreq.push((await b.drive(d.vin, f)).thd);
    return {charts: [
      chart('Harmonics of the output', 'Harmonic', 'dB below fundamental', [line('level', d.amp.map((_, i) => i + 1), rel)], {bars: true, yMin: -160, yMax: 0}),
      freq('THD against frequency', '%', [line('THD', fs, byFreq, {points: true})]),
    ], tables: [{title: 'At the set level', rows: [['Quantity', 'Value'], ['Input', `${formatValue(d.vin, 'V')} rms`],
      ['Output', `${fmt(d.vrms, 3)} V rms, ${fmt(d.vpk, 3)} V peak`], ['Gain', `${fmt(d.gain)} dB`], ['THD (harmonics 2–10)', `${fmt(d.thd, 4)} %`],
      ...(d.pout !== undefined ? [['Load current', `${formatValue(d.irms, 'A')} rms`], ['Output power', formatValue(d.pout, 'W')]] : [])]}],
    notes: ['THD comes from simple device models. Op-amps here add no distortion of their own. Treat it as a comparison figure, not a specification.']};
  }},

  level: {title: 'Level sweep (in → out)', async run(b) {
    const rows = [];
    for (const v of levels(b)) rows.push(await b.drive(v, b.param('freq') ?? 1000));
    const vin = rows.map((r) => r.vin);
    return {charts: [
      chart('Output voltage against input voltage', 'Input (V rms)', 'Output (V rms)', [line('output', vin, rows.map((r) => r.vrms), {points: true})], {xLog: true, yLog: true}),
      chart('Gain against input level', 'Input (V rms)', 'dB', [line('gain', vin, rows.map((r) => r.gain), {points: true})], {xLog: true}),
      chart('THD against output voltage', 'Output (V rms)', '%', [line('THD', rows.map((r) => r.vrms), rows.map((r) => Math.max(r.thd, 1e-5)), {points: true})], {xLog: true, yLog: true}),
    ], tables: [{title: 'Readings', rows: [['In (V rms)', 'Out (V rms)', 'Out (V peak)', 'Gain (dB)', 'THD (%)'],
      ...rows.map((r) => [fmt(r.vin, 4), fmt(r.vrms, 4), fmt(r.vpk, 3), fmt(r.gain), fmt(r.thd, 4)])]}]};
  }},

  power: {title: 'Power, current, efficiency', async run(b) {
    const rows = [];
    for (const v of levels(b)) rows.push(await b.drive(v, b.param('freq') ?? 1000));
    const p = rows.map((r) => r.pout);
    return {charts: [
      chart('THD against output power', 'Output power (W)', '%', [line('THD', p, rows.map((r) => Math.max(r.thd, 1e-5)), {points: true})], {xLog: true, yLog: true}),
      chart('Where the power goes', 'Output power (W)', 'W', [line('from supply', p, rows.map((r) => r.pin), {points: true}),
        line('to load', p, p, {points: true}), line('heat', p, rows.map((r) => r.heat), {points: true})]),
      chart('Efficiency', 'Output power (W)', '%', [line('efficiency', p, rows.map((r) => r.efficiency), {points: true})]),
      chart('Load voltage and current', 'Output power (W)', 'V rms / A rms', [line('volts', p, rows.map((r) => r.vrms), {points: true}), line('amps', p, rows.map((r) => r.irms), {points: true})]),
    ], tables: [{title: 'Readings', rows: [['In (V)', 'Out (V)', 'Out (A)', 'Out (W)', 'Supply (W)', 'Heat (W)', 'Eff. (%)', 'THD (%)'],
      ...rows.map((r) => [fmt(r.vin, 3), fmt(r.vrms), fmt(r.irms, 3), fmt(r.pout, 3), fmt(r.pin), fmt(r.heat), fmt(r.efficiency, 1), fmt(r.thd, 3)])]}]};
  }},

  noise: {title: 'Noise', async run(b) {
    const n = await b.noise();
    const cum = A(n.f).map((f, i) => Math.sqrt(A(n.f).slice(1, i + 1).reduce((s, x, k) => s + ((n.density[k] ** 2 + n.density[k + 1] ** 2) / 2) * (x - n.f[k]), 0)));
    const gain = 10 ** ((await b.gain(1000)) / 20);
    const vout = gain * (b.param('level') ?? b.circuit.input.rms);
    return {charts: [
      freq('Output noise density', 'nV/√Hz', [line('noise', n.f, A(n.density).map((x) => x * 1e9))], {yMin: 0}),
      freq('Noise added up from 10 Hz', 'µV rms', [line('total', n.f, cum.map((x) => x * 1e6))]),
    ], tables: [{title: '20 Hz to 20 kHz', rows: [['Quantity', 'Value'], ['Noise, flat', formatValue(n.flat, 'V')], ['Noise, A-weighted', formatValue(n.weighted, 'V')],
      ['Reference output', `${fmt(vout, 3)} V rms`], ['SNR flat', `${fmt(db(vout / n.flat), 1)} dB`], ['SNR A-weighted', `${fmt(db(vout / n.weighted), 1)} dB`]]}],
    notes: ['Resistor and transistor noise plus a 5 nV/√Hz op-amp voltage noise. Op-amp current noise, hum and layout pickup are not included.']};
  }},

  impedance: {title: 'Input and output impedance', async run(b) {
    const zi = await b.inputImpedance(), zo = await b.outputImpedance();
    const charts = [freq('Input impedance', 'kΩ', [line('Zin', zi.f, A(zi.z).map((z) => z / 1000))], {yMin: 0}),
      freq('Output impedance', 'Ω', [line('Zout', zo.f, zo.z)], {yLog: true})];
    const load = b.loadOhms();
    if (load && load < 100) charts.push(freq('Damping factor', 'load / Zout', [line('damping', zo.f, A(zo.z).map((z) => load / z))], {yLog: true}));
    return {charts};
  }},

  thermal: {title: 'Heat and heatsink', async run(b) {
    const rsa = b.param('rsa'), ambient = b.param('ambient');
    const rows = [];
    for (const v of levels(b)) rows.push({v, ...(await dissipation(b, v))});
    const t = rows.map((r) => temperatures(r, rsa, ambient));
    const p = rows.map((r) => r.pout);
    const worst = t.reduce((m, x, i) => (x.total > t[m].total ? i : m), 0);
    const w = t[worst];
    return {charts: [
      chart('Temperature against output power', 'Output power (W)', '°C', [line('junction of the hottest transistor', p, t.map((x) => x.tj), {points: true}),
        line('its case', p, t.map((x) => x.tc), {points: true}), line('heatsink', p, t.map((x) => x.sink), {points: true})], {hLines: [{y: LIMITS.tjMax, label: 'junction limit'}, {y: 70, label: 'heatsink 70 °C'}]}),
      chart('Heat in the output transistors', 'Output power (W)', 'W', [line('one channel, total', p, t.map((x) => x.total), {points: true}), line('hottest one', p, t.map((x) => x.hottest), {points: true})]),
    ], tables: [{title: `Worst steady sine: ${fmt(p[worst], 1)} W out, ${fmt(ambient, 0)} °C room, ${fmt(rsa, 2)} °C/W heatsink`, rows: [['Quantity', 'Value'],
      ['Heat from both transistors', `${fmt(w.total, 1)} W`], ['Heatsink', `${fmt(w.sink, 0)} °C`], ['Junction', `${fmt(w.tj, 0)} °C (limit ${LIMITS.tjMax})`],
      ['Heatsink needed for 70 °C, one channel', `${fmt(sinkNeeded(w.total, ambient, 70), 2)} °C/W or lower`],
      ['Heatsink needed for 70 °C, two channels on one', `${fmt(sinkNeeded(2 * w.total, ambient, 70), 2)} °C/W or lower`],
      ['Power limit left at this case temperature', `${fmt(100 * derate(w.tc), 0)} % of ${LIMITS.pmax} W`]]}],
    notes: ['A steady sine tone is the test case; music averages far less. Points above the rated power are the amplifier clipping, where the transistors run cooler than at mid power. 0.833 °C/W junction to case comes from the 2SC5200 datasheet (2SA1943 assumed equal), 0.5 °C/W is an assumed insulator. No warm-up time, no hot spots, no reactive load.']};
  }},

  soa: {title: 'Safe operating area', async run(b) {
    const c = b.circuit, {refs, limits} = c.soa;
    const parts = refs.map((r) => c.parts.find((p) => p.ref === r));
    const save = parts.map((p) => `@${devName(p).toLowerCase()}[ic]`);
    const series = [], rows = [['Transistor', 'Peak V (CE)', 'Peak current', 'Peak power', 'Average power']];
    const w = await b.tran({rms: (b.param('level') ?? c.input.rms) * 1.4, save});
    for (const p of parts) {
      const volt = (net) => (net === '0' ? new Float64Array(w.t.length) : w.raw[`v(${node(net)})`]);
      const vc = volt(p.nodes[0]), ve = volt(p.nodes[2]);
      const vce = Float64Array.from(vc, (v, i) => Math.abs(v - ve[i]));
      const ic = Float64Array.from(w.raw[`i(@${devName(p).toLowerCase()}[ic])`], Math.abs);
      const power = Float64Array.from(vce, (v, i) => v * ic[i]);
      series.push(line(p.ref, vce, ic.map((x) => Math.max(x, 1e-3))));
      rows.push([p.ref, `${fmt(max(vce), 1)} V`, formatValue(max(ic), 'A'), formatValue(max(power), 'W'), formatValue(avg(uniform(w, power)), 'W')]);
    }
    // A loudspeaker is not a resistor: the same impedance at 45° puts current where the voltage is high.
    const ohms = b.loadOhms();
    const reactive = c.parts.map((p) => (p.ref === c.load ? {...p, value: ohms * Math.SQRT1_2, nodes: [p.nodes[0], 'react']} : p));
    reactive.push({ref: 'Lload', type: 'L', nodes: ['react', '0'], value: (ohms * Math.SQRT1_2) / (2 * Math.PI * (b.param('freq') ?? 1000))});
    const there = new b.constructor(b.sim, {...c, parts: reactive}, b.state);
    there.cache = b.cache;
    const x = await there.tran({rms: (b.param('level') ?? c.input.rms) * 1.4, save});
    const q = parts[0], net = (n) => (node(n) === '0' ? new Float64Array(x.t.length) : x.raw[`v(${node(n)})`]);
    const up = net(q.nodes[0]), down = net(q.nodes[2]);
    series.push(line(`${q.ref}, ${fmt(ohms, 0)} Ω at 45°`, Float64Array.from(up, (v, i) => Math.abs(v - down[i])), Float64Array.from(x.raw[`i(@${devName(q).toLowerCase()}[ic])`], (i) => Math.max(Math.abs(i), 1e-3))));
    const heat = temperatures(await dissipation(b, (b.param('level') ?? c.input.rms) * 1.4), b.param('rsa') ?? 1, b.param('ambient') ?? 25);
    const v = logSpace(3, limits.vmax, 60);
    const limit = (share) => v.map((volts) => Math.min(limits.imax, (share * limits.pmax) / volts));
    series.push(line(`${limits.pmax} W and ${limits.imax} A at 25 °C case`, v, limit(1), {dash: true}),
      line(`the same, case at ${fmt(heat.tc, 0)} °C`, v, limit(derate(heat.tc)), {dash: true}));
    return {charts: [chart('Current against voltage over the signal cycle', 'Collector–emitter (V)', 'Collector current (A)', series, {xy: true, yLog: true})],
      tables: [{title: 'Peaks, at 1.4 × the set level into a resistor', rows}],
      notes: ['The limit lines are the flat power and current limits, cold and at the simulated case temperature. The datasheet second-breakdown limit at high voltage is not included and is lower.']};
  }},

  dc: {title: 'DC voltages, currents, power', async run(b) {
    const op = await b.op();
    const show = (v, u) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : formatValue(Math.abs(v) < 1e-12 ? 0 : v, u));
    return {charts: [], tables: [
      {title: 'Every part, no signal (transistor: V is collector–emitter, I is collector)', rows: [['Part', 'Type', 'Voltage', 'Current', 'Power'],
        ...op.rows.map((r) => [r.ref, r.type, show(r.v, 'V'), show(r.i, 'A'), show(r.p, 'W')])]},
      {title: 'Node voltages', rows: [['Node', 'Volts'], ...Object.entries(op.nodes).map(([n, v]) => [n, fmt(v, 4)])]},
    ]};
  }},

  temperature: {title: 'Temperature', async run(b) {
    const temps = [0, 10, 25, 40, 55, 70, 85];
    const c = b.circuit, q = c.soa?.refs ?? [];
    const current = q.map(() => []), offset = [];
    for (const t of temps) {
      const op = await b.with({temp: t}).op();
      q.forEach((ref, i) => current[i].push(1000 * Math.abs(op.rows.find((r) => r.ref === ref)?.i ?? NaN)));
      offset.push(1000 * op.nodes[c.output]);
    }
    const charts = [chart('Idle current of the output transistors', 'Temperature (°C)', 'mA', q.map((ref, i) => line(ref, temps, current[i], {points: true})))];
    if (Number.isFinite(offset[0])) charts.push(chart('DC voltage at the output', 'Temperature (°C)', 'mV', [line('offset', temps, offset, {points: true})]));
    return {charts, notes: ['All parts are at the same temperature. On a real heatsink the sensor lags the output transistors.']};
  }},

  tolerance: {title: 'Tolerance (Monte Carlo)', async run(b) {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    const tol = {R: 0.01, C: 0.05, POT: 0.2};
    const nominal = await b.ac();
    const runs = [];
    for (let k = 0; k < 60; k++) {
      const values = {};
      for (const p of b.circuit.parts) {
        if (!tol[p.type] || p.ref === b.circuit.load) continue;
        values[p.ref] = parseValue(b.state.values[p.ref] ?? p.value) * (1 + rand() * tol[p.type]);
      }
      runs.push((await b.with({values}).ac()).gain);
    }
    const lo = A(nominal.f).map((_, i) => Math.min(...runs.map((r) => r[i])));
    const hi = A(nominal.f).map((_, i) => Math.max(...runs.map((r) => r[i])));
    const at1k = runs.map((r) => interp(nominal.f, r, 1000)).sort((x, y) => x - y);
    const bins = 12, a = at1k[0], w = (at1k.at(-1) - a) / bins || 1;
    const count = Array.from({length: bins}, (_, i) => at1k.filter((x) => Math.min(bins - 1, Math.floor((x - a) / w)) === i).length);
    return {charts: [
      freq('Spread of 60 builds', 'dB', [line('highest', nominal.f, hi), line('nominal', nominal.f, nominal.gain), line('lowest', nominal.f, lo)]),
      chart('Gain at 1 kHz over the builds', 'dB', 'Builds', [line('count', count.map((_, i) => a + (i + 0.5) * w), count)], {bars: true, yMin: 0}),
    ], notes: ['Resistors ±1 %, capacitors ±5 %, pot tracks ±20 %. Fixed random seed, so the same settings give the same picture.']};
  }},

  sweep: {title: 'Sweep one part', async run(b, {ref} = {}) {
    const c = b.circuit;
    const part = c.parts.find((p) => p.ref === ref) ?? c.parts.find((p) => c.tune?.includes(p.ref)) ?? c.parts.find((p) => p.type === 'R');
    const base = parseValue(b.state.values[part.ref] ?? part.value);
    const series = [], values = logSpace(base / 4, base * 4, 7);
    const gains = [];
    for (const v of values) {
      const a = await b.with({values: {[part.ref]: v}}).ac();
      series.push(line(formatValue(v), a.f, a.gain));
      gains.push([interp(a.f, a.gain, 50), interp(a.f, a.gain, 1000), interp(a.f, a.gain, 10000)]);
    }
    return {charts: [freq(`Response while ${part.ref} changes`, 'dB', series),
      chart(`Gain against ${part.ref}`, `${part.ref} value`, 'dB', ['50 Hz', '1 kHz', '10 kHz'].map((n, i) => line(n, values, gains.map((g) => g[i]), {points: true})), {xLog: true})]};
  }},

  supply: {title: 'Ripple, inrush, load', async run(b) {
    const s = await supplyRun(b);
    const ms = A(s.t).map((t) => t * 1000), end = ms.at(-1), span = 3000 / b.param('hz');
    const from = ms.findIndex((t) => t >= end - span);
    const loads = Array.from({length: 7}, (_, i) => (b.circuit.controls[0].max * i) / 6);
    const sweep = [];
    for (const load of loads) sweep.push(await supplyRun(b.with({params: {load}})));
    return {charts: [
      chart('Voltages from switch-on', 'Time (ms)', 'V', s.rails.map((r) => line(r.label, ms, r.v))),
      chart('Ripple, last three mains cycles', 'Time (ms)', 'V', [line(s.rails[0].label, ms.slice(from), s.rails[0].v.slice(from))]),
      chart('Current in one diode from switch-on', 'Time (ms)', 'A', [line('diode', ms, s.id)]),
      chart('Voltage against load current', 'Load per rail (A)', 'V', [line('lowest', loads, sweep.map((r) => r.low), {points: true}), line('highest', loads, sweep.map((r) => r.high), {points: true})]),
      chart('Ripple against load current', 'Load per rail (A)', 'V peak to peak', [line('ripple', loads, sweep.map((r) => r.ripple), {points: true})]),
    ], tables: [{title: 'At the set load', rows: [['Quantity', 'Value'], ['Lowest voltage', formatValue(s.low, 'V')], ['Ripple', formatValue(s.ripple, 'V')],
      ['First inrush peak', formatValue(s.inrush, 'A')], ['Repeating diode peak', formatValue(s.repetitive, 'A')]]}],
    notes: ['No mains fuse, soft start or transformer inductance is modelled, so inrush is a rough figure.']};
  }},

  timing: {title: 'Relay timing', async run(b) {
    const r = await relayRun(b);
    const t = A(r.t), pick = A;
    return {charts: [
      chart('Amplifier output and the filtered sense voltage', 'Time (s)', 'V', [line('amplifier output', t, pick(r.amp)), line('sense node', t, pick(r.sense))]),
      chart('Timer capacitor', 'Time (s)', 'V', [line('timer', t, pick(r.timer))]),
      chart('Relay coil current', 'Time (s)', 'mA', [line('coil', t, pick(r.coil).map((x) => x * 1000))], {hLines: [{y: 22, label: 'pull-in (assumed)'}]}),
    ], tables: [{title: 'Result', rows: [['Event', 'Time'], ['Relay closes', Number.isFinite(r.on) ? `${fmt(r.on)} s` : 'never'],
      ['Opens after a DC fault', Number.isFinite(r.trip) ? `${fmt(r.trip)} s` : 'no fault or no trip']]}]};
  }},
};

export {aWeight, integrateNoise, harmonics, mag, min};
