// The measurements amplifier service manuals list under "Specifications" (Sony, Yamaha and others),
// made on the simulated circuit. Each one says how it was taken so it can be repeated on a bench.
import {formatValue, devName} from './netlist.js';
import {db, interp, max, resample, rms, riaaDb} from './measure.js';

const A = (a) => Array.from(a);
const fmt = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '—');

/** Amplitude of one frequency over a window that holds a whole number of its cycles. */
export function tone(v, window, f) {
  let s = 0, c = 0;
  for (let i = 0; i < v.length; i++) {
    const ph = 2 * Math.PI * f * window * i / v.length;
    s += v[i] * Math.sin(ph);
    c += v[i] * Math.cos(ph);
  }
  return 2 * Math.hypot(s, c) / v.length;
}

/** Two sines at once. Returns the output and the amplitude finder for it. */
async function twoTone(b, f1, a1, f2, a2, window) {
  const c = b.circuit, step = 1 / (f2 * 40);
  const t0 = Math.max(c.settle ?? 0.02, window), t1 = t0 + window;
  const expr = `${a1}*sin(${2 * Math.PI * f1}*time)+${a2}*sin(${2 * Math.PI * f2}*time)`;
  const r = await b.run(`.tran ${step} ${t1} ${t0} ${step}`, {sources: {[c.input.source]: {expr}}});
  const t = Float64Array.from(r.time, (x) => x - r.time[0]);
  const n = 8192;
  const v = resample(t, r[`v(${b.out})`], 0, window, n)[1];
  const mean = v.reduce((s, x) => s + x, 0) / n;
  return (f) => tone(v.map((x) => x - mean), window, f);
}

/** DIN-style intermodulation: 250 Hz and 8 kHz mixed 4 : 1, sidebands around 8 kHz. */
export async function imdDin(b, vrms) {
  const peak = vrms * Math.SQRT2;
  const at = await twoTone(b, 250, peak * 0.8, 8000, peak * 0.2, 0.02);
  const side = [1, 2].map((k) => Math.hypot(at(8000 - k * 250), at(8000 + k * 250)));
  return 100 * Math.hypot(...side) / at(8000);
}

/** CCIF intermodulation: 19 and 20 kHz equal, look at the 1 kHz difference tone. */
export async function imdCcif(b, vrms) {
  const peak = vrms * Math.SQRT2 / 2;
  const at = await twoTone(b, 19000, peak, 20000, peak, 0.005);
  return 100 * at(1000) / (at(19000) + at(20000));
}

/** Input level (V rms) at which THD reaches `limit` percent. null if it never does. */
export async function levelAtThd(b, limit, hi, freq = 1000) {
  let lo = hi / 100, top = hi;
  if ((await b.drive(top, freq)).thd < limit) return null;
  for (let i = 0; i < 9; i++) {
    const mid = Math.sqrt(lo * top);
    if ((await b.drive(mid, freq)).thd < limit) lo = mid; else top = mid;
  }
  return lo;
}

export async function slewRate(b, vrms) {
  const w = await b.tran({square: true, freq: 10000, rms: vrms, cycles: 2, points: 2000});
  let worst = 0;
  const [, v] = resample(w.t, w.vout, 0, w.t[w.t.length - 1], 4000);
  const dt = w.t[w.t.length - 1] / 4000;
  for (let i = 1; i < v.length; i++) worst = Math.max(worst, Math.abs(v[i] - v[i - 1]) / dt);
  return worst / 1e6;
}

const powerAmp = (b) => b.circuit.load && b.loadOhms() < 100;

/**
 * 1 kHz square wave with and without 2.2 µF across the load: overshoot in percent of the flat top.
 * Read at the amplifier's own output (before any output inductor) to judge the feedback loop.
 */
export async function capLoad(b, vrms) {
  const src = b.circuit;
  const withCap = new b.constructor(b.sim, {...src, parts: [...src.parts, {ref: 'Ccap', type: 'C', nodes: [src.output, '0'], value: 2.2e-6}]}, b.state);
  const opts = {square: true, freq: 1000, rms: vrms, cycles: 2, points: 2000};
  const over = (w) => {
    const [, v] = resample(w.t, w.vout, 0, 2e-3, 4000);
    const plateau = rms(v.filter((_, i) => (i % 2000) > 300 && (i % 2000) < 450));
    return 100 * (max(v.map(Math.abs)) - plateau) / plateau;
  };
  const node = src.ampOutput ?? src.output;
  const at = (x) => new x.constructor(x.sim, {...x.circuit, output: node}, x.state);
  const plain = await at(b).tran(opts), capped = await at(withCap).tran(opts);
  return {plain, capped, overPlain: over(plain), overCapped: over(capped)};
}

