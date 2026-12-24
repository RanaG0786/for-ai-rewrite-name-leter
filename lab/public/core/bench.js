// A bench = one circuit + the settings on its "front panel" + the simulator.
import {netlist, node, parseValue, devName} from './netlist.js';
import {db, mag, interp, phaseDeg, max, min, avg, rms, harmonics, resample, aWeight, integrateNoise} from './measure.js';

export class Bench {
  constructor(sim, circuit, state = {}) {
    this.sim = sim;
    this.circuit = circuit;
    this.state = {values: {}, pos: {}, sw: {}, select: {}, params: {}, ...state};
    this.cache = new Map();
    this.runs = 0;
  }

  /** Bench with some settings changed; shares the cache. */
  with(patch) {
    const s = this.state;
    const b = new Bench(this.sim, this.circuit, {
      ...s, ...patch,
      values: {...s.values, ...patch.values}, pos: {...s.pos, ...patch.pos}, sw: {...s.sw, ...patch.sw},
      select: {...s.select, ...patch.select}, params: {...s.params, ...patch.params},
    });
    b.cache = this.cache;
    return b;
  }

  /** Front-panel positions used when the user has not moved a control. */
  defaults(kind) {
    return Object.fromEntries((this.circuit.controls || []).filter((c) => c.kind === kind).map((c) => [c.ref, c.def]));
  }

  param(name) {
    return this.state.params[name] ?? this.circuit.controls?.find((c) => c.ref === name)?.def;
  }

  text(analysis, {sources = {}, extra = [], save} = {}) {
    const c = this.circuit, s = this.state;
    const auto = c.sources ? c.sources(this) : {};
    return netlist(c, {
      values: s.values, fault: s.fault, temp: s.temp,
      pos: {...this.defaults('pot'), ...s.pos}, sw: {...this.defaults('sw'), ...s.sw},
      sources: {...auto, ...sources}, extra, analysis, save,
    });
  }

  async run(analysis, opts) {
    const net = this.text(analysis, opts);
    if (!this.cache.has(net)) {
      if (this.cache.size > 60) this.cache.delete(this.cache.keys().next().value);
      this.cache.set(net, this.sim(net));
      this.runs++;
    }
    return this.cache.get(net);
  }

  get out() { return node(this.circuit.output); }

  /** Small-signal response, input source = 1 V AC. */
  async ac() {
    const r = await this.run(this.circuit.acLine || '.ac dec 30 10 100k', {sources: {[this.circuit.input.source]: 'dc 0 ac 1'}});
    const v = r[`v(${this.out})`];
    const f = r.frequency.re ?? r.frequency;
    return {f, v, gain: Float64Array.from(mag(v), db), phase: phaseDeg(v), current: r[`i(${this.circuit.input.source.toLowerCase()})`]};
  }

  async gain(f) {
    const a = await this.ac();
    return interp(a.f, a.gain, f);
  }

  async inputImpedance() {
    const a = await this.ac();
    return {f: a.f, z: Float64Array.from(mag(a.current), (i) => 1 / Math.max(i, 1e-15))};
  }

  async outputImpedance() {
    const probe = `Iprobe 0 ${this.out} dc 0 ac 1`;
    const r = await this.run('.ac dec 30 10 100k', {sources: {[this.circuit.input.source]: 'dc 0'}, extra: [probe]});
    // The load stays connected, so remove its parallel effect.
    const load = this.loadOhms();
    const v = r[`v(${this.out})`];
    const z = Float64Array.from(v.re, (re, i) => {
      const im = v.im[i];
      if (!load) return Math.hypot(re, im);
      const den = (load - re) ** 2 + im ** 2;
      return load * Math.hypot(re, im) / Math.sqrt(den);
    });
    return {f: r.frequency.re ?? r.frequency, z};
  }

  loadOhms() {
    const ref = this.circuit.load;
    if (!ref) return 0;
    const p = this.circuit.parts.find((x) => x.ref === ref);
    return parseValue(this.state.values[ref] ?? p.value);
  }

