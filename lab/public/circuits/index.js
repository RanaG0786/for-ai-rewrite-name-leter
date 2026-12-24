// All circuits of the lab. Specs are the project's own JSON files.
import {vshunt, riaa} from './preamp.js';
import {booster, poweramp, ab50b, psu35, psu15, protection} from './power.js';
import {REV_C} from './revc.js';

export async function loadCircuits(readJson) {
  const [a, b, la, lb] = await Promise.all([
    readJson('tool_tests/datasheet_check/vshunt_rev_a.json'), readJson('text2circuit/specs/vshunt.json'),
    readJson('tool_tests/datasheet_check/la4440_rev_a.json'), readJson('text2circuit/specs/la4440.json'),
  ]);
  const list = [
    vshunt(a, {id: 'vshunt_a', name: 'V-SHUNT preamp, Rev A (old)', about: 'The original netlist. Kept for comparison.'}),
    vshunt(b, {id: 'vshunt_b', name: 'V-SHUNT preamp, Rev B', about: 'Corrected tone, coupling and loudness network.'}),
    vshunt(b, {id: 'vshunt_c', name: 'V-SHUNT preamp, Rev C (lab optimiser)', about: 'Rev B with values found by the lab optimiser. A candidate with its own drawing; not yet in the manuals.', values: REV_C}),
    riaa,
    poweramp, ab50b,
    booster(la, {id: 'booster_a', name: 'LA4440 booster, Rev A (old)', about: 'Fixed resistor bias. Signal runs assume ideal 1:1 transformers, so audio figures are illustrations only.'}),
    booster(lb, {id: 'booster_b', name: 'LA4440 booster, Rev B', about: 'Vbe multiplier bias. Signal runs assume ideal 1:1 transformers, so audio figures are illustrations only.'}),
    psu35, psu15, protection,
  ];
  for (const c of list) if (c.setup && !c.sources) c.sources = (bench) => c.setup(bench);
  return list;
}
