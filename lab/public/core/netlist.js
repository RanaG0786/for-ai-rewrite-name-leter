// Circuit description -> ngspice netlist. Used by the browser lab and by the Node tests.
// A part is {ref, type, nodes, value}. Node "0" is ground.

const MULT = {'': 1, p: 1e-12, n: 1e-9, u: 1e-6, 'µ': 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6};

/** '4.7kΩ' -> 4700, 'B50K BASS' -> 50000, '150pF' -> 1.5e-10, numbers pass through. */
export function parseValue(text) {
  if (typeof text === 'number') return text;
  const m = /^\s*B?\s*(\d+(?:\.\d+)?(?:e-?\d+)?)\s*([pnuµmkKM]?)/.exec(String(text));
  if (!m) throw new Error(`cannot read value "${text}"`);
  return Number(m[1]) * MULT[m[2]];
}

export function formatValue(v, unit = '') {
  if (v === 0) return `0 ${unit}`.trim();
  const steps = [[1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']];
  const [s, p] = steps.find(([s]) => Math.abs(v) >= s * 0.9995) || steps.at(-1);
  return `${Number((v / s).toPrecision(3))} ${p}${unit}`.trim();
}

/** SPICE element name: keeps the reference when it already starts with the right letter. */
export function devName(p) {
  const letter = {POT: 'R', SW: 'R', OPAMP: 'X'}[p.type] || p.type;
  const clean = p.ref.replace(/[^A-Za-z0-9]/g, '');
  return clean[0].toUpperCase() === letter ? clean : letter + clean;
}

export const node = (n) => (n === '0' || n === 'GND' ? '0' : 'n_' + n.replace(/\+/g, 'p').replace(/-/g, 'm').replace(/\W/g, '_').toLowerCase());

// Behavioural op-amp (NE5532-like): 100 dB, 10 MHz, 9 V/us, 5 nV/rtHz (resistor Rn), output clamp.
// It has no distortion of its own, only slew limiting and clipping.
export const opampModel = (swing = 13) => `.subckt opamp inp inn out
Rn nn 0 1.5k
En inp a1 nn 0 1
Voff a1 a 0.5m
Ib1 inp 0 200n
Ib2 inn 0 200n
Rin a inn 300k
B1 0 x I=0.143*tanh(v(a,inn)/0.143)
R1 x 0 100k
C1 x 0 15.915n
Dp x hi dclamp
Dn lo x dclamp
Vh hi 0 ${swing - 0.7}
Vl lo 0 ${-(swing - 0.7)}
E1 y 0 x 0 1
Ro y out 30
.model dclamp D(N=1)
.ends`;

// Generic/vendor transistor parameters. Good for bias and first estimates, not for exact distortion.
export const MODELS = {
  BD139: 'NPN(IS=2.3985E-13 BF=244.9 NF=1 BR=78.11 NR=1.007 ISE=1.0471E-14 NE=1.2 ISC=1.9314E-11 NC=1.45 VAF=98.5 VAR=7.46 IKF=1.1863 IKR=0.1445 RB=2.14 RBM=0.001 IRB=0.031 RE=0.0832 RC=0.01 CJE=2.92702E-10 VJE=0.67412 MJE=0.33 CJC=4.8831E-11 VJC=0.5258 MJC=0.3928 XCJC=0.5287 XTB=1.1398 EG=1.2105 XTI=3 TF=640p)',
  BD140: 'PNP(IS=2.9537E-13 BF=201.4 NF=1 BR=23.6 VAF=99 IKF=1.1 RB=3 RE=0.09 RC=0.01 CJE=2.8E-10 CJC=9E-11 XTB=1.3 EG=1.2 XTI=3 TF=640p)',
  '2SC5200': 'NPN(IS=300f BF=100 NF=1 BR=8.025 NR=1 ISE=200p IKF=18 NE=2 ISC=2.01764E-10 NC=1.5 VAF=400 VAR=100 IKR=1.39087 RB=1.1 RBM=0.00011 IRB=1.51189E-6 RE=0.0032 RC=0.0183 CJE=6.1n VJE=0.711 MJE=0.304 CJC=380p VJC=0.84 MJC=0.25 TF=5n TR=3.342E-7 XTB=1.72 EG=0.78 XTI=3)',
  '2SA1943': 'PNP(IS=300f BF=90 NF=1 BR=8 ISE=200p IKF=15 NE=2 VAF=350 RB=1.1 RE=0.0032 RC=0.02 CJE=6n CJC=500p VJC=0.8 MJC=0.33 TF=5n XTB=1.7 EG=0.78 XTI=3)',
  '2N5551': 'NPN(IS=2.511f BF=150 NF=1 VAF=100 IKF=0.2 ISE=2.5f NE=1.2 BR=4 RB=10 RC=1.6 CJE=20p CJC=6p TF=600p XTB=1.5)',
  '2N5401': 'PNP(IS=2.511f BF=150 NF=1 VAF=100 IKF=0.2 ISE=2.5f NE=1.2 BR=4 RB=10 RC=1.6 CJE=25p CJC=9p TF=600p XTB=1.5)',
  '1N4148': 'D(IS=4.352n N=1.906 BV=110 IBV=100u RS=0.6458 CJO=7.048e-13 TT=3.48n)',
  '1N5408': 'D(IS=63n RS=14.1m N=1.7 CJO=53p BV=1000 IBV=5u TT=4.32u)',
  ZENER5V1: 'D(IS=1n BV=5.1 IBV=5m RS=5)',
};

/**
 * circuit.parts plus options -> netlist text.
 * opts: values {ref: number}, pos {ref: 0..1}, sw {ref: bool}, fault {ref, mode}, temp,
 *       sources {name: 'spice source text'}, extra [lines], analysis, save [vectors]
 */
export function netlist(circuit, opts = {}) {
  const {values = {}, pos = {}, sw = {}, fault, temp, sources = {}, extra = [], analysis = '.op', save} = opts;
  const lines = [circuit.id];
  const models = new Set();
  let opamp = false;
  for (const p of circuit.parts) {
    const name = devName(p);
    const n = (p.nodes || []).map(node);
    if (fault && fault.ref === p.ref) {
      if (fault.mode === 'short') lines.push(`Rflt${name} ${n[0]} ${n[1]} 0.01`);
      continue;
    }
    const val = () => parseValue(values[p.ref] ?? p.value);
    switch (p.type) {
      case 'R': lines.push(`${name} ${n[0]} ${n[1]} ${val()}`); break;
      case 'C': lines.push(`${name} ${n[0]} ${n[1]} ${val()}`); break;
      case 'L': lines.push(`${name} ${n[0]} ${n[1]} ${val()}`); break;
      case 'K': lines.push(`${name} ${p.coils[0]} ${p.coils[1]} ${p.value}`); break;
      case 'D': models.add(p.value); lines.push(`${name} ${n[0]} ${n[1]} m${p.value}`); break;
      case 'Q': models.add(p.value); lines.push(`${name} ${n[0]} ${n[1]} ${n[2]} m${p.value}`); break;
      case 'POT': {  // nodes: end1, wiper, end3. x = share of the track on the pin 1-2 side.
        const total = val(), x = pos[p.ref] ?? p.pos ?? 0.5;
        const low = p.hot === 3 ? x : 1 - x;
        lines.push(`${name}a ${n[0]} ${n[1]} ${Math.max(total * low, 1)}`);
        lines.push(`${name}b ${n[1]} ${n[2]} ${Math.max(total * (1 - low), 1)}`);
        break;
      }
      case 'SW': lines.push(`${name} ${n[0]} ${n[1]} ${(sw[p.ref] ?? p.value === 'on') ? 0.01 : 1e9}`); break;
      case 'OPAMP': opamp = true; lines.push(`${name} ${n[0]} ${n[1]} ${n[2]} opamp`); break;
      case 'V': {
        const src = sources[p.ref] ?? p.value;
        // {expr} turns the source into a formula of time (used for two-tone tests).
        lines.push(src.expr ? `B${name} ${n[0]} ${n[1]} V=${src.expr}` : `${name} ${n[0]} ${n[1]} ${src}`);
        break;
      }
      case 'I': lines.push(`${name} ${n[0]} ${n[1]} ${sources[p.ref] ?? p.value}`); break;
      case 'B': lines.push(`${name} ${n[0]} ${n[1]} ${(sources[p.ref] ?? p.value).replace(/\{(\w[\w+-]*)\}/g, (_, x) => node(x))}`); break;
      case 'E': lines.push(`${name} ${n[0]} ${n[1]} ${n[2]} ${n[3]} ${val()}`); break;
      default: throw new Error(`unknown part type ${p.type} (${p.ref})`);
    }
  }
  if (opamp) lines.push(opampModel(circuit.swing));
  for (const m of models) {
    if (!MODELS[m]) throw new Error(`no model for ${m}`);
    lines.push(`.model m${m} ${MODELS[m]}`);
  }
  lines.push(...extra);
  lines.push('.options rshunt=1e12');
  if (temp !== undefined) lines.push(`.temp ${temp}`);
  if (save) lines.push(`.save all ${save.join(' ')}`);
  lines.push(analysis, '.end');
  return lines.join('\n');
}

/** text2circuit spec (nets of "REF.pin") -> lab parts. */
export function partsFromSpec(spec) {
  const at = {};
  for (const [net, pins] of Object.entries(spec.nets)) for (const pin of pins) at[pin] = net;
  const n = (ref, ...pins) => pins.map((x) => {
    const net = at[`${ref}.${x}`];
    if (!net) throw new Error(`${ref}.${x} is not on any net`);
    return net;
  });
  const parts = [];
  for (const p of spec.parts) {
    const value = p.value;
    if (p.type === 'resistor') parts.push({ref: p.ref, type: 'R', nodes: n(p.ref, 1, 2), value: parseValue(value)});
    else if (p.type === 'capacitor') parts.push({ref: p.ref, type: 'C', nodes: n(p.ref, 1, 2), value: parseValue(value)});
    else if (p.type === 'potentiometer') parts.push({ref: p.ref, type: 'POT', nodes: n(p.ref, 1, 2, 3), value: parseValue(value), hot: p.ref === 'VR3' ? 3 : 1});
    else if (p.type === 'switch') parts.push({ref: p.ref, type: 'SW', nodes: n(p.ref, 1, 2), value: 'off'});
    else if (p.type === 'opamp') parts.push({ref: p.ref, type: 'OPAMP', nodes: n(p.ref, 'in+', 'in-', 'out'), value: value});
  }
  return parts;
}
