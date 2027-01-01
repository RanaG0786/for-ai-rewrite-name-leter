import { parseQuantity } from './units.js';
import { validateCircuit } from './validate.js';

const net = (part, pin) => part.pins?.[pin];
const sourceOf = (parts) => parts.find((part) => ['battery', 'dc_source', 'ac_source'].includes(part.type));
const other = (part, pin) => (pin === 'a' || pin === 'p' || pin === '+' ? (pin === '+' ? '-' : pin === 'p' ? 'n' : 'b') : pin === 'b' || pin === 'k' || pin === 'n' || pin === '-' ? (pin === 'k' ? 'a' : pin === 'n' ? 'p' : 'a') : null);

function result(id, label, formula, value, unit, evidence, limitations, inputs = []) {
  return { id, label, formula, value, unit, evidence, limitations, inputs, status: 'CALCULATED' };
}

function checkRating(item, rating, key) {
  const maximum = rating?.[key];
  if (Number.isFinite(maximum) && item.value > maximum) {
    item.warning = true;
    item.status = 'WARNING';
    item.limitations += ` Supplied ${key} maximum is ${maximum}; the calculated value exceeds it.`;
  }
  return item;
}

function rcCalculation(circuit) {
  const parts = circuit.parts;
  const source = sourceOf(parts), resistor = parts.find((part) => part.type === 'resistor'), capacitor = parts.find((part) => part.type === 'capacitor');
  if (!source || !resistor || !capacitor || parts.length !== 3) return [];
  const input = net(source, 'p');
  if (net(resistor, 'a') !== input || net(capacitor, 'a') !== net(resistor, 'b') || net(capacitor, 'b') !== circuit.ground) return [];
  const r = resistor.value.si, c = capacitor.value.si;
  if (!(r > 0 && c > 0)) return [];
  const cutoff = 1 / (2 * Math.PI * r * c);
  return [result('calc-rc-cutoff', 'RC cutoff frequency', 'f꜀ = 1 / (2πRC)', cutoff, 'Hz', 'CALCULATED · ideal R and C', 'Does not include component tolerance, source resistance, load, or parasitic effects.', [
    { name: 'R', value: resistor.value, ref: resistor.ref }, { name: 'C', value: capacitor.value, ref: capacitor.ref },
  ])];
}

function dividerCalculation(circuit) {
  const parts = circuit.parts, source = sourceOf(parts), resistors = parts.filter((part) => part.type === 'resistor');
  if (!source || resistors.length !== 2 || parts.length !== 3 || !['battery', 'dc_source'].includes(source.type)) return [];
  const supplyNet = net(source, 'p'), upper = resistors.find((part) => net(part, 'a') === supplyNet);
  if (!upper) return [];
  const middle = net(upper, 'b'), lower = resistors.find((part) => part !== upper && net(part, 'a') === middle && net(part, 'b') === circuit.ground);
  if (!lower || net(source, 'n') !== circuit.ground) return [];
  const voltage = source.value.si, r1 = upper.value.si, r2 = lower.value.si;
  if (!(voltage >= 0 && r1 > 0 && r2 > 0)) return [];
  const current = voltage / (r1 + r2), output = current * r2;
  const calculations = [
    result('calc-divider-output', 'Ideal midpoint voltage', 'VOUT = VS × R2 / (R1 + R2)', output, 'V', 'CALCULATED · ideal divider', 'No meter loading, tolerance, temperature, or source impedance.', [
      { name: 'VS', value: source.value, ref: source.ref }, { name: 'R1', value: upper.value, ref: upper.ref }, { name: 'R2', value: lower.value, ref: lower.ref },
    ]),
    result('calc-divider-current', 'Divider current', 'I = VS / (R1 + R2)', current, 'A', 'CALCULATED · ideal divider', 'Ideal series resistance only.', [{ name: 'VS', value: source.value, ref: source.ref }]),
    result('calc-r1-power', `${upper.ref} power`, 'P = I²R', current ** 2 * r1, 'W', 'CALCULATED · ideal divider', 'Compare with the supplied rating; this is not a thermal measurement.', [{ name: 'I', value: current, unit: 'A', ref: 'calc-divider-current' }]),
    result('calc-r2-power', `${lower.ref} power`, 'P = I²R', current ** 2 * r2, 'W', 'CALCULATED · ideal divider', 'Compare with the supplied rating; this is not a thermal measurement.', [{ name: 'I', value: current, unit: 'A', ref: 'calc-divider-current' }]),
  ];
  checkRating(calculations[2], upper.rating, 'power_W');
  checkRating(calculations[3], lower.rating, 'power_W');
  return calculations;
}

function ledCalculation(circuit) {
  const parts = circuit.parts, source = sourceOf(parts), resistor = parts.find((part) => part.type === 'resistor'), led = parts.find((part) => part.type === 'led');
  if (!source || !resistor || !led || parts.length !== 3 || net(resistor, 'a') !== net(source, 'p') || net(led, 'a') !== net(resistor, 'b') || net(led, 'k') !== circuit.ground) return [];
  let forward;
  try { forward = parseQuantity(led.properties?.forward_voltage, 'voltage'); } catch { forward = null; }
  if (!forward) return [{ id: 'calc-led-current', label: 'LED current', formula: 'I = (VS − VF) / R', value: null, unit: 'A', evidence: 'NOT CHECKED', status: 'NOT CHECKED', limitations: 'Provide D1.properties.forward_voltage with provenance; no forward voltage is guessed.', inputs: [] }];
  const current = (source.value.si - forward.si) / resistor.value.si;
  const calculations = [
    result('calc-led-current', 'LED current from stated forward voltage', 'I = (VS − VF) / R', current, 'A', 'CALCULATED FROM USER ASSUMPTION', 'VF is not a datasheet value unless its provenance says so. Negative current means the stated supply cannot forward-bias the LED.', [
      { name: 'VS', value: source.value, ref: source.ref }, { name: 'VF', value: forward, ref: led.ref }, { name: 'R', value: resistor.value, ref: resistor.ref },
    ]),
    result('calc-led-resistor-power', `${resistor.ref} power`, 'P = I²R', current ** 2 * resistor.value.si, 'W', 'CALCULATED FROM USER ASSUMPTION', 'Ideal calculation only; confirm VF and ratings before construction.', [{ name: 'I', value: current, unit: 'A', ref: 'calc-led-current' }]),
  ];
  checkRating(calculations[0], led.rating, 'current_max_A');
  checkRating(calculations[1], resistor.rating, 'power_W');
  return calculations;
}

export function calculateCircuit(input) {
  const report = validateCircuit(input);
  if (!report.ok) return [];
  const circuit = report.circuit;
  return [...rcCalculation(circuit), ...dividerCalculation(circuit), ...ledCalculation(circuit)];
}

export function formatCalculated(value, unit) {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'UNKNOWN';
  const absolute = Math.abs(value);
  if (unit === 'Hz' && absolute >= 1000) return `${Number((value / 1000).toPrecision(5))} kHz`;
  if (unit === 'A' && absolute < 0.001) return `${Number((value * 1000).toPrecision(5))} mA`;
  if (unit === 'V' && absolute < 0.001) return `${Number((value * 1000).toPrecision(5))} mV`;
  return `${Number(value.toPrecision(6))} ${unit}`;
}