  /** Sine (or square) transient. Returns in/out and supply currents after settling. */
  async tran({rms: vrms = this.param('level') ?? this.circuit.input.rms, freq = this.param('freq') ?? 1000,
    square = false, cycles = 5, points = 200, settle, save} = {}) {
    const c = this.circuit;
    const amp = vrms * Math.SQRT2, T = 1 / freq;
    const wait = settle ?? Math.max(c.settle ?? 0.02, 4 * T);
    const t0 = Math.ceil(wait / T) * T, t1 = t0 + cycles * T, step = T / points;
    // The square wave starts at 0 V (ngspice charges capacitors to the t = 0 value, so a wave that starts
    // high leaves a slow offset) and its first high half-period is cut in two, which keeps it centred.
    const tr = T / 2000;
    const src = square
      ? `dc 0 pwl(0 0 ${tr} ${vrms} ${T / 4} ${vrms} ${T / 4 + tr} ${-vrms} ${3 * T / 4} ${-vrms} ${3 * T / 4 + tr} ${vrms} ${5 * T / 4} ${vrms}) r=${T / 4}`
      : `dc 0 sin(0 ${amp} ${freq})`;
    const r = await this.run(`.tran ${step} ${t1} ${t0} ${step}`, {sources: {[c.input.source]: src}, save: save ?? c.save});
    const t = Float64Array.from(r.time, (x) => x - r.time[0]);
    const inNode = node(c.input.node);
    const supplies = Object.fromEntries((c.supplies || []).map((s) => [s.label, {
      volts: s.volts, current: Float64Array.from(r[`i(${s.ref.toLowerCase()})`], (x) => -x)}]));
    return {t, vin: r[`v(${inNode})`], vout: r[`v(${this.out})`], supplies, raw: r, freq, rmsIn: vrms};
  }

  /** THD, output voltage/current/power and supply power at one drive level. */
  async drive(vrms, freq = 1000, opts = {}) {
    const w = await this.tran({rms: vrms, freq, ...opts});
    const h = harmonics(w.t, w.vout, freq);
    const end = w.t[w.t.length - 1], n = 2000, span = 5 / freq;
    const u = (y) => resample(w.t, y, end - span, end, n)[1];
    const vo = u(w.vout).map((x) => x - h.mean);
    const load = this.loadOhms();
    const out = {vin: vrms, thd: h.thd, amp: h.amp, vrms: rms(vo), vpk: max(vo.map(Math.abs))};
    out.gain = db(h.amp[0] / Math.SQRT2 / vrms);
    if (load && load < 1000) {
      out.irms = out.vrms / load;
      out.pout = out.vrms ** 2 / load;
    }
    let pin = 0;
    for (const s of Object.values(w.supplies)) pin += Math.abs(s.volts) * Math.abs(avg(u(s.current)));
    if (pin) {
      out.pin = pin;
      out.efficiency = 100 * (out.pout || 0) / pin;
      out.heat = pin - (out.pout || 0);
    }
    return out;
  }

