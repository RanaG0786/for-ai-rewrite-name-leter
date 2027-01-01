// node test.mjs [number of random circuits]
import { writeFileSync } from 'node:fs';
import { layout } from './layout.mjs';
import { svg } from './draw.mjs';
const P = (ref, type, value, pins) => ({ ref, type, value, pins });
const two = (ref, value, a, b) => P(ref, ref[0] === 'V' ? 'V' : ref[0], value, { 1: a, 2: b });
export const examples = {
  amplifier: { parts: [two('V1', '12 V', '+12V', 'GND'), two('V2', 'signal', 'IN', 'GND'), two('C1', '10 uF', 'IN', 'B'),
    two('R1', '47k', '+12V', 'B'), two('R2', '10k', 'B', 'GND'), two('R3', '4k7', '+12V', 'COL'), P('Q1', 'Q', 'BC547', { b: 'B', c: 'COL', e: 'EMIT' }),
    two('R4', '1k', 'EMIT', 'GND'), two('C2', '100 uF', 'EMIT', 'GND'), two('C3', '10 uF', 'COL', 'OUT'), two('R5', '100k', 'OUT', 'GND')] },
  timer555: { parts: [two('V1', '9 V', '+9V', 'GND'), two('R1', '1k', '+9V', 'DIS'), two('R2', '68k', 'DIS', 'TH'), two('C1', '10 uF', 'TH', 'GND'),
    two('C2', '10 nF', 'CTL', 'GND'), two('R3', '1k', 'OUT', 'LED'), { ...two('D1', 'red', 'LED', 'GND'), led: true },
    { ...P('U1', 'IC', 'NE555', { RESET: '+9V', DISCH: 'DIS', THRES: 'TH', TRIG: 'TH', CTRL: 'CTL', OUT: 'OUT', VCC: '+9V', GND: 'GND' }),
      numbers: { GND: 1, TRIG: 2, OUT: 3, RESET: 4, CTRL: 5, THRES: 6, DISCH: 7, VCC: 8 } }] },
};
const out = {};
for (const [name, c] of Object.entries(examples)) {
  const r = layout(c); writeFileSync(`${name}.svg`, svg(r));
  out[name] = { problems: r.problems, crossings: r.crossings, bends: r.bends, labelled: r.labelled };
}
console.log(out);
// Fail loudly if anything is wrong, so this can run in CI.
process.on('exit', () => { if (Object.values(out).some((v) => v.problems.length)) process.exitCode = 1; });
let seed = 5; const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
const total = Number(process.argv[2] ?? 100); let wrong = 0, clean = 0, nets = 0, labels = 0;
for (let i = 0; i < total; i++) {
  const names = ['A', 'B', 'C', 'D', 'E', 'F', 'GND', '+12V'];
  const net = () => names[rnd(names.length)];
  const parts = Array.from({ length: 3 + rnd(12) }, (_, k) => {
    if (rnd(5) === 0) return P(`Q${k}`, 'Q', '', { b: net(), c: net(), e: net() });
    const a = net(); let b = net(); while (b === a) b = net();
    const t = 'RCLD'[rnd(4)]; return two(t + k, '', a, b);
  });
  const r = layout({ parts }, { tries: 1, steps: 4000 });
  if (r.problems.length) wrong++; if (!r.labelled.length) clean++;
  nets += [...r.terms.values()].filter((p) => p.length > 1).length; labels += r.labelled.length;
}
if (wrong) process.exitCode = 1;
console.log({ random: total, wrongDrawings: wrong, fullyWired: clean, netsLabelled: `${labels} of ${nets}` });
