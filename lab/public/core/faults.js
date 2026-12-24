// Single-part faults as they happen on a real board: a lifted lead, or a solder bridge across a part.
import {isModelPart} from './probe.js';

export function faultList(c) {
  const out = [];
  for (const p of c.parts) {
    if (isModelPart(c, p) || !['R', 'C', 'D', 'Q', 'L'].includes(p.type)) continue;
    if (p.type === 'Q') out.push({ref: p.ref, mode: 'open', name: `${p.ref} open (all leads)`}, {ref: p.ref, mode: 'short', name: `${p.ref} shorted C–E`});
    else {
      out.push({ref: p.ref, mode: 'open', name: `${p.ref} open`});
      if (p.type !== 'L') out.push({ref: p.ref, mode: 'short', name: `${p.ref} shorted`});
    }
  }
  return out;
}

export function withFault(c, {ref, mode}) {
  const p = c.parts.find((x) => x.ref === ref);
  if (mode === 'short') {
    const [a, b] = p.type === 'Q' ? [p.nodes[0], p.nodes[2]] : p.nodes;
    return {...c, parts: [...c.parts, {ref: `R_${ref}_short`, type: 'R', nodes: [a, b], value: '0.5'}]};
  }
  // Open = the lead lifted off the board; the 1 GΩ to ground only stops the loose end floating.
  const leads = p.type === 'Q' ? [0, 1, 2] : [0];
  return {...c, parts: [
    ...c.parts.map((x) => (x === p ? {...p, nodes: p.nodes.map((n, i) => (leads.includes(i) ? `x_${ref}_${i}` : n))} : x)),
    ...leads.map((i) => ({ref: `R_${ref}_open${i}`, type: 'R', nodes: [`x_${ref}_${i}`, '0'], value: '1G'})),
  ]};
}