  /**
   * Loop gain T of a feedback amplifier (Middlebrook voltage injection): a test source is put in
   * series between the output and the feedback resistor, and T = −v(output side) / v(feedback side).
   * circuit.loop names that resistor. Valid because the resistor is far higher than the output impedance.
   */
  async loopGain(capacitance = 0) {
    const c = this.circuit;
    const parts = c.parts.map((p) => (p.ref === c.loop.ref ? {...p, nodes: ['inj', p.nodes[1]]} : p));
    const out = c.parts.find((p) => p.ref === c.loop.ref).nodes[0];
    parts.push({ref: 'Vinj', type: 'V', nodes: ['inj', out], value: 'dc 0 ac 1'});
    if (capacitance) parts.push({ref: 'Ccap', type: 'C', nodes: [c.output, '0'], value: capacitance});
    const probe = new this.constructor(this.sim, {...c, parts}, this.state);
    const r = await probe.run('.ac dec 60 10 100meg', {sources: {[c.input.source]: 'dc 0'}});
    const a = r[`v(${node(out)})`], b = r[`v(${node('inj')})`];
    const f = r.frequency.re ?? r.frequency;
    const re = Float64Array.from(a.re, (x, i) => -(x * b.re[i] + a.im[i] * b.im[i]) / (b.re[i] ** 2 + b.im[i] ** 2));
    const im = Float64Array.from(a.re, (x, i) => -(a.im[i] * b.re[i] - x * b.im[i]) / (b.re[i] ** 2 + b.im[i] ** 2));
    const gain = Float64Array.from(re, (x, i) => db(Math.hypot(x, im[i])));
    // Unwrapped phase, starting near 0° at low frequency.
    const phase = new Float64Array(re.length);
    for (let i = 0; i < re.length; i++) {
      let p = Math.atan2(im[i], re[i]) * 180 / Math.PI;
      if (i) while (p - phase[i - 1] > 180) p -= 360;
      if (i) while (p - phase[i - 1] < -180) p += 360;
      phase[i] = p;
    }
    let crossover = null, pm = null, gm = null;
    for (let i = 1; i < f.length; i++) {
      if (crossover === null && gain[i - 1] >= 0 && gain[i] < 0) {
        const x = gain[i - 1] / (gain[i - 1] - gain[i]);
        crossover = f[i - 1] * (f[i] / f[i - 1]) ** x;
        pm = 180 + phase[i - 1] + x * (phase[i] - phase[i - 1]);
      }
      if (gm === null && phase[i - 1] > -180 && phase[i] <= -180) {
        const x = (phase[i - 1] + 180) / (phase[i - 1] - phase[i]);
        gm = -(gain[i - 1] + x * (gain[i] - gain[i - 1]));
      }
    }
    return {f, gain, phase, crossover, pm, gm};
  }

  async noise() {
    const r = await this.run(`.noise v(${this.out}) ${this.circuit.input.source} dec 20 10 40k`,
      {sources: {[this.circuit.input.source]: 'dc 0 ac 1'}});
    const f = r.frequency, density = r.onoise_spectrum;
    return {f, density, flat: integrateNoise(f, density), weighted: integrateNoise(f, density, aWeight), raw: r};
  }

  /** DC operating point with voltage, current and power for every part. */
  async op() {
    const c = this.circuit;
    const save = [];
    for (const p of c.parts) {
      const n = devName(p).toLowerCase();
      if (p.type === 'Q') save.push(`@${n}[ic]`, `@${n}[ib]`);
      if (p.type === 'D') save.push(`@${n}[id]`);
    }
    const r = await this.run('.op', {save: save.length ? save : undefined});
    const v = (net) => (net === '0' || net === 'GND' ? 0 : r[`v(${node(net)})`]?.[0]);
    const get = (key) => r[key]?.[0] ?? r[`i(${key})`]?.[0] ?? r[`v(${key})`]?.[0];
    const rows = [];
    for (const p of c.parts) {
      const n = devName(p).toLowerCase();
      const row = {ref: p.ref, type: p.type, v: null, i: null, p: null};
      if (this.state.fault?.ref === p.ref) continue;
      if (p.type === 'R') {
        row.v = v(p.nodes[0]) - v(p.nodes[1]);
        row.i = row.v / parseValue(this.state.values[p.ref] ?? p.value);
        row.p = row.v * row.i;
      } else if (p.type === 'Q') {
        const vce = v(p.nodes[0]) - v(p.nodes[2]), vbe = v(p.nodes[1]) - v(p.nodes[2]);
        row.v = vce;
        row.i = get(`@${n}[ic]`) ?? null;
        row.p = row.i === null ? null : vce * row.i + vbe * (get(`@${n}[ib]`) ?? 0);
        row.vbe = vbe;
      } else if (p.type === 'D') {
        row.v = v(p.nodes[0]) - v(p.nodes[1]);
        row.i = get(`@${n}[id]`) ?? null;
        row.p = row.i === null ? null : row.v * row.i;
      } else if (p.type === 'C') {
        row.v = v(p.nodes[0]) - v(p.nodes[1]);
      } else if (p.type === 'V') {
        row.v = v(p.nodes[0]) - v(p.nodes[1]);
        row.i = -(r[`i(${n})`]?.[0] ?? 0);
        row.p = row.v * row.i;
      } else continue;
      rows.push(row);
    }
    const nodes = {};
    for (const p of c.parts) for (const net of p.nodes || []) if (net !== '0' && net !== 'GND') nodes[net] = v(net);
    return {rows, nodes};
  }
}

export {db, interp, max, min};
