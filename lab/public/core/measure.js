// Pure maths on simulation results. No DOM, no engine.
export const db = (x) => 20 * Math.log10(x + 1e-30);
export const mag = (c) => Float64Array.from(c.re, (r, i) => Math.hypot(r, c.im[i]));
export const real = (a) => (a.re ? a.re : a);
export const max = (a) => a.reduce((m, x) => Math.max(m, x), -Infinity);
export const min = (a) => a.reduce((m, x) => Math.min(m, x), Infinity);

/** Linear interpolation of y(x) at xq. x must rise. */
export function interp(x, y, xq) {
  if (xq <= x[0]) return y[0];
  if (xq >= x[x.length - 1]) return y[y.length - 1];
  let lo = 0, hi = x.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (x[m] > xq) hi = m; else lo = m; }
  return y[lo] + (y[hi] - y[lo]) * (xq - x[lo]) / (x[hi] - x[lo] || 1);
}

/** Uniform samples of (t, y) from t0 (inclusive) to t1 (exclusive). */
export function resample(t, y, t0, t1, n) {
  const tt = new Float64Array(n), yy = new Float64Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const q = t0 + (t1 - t0) * i / n;
    while (j < t.length - 2 && t[j + 1] < q) j++;
    tt[i] = q;
    yy[i] = y[j] + (y[j + 1] - y[j]) * (q - t[j]) / (t[j + 1] - t[j] || 1);
  }
  return [tt, yy];
}

/** Amplitudes of harmonics 1..h of f0 over whole cycles at the end of the record. THD in percent. */
export function harmonics(t, y, f0, cycles = 5, h = 10) {
  const t1 = t[t.length - 1], n = 512 * cycles;
  const [, v] = resample(t, y, t1 - cycles / f0, t1, n);
  // Remove a slow drift (capacitors still settling): compare the means of the first and last cycle.
  const per = n / cycles;
  const cycleMean = (k) => v.slice(k * per, (k + 1) * per).reduce((a, b) => a + b, 0) / per;
  const slope = cycles > 1 ? (cycleMean(cycles - 1) - cycleMean(0)) / ((cycles - 1) * per) : 0;
  const mean = v.reduce((a, b) => a + b, 0) / n;
  for (let i = 0; i < n; i++) v[i] -= slope * (i - (n - 1) / 2);
  const amp = [];
  for (let k = 1; k <= h; k++) {
    let s = 0, c = 0;
    for (let i = 0; i < n; i++) {
      const ph = 2 * Math.PI * k * cycles * i / n;
      s += (v[i] - mean) * Math.sin(ph);
      c += (v[i] - mean) * Math.cos(ph);
    }
    amp.push(2 * Math.hypot(s, c) / n);
  }
  const thd = 100 * Math.sqrt(amp.slice(1).reduce((a, x) => a + x * x, 0)) / (amp[0] || 1e-30);
  return {amp, thd, mean};
}

export const rms = (v) => Math.sqrt(v.reduce((a, x) => a + x * x, 0) / v.length);
export const avg = (v) => v.reduce((a, x) => a + x, 0) / v.length;

/** A-weighting amplitude factor, 1.0 at 1 kHz. */
export function aWeight(f) {
  const f2 = f * f;
  const r = (12194 ** 2 * f2 * f2) / ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2));
  return r / 0.794346;
}

/** RMS of a noise density (V/rtHz) from 20 Hz to 20 kHz. */
export function integrateNoise(f, density, weight = () => 1) {
  let sum = 0;
  for (let i = 1; i < f.length; i++) {
    if (f[i] > 20000 * 1.001 || f[i - 1] < 20 * 0.999) continue;
    const a = (density[i - 1] * weight(f[i - 1])) ** 2, b = (density[i] * weight(f[i])) ** 2;
    sum += (a + b) / 2 * (f[i] - f[i - 1]);
  }
  return Math.sqrt(sum);
}

/** Ideal RIAA playback curve in dB relative to 1 kHz. */
export function riaaDb(f) {
  const h = (x) => {
    const w = 2 * Math.PI * x;
    return db(Math.hypot(1, w * 318e-6)) - db(Math.hypot(1, w * 3180e-6)) - db(Math.hypot(1, w * 75e-6));
  };
  return h(f) - h(1000);
}

/** Unwrapped phase in degrees. */
export function phaseDeg(c) {
  const out = new Float64Array(c.re.length);
  let shift = 0, prev = 0;
  for (let i = 0; i < out.length; i++) {
    const p = Math.atan2(c.im[i], c.re[i]) * 180 / Math.PI;
    if (i) { if (p - prev > 180) shift -= 360; else if (p - prev < -180) shift += 360; }
    prev = p;
    out[i] = p + shift;
  }
  return out;
}

/** Group delay in microseconds from unwrapped phase. */
export function groupDelayUs(f, deg) {
  return Float64Array.from(deg, (_, i) => {
    const a = Math.max(0, i - 1), b = Math.min(deg.length - 1, i + 1);
    return -(deg[b] - deg[a]) / 360 / (f[b] - f[a]) * 1e6;
  });
}