/** Peak collector current of the output transistors with the speaker terminals shorted (0.1 Ω). */
export async function shortPeak(b, vrms) {
  const names = b.circuit.soa.refs.map((r) => `@${devName({ref: r, type: 'Q'}).toLowerCase()}[ic]`);
  const w = await b.with({values: {[b.circuit.load]: 0.1}}).tran({rms: vrms, save: names});
  return Math.max(...names.map((n) => max(A(w.raw[n] ?? w.raw[`i(${n})`]).map(Math.abs))));
}

export async function specSheet(b) {
  const c = b.circuit;
  const nominal = b.param('level') ?? c.input.rms;
  const top = nominal * (c.maxDrive ?? 8);
  const rows = [['Specification', 'Result', 'How it was measured']];
  const charts = [];
  const tables = [{title: 'Specifications', rows}];
  const add = (name, result, how) => rows.push([name, result, how]);

  const a = await b.ac();
  const ref = interp(a.f, a.gain, 1000);
  const dev = A(a.f).map((f, i) => [f, a.gain[i] - ref]).filter(([f]) => f >= 20 && f <= 20000).map((x) => x[1]);
  add('Voltage gain at 1 kHz', `${fmt(ref)} dB`, 'small signal');
  if (c.id === 'riaa') {
    const err = A(a.f).map((f, i) => (f >= 20 && f <= 20000 ? Math.abs(a.gain[i] - ref - riaaDb(f)) : 0));
    add('RIAA accuracy 20 Hz–20 kHz', `±${fmt(max(err))} dB`, 'against the ideal curve, 1 kHz = 0');
  } else add('Frequency response 20 Hz–20 kHz', `+${fmt(Math.max(0, ...dev))} / ${fmt(Math.min(0, ...dev))} dB`, 'relative to 1 kHz');
  const edge = (from, dir) => {
    let i = a.f.findIndex((f) => f >= 1000);
    while (i >= from && i < a.f.length - 1 && a.gain[i] - ref > -3) i += dir;
    return a.gain[i] - ref <= -3 ? formatValue(a.f[i], 'Hz') : (dir < 0 ? 'below 10 Hz' : 'above 100 kHz');
  };
  if (c.id !== 'riaa') add('−3 dB points', `${edge(1, -1)} … ${edge(0, 1)}`, 'small signal');
  const zi = await b.inputImpedance(), zo = await b.outputImpedance();
  if (interp(zi.f, zi.z, 1000) < 1e8) add('Input impedance at 1 kHz', formatValue(interp(zi.f, zi.z, 1000), 'Ω'), 'small signal');
  add('Output impedance at 1 kHz', formatValue(interp(zo.f, zo.z, 1000), 'Ω'), 'small signal');

  const noise = await b.noise();
  add('Residual noise, A-weighted', formatValue(noise.weighted, 'V'), 'input shorted, 20 Hz–20 kHz; no hum or layout pickup');

  let ratedIn = nominal, ratedOut = null;
  if (powerAmp(b)) {
    const load = b.loadOhms();
    add(`Damping factor (${formatValue(load, 'Ω')}, 1 kHz)`, fmt(load / interp(zo.f, zo.z, 1000), 0), 'load ÷ output impedance, no wiring or relay resistance');
    charts.push({title: 'Damping factor against frequency', xLabel: 'Frequency (Hz)', yLabel: 'load ÷ Zout', xLog: true, yLog: true, xMin: 20, xMax: 20000,
      series: [{name: 'damping factor', x: A(zo.f), y: A(zo.z).map((z) => load / z)}]});
    const power = [['Load', 'Rated power (0.1 % THD)', 'Maximum power (10 % THD)', 'Input for rated']];
    const bars = {rated: [], maximum: []};
    const loads = [...new Set([4, 6, 8, load])].sort((x, y) => x - y);
    for (const ohms of loads) {
      const at = b.with({values: {[c.load]: ohms}});
      const r = await levelAtThd(at, 0.1, top), m = await levelAtThd(at, 10, top);
      const pr = r === null ? null : (await at.drive(r, 1000)).pout;
      const pm = m === null ? null : (await at.drive(m, 1000)).pout;
      if (ohms === load && r !== null) { ratedIn = r; ratedOut = pr; }
      bars.rated.push(pr ?? 0); bars.maximum.push(pm ?? 0);
      power.push([`${ohms} Ω`, pr === null ? 'THD stays above or below the limit' : formatValue(pr, 'W'),
        pm === null ? 'not reached' : formatValue(pm, 'W'), r === null ? '—' : formatValue(r, 'V')]);
    }
    tables.push({title: 'Power into different loads (1 kHz, stiff supply)', rows: power});
    charts.push({title: 'Power against load', xLabel: 'Load (Ω)', yLabel: 'W', series: [
      {name: '0.1 % THD', x: loads, y: bars.rated, points: true}, {name: '10 % THD', x: loads, y: bars.maximum, points: true}]});
    if (ratedOut) {
      add('Rated output power', `${formatValue(ratedOut, 'W')} into ${formatValue(load, 'Ω')}`, '1 kHz, 0.1 % THD');
      add('Signal-to-noise at rated output, A-weighted', `${fmt(db(Math.sqrt(ratedOut * load) / noise.weighted), 1)} dB`, 'rated voltage ÷ residual noise');
      const half = ratedIn / Math.SQRT2;
      const fs = [20, 50, 100, 1000, 5000, 10000, 20000], thd = [];
      for (const f of fs) thd.push((await b.drive(half, f)).thd);
      charts.push({title: 'THD against frequency at half rated power', xLabel: 'Frequency (Hz)', yLabel: '%', xLog: true, xMin: 20, xMax: 20000,
        series: [{name: 'THD', x: fs, y: thd, points: true}]});
      add('THD, 20 Hz–20 kHz, half rated power', `${fmt(max(thd), 4)} % worst`, 'harmonics 2–10');
    }
  } else {
    const clip = await levelAtThd(b, 1, Math.max(top, 20));
    if (clip !== null) {
      const d = await b.drive(clip, 1000);
      add('Overload point (1 % THD)', `${formatValue(clip, 'V')} in, ${formatValue(d.vrms, 'V')} out`, '1 kHz');
      add('Headroom above the nominal input', `${fmt(db(clip / nominal), 1)} dB`, `nominal ${formatValue(nominal, 'V')}`);
    }
    const out = nominal * 10 ** (ref / 20);
    add('Signal-to-noise at nominal level, A-weighted', `${fmt(db(out / noise.weighted), 1)} dB`, `${formatValue(out, 'V')} out`);
    add('THD at nominal level', `${fmt((await b.drive(nominal, 1000)).thd, 4)} %`, '1 kHz, harmonics 2–10');
  }

  const drive = powerAmp(b) ? ratedIn / Math.SQRT2 : nominal;
  add('Intermodulation, DIN 250 Hz + 8 kHz (4:1)', `${fmt(await imdDin(b, drive), 4)} %`, 'same peak level as the sine test or lower');
  add('Intermodulation, CCIF 19 + 20 kHz', `${fmt(await imdCcif(b, drive), 4)} %`, '1 kHz difference tone');
  add('Slew rate seen at the output', `${fmt(await slewRate(b, ratedIn), 1)} V/µs`, '10 kHz square wave at full level; the input network limits it too');

  if (powerAmp(b)) {
    const cap = await capLoad(b, ratedIn / 5);
    add('Overshoot at the amplifier output, 2.2 µF across the load', `${fmt(cap.overCapped, 0)} % (${fmt(cap.overPlain, 0)} % without)`, 'small 1 kHz square wave');
    charts.push({title: 'Square wave, resistor and resistor + 2.2 µF', xLabel: 'Time (ms)', yLabel: 'V', series: [
      {name: 'resistor', x: A(cap.plain.t).map((t) => t * 1000), y: A(cap.plain.vout)},
      {name: 'with 2.2 µF', x: A(cap.capped.t).map((t) => t * 1000), y: A(cap.capped.vout)}]});
    if (c.soa?.refs.length) {
      const peak = await shortPeak(b, ratedIn), limit = c.soa.limits.imax;
      add('Shorted speaker leads, at rated input', `${fmt(peak, 1)} A peak (transistor limit ${limit} A)`,
        peak > limit ? 'over the limit: needs current limiting' : 'the fuse or protection relay must still cut a lasting short');
    }
  }
  return {charts, tables, notes: ['Simulated with generic device models, ideal supplies and no layout. These are design estimates, not a data sheet.']};
}
