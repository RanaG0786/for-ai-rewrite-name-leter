export const EXAMPLES = [
  {
    id: 'led', label: 'LED driver', short: '9 V · series LED',
    text: 'A 9V battery powers a red LED through a 330 ohm resistor in series.',
    circuit: {
      schema: 'circuitlens/1', title: '9 V LED driver', revision: 'A',
      description: 'A low-voltage series LED example. The forward voltage is an explicit example assumption, not a datasheet claim.',
      ground: 'GND',
      source: { type: 'built-in example', reference: 'CircuitLens LED example; illustrative only' },
      parts: [
        { ref: 'V1', type: 'battery', value: { number: 9, unit: 'V' }, pins: { p: 'VCC', n: 'GND' }, purpose: 'Supplies the series LED circuit', rating: { voltage_V: 12 }, provenance: 'User-supplied example value' },
        { ref: 'R1', type: 'resistor', value: { number: 330, unit: 'Ω' }, pins: { a: 'VCC', b: 'LED_A' }, purpose: 'Limits LED current', rating: { power_W: 0.25 }, provenance: 'User-supplied example value' },
        { ref: 'D1', type: 'led', value: { text: 'red' }, pins: { a: 'LED_A', k: 'GND' }, purpose: 'Indicates that current is flowing', rating: { current_max_A: 0.02 }, provenance: 'User-supplied example; forward voltage is an explicit assumption', properties: { forward_voltage: { number: 2, unit: 'V', provenance: 'Example assumption — confirm with the LED datasheet' } } },
      ],
      questions: ['Confirm the LED forward voltage and maximum current with its datasheet before building.'],
    },
  },
  {
    id: 'rc', label: 'RC low-pass', short: '1 kΩ · 100 nF',
    text: 'An RC low pass filter with a 1k resistor and a 100nF capacitor, driven by a 1V AC source.',
    circuit: {
      schema: 'circuitlens/1', title: 'RC low-pass filter', revision: 'A',
      description: 'A first-order RC low-pass filter with an explicit AC source and example transient waveform.',
      ground: 'GND', source: { type: 'built-in example', reference: 'CircuitLens RC example; ideal components' },
      parts: [
        { ref: 'V1', type: 'ac_source', value: { number: 1, unit: 'V' }, pins: { p: 'IN', n: 'GND' }, purpose: 'Provides the input signal', provenance: 'User-supplied example source', waveform: { type: 'pulse', unit: 's', initial: 0, high: 1, delay: 0, rise: 0.001, fall: 0.001, width: 0.01, period: 0.02, provenance: 'User-supplied example waveform' } },
        { ref: 'R1', type: 'resistor', value: { number: 1, unit: 'kΩ' }, pins: { a: 'IN', b: 'OUT' }, purpose: 'Series resistor of the RC filter', rating: { power_W: 0.25 }, provenance: 'User-supplied example value' },
        { ref: 'C1', type: 'capacitor', value: { number: 100, unit: 'nF' }, pins: { a: 'OUT', b: 'GND' }, purpose: 'Shunts high frequencies to ground', rating: { voltage_V: 25 }, provenance: 'User-supplied example value' },
      ],
      simulation: { ac: { start_Hz: 10, stop_Hz: 100000, points_per_decade: 100 }, transient: { step_s: 0.0001, stop_s: 0.02 } },
      questions: ['Ideal R and C are used; real component tolerances and parasitics are not modelled.'],
    },
  },
  {
    id: 'divider', label: 'Voltage divider', short: '12 V · 10k / 20k',
    text: 'A 12V voltage divider with a 10k resistor and a 20k resistor.',
    circuit: {
      schema: 'circuitlens/1', title: '12 V voltage divider', revision: 'A',
      description: 'Two resistors in series across a 12 V source; OUT is the midpoint.',
      ground: 'GND', source: { type: 'built-in example', reference: 'CircuitLens divider example; ideal components' },
      parts: [
        { ref: 'V1', type: 'dc_source', value: { number: 12, unit: 'V' }, pins: { p: 'VCC', n: 'GND' }, purpose: 'Supplies the divider', provenance: 'User-supplied example value' },
        { ref: 'R1', type: 'resistor', value: { number: 10, unit: 'kΩ' }, pins: { a: 'VCC', b: 'OUT' }, purpose: 'Upper divider resistor', rating: { power_W: 0.25 }, provenance: 'User-supplied example value' },
        { ref: 'R2', type: 'resistor', value: { number: 20, unit: 'kΩ' }, pins: { a: 'OUT', b: 'GND' }, purpose: 'Lower divider resistor; OUT is measured across this resistor', rating: { power_W: 0.25 }, provenance: 'User-supplied example value' },
      ],
      questions: ['The calculated midpoint is ideal and does not include meter loading or resistor tolerance.'],
    },
  },
];

const complexCircuit = {
  schema: 'circuitlens/1', title: 'Two-stage RC filter with load', revision: 'A',
  description: 'An ideal demonstration circuit with two cascaded RC stages and a resistive load.',
  ground: 'GND', source: { type: 'built-in example', reference: 'CircuitLens complex RC demonstration; ideal components' },
  parts: [
    { ref: 'V1', type: 'ac_source', value: { number: 1, unit: 'V' }, pins: { p: 'IN', n: 'GND' }, purpose: 'Provides the input signal', provenance: 'User-supplied example source', waveform: { type: 'pulse', unit: 's', initial: 0, high: 1, delay: 0, rise: 0.001, fall: 0.001, width: 0.01, period: 0.02, provenance: 'User-supplied example waveform' } },
    { ref: 'R1', type: 'resistor', value: { number: 1, unit: 'kΩ' }, pins: { a: 'IN', b: 'STAGE1' }, purpose: 'First series resistor', rating: { power_W: 0.25 }, provenance: 'User-supplied example value' },
    { ref: 'C1', type: 'capacitor', value: { number: 100, unit: 'nF' }, pins: { a: 'STAGE1', b: 'GND' }, purpose: 'First shunt capacitor', rating: { voltage_V: 25 }, provenance: 'User-supplied example value' },
    { ref: 'R2', type: 'resistor', value: { number: 2, unit: 'kΩ' }, pins: { a: 'STAGE1', b: 'OUT' }, purpose: 'Couples the first stage to the output', rating: { power_W: 0.25 }, provenance: 'User-supplied example value' },
    { ref: 'C2', type: 'capacitor', value: { number: 47, unit: 'nF' }, pins: { a: 'OUT', b: 'GND' }, purpose: 'Second shunt capacitor', rating: { voltage_V: 25 }, provenance: 'User-supplied example value' },
    { ref: 'R3', type: 'resistor', value: { number: 10, unit: 'kΩ' }, pins: { a: 'OUT', b: 'GND' }, purpose: 'Represents a resistive load', rating: { power_W: 0.25 }, provenance: 'User-supplied example value' },
  ],
  simulation: { ac: { start_Hz: 10, stop_Hz: 100000, points_per_decade: 100 }, transient: { step_s: 0.0001, stop_s: 0.02 } },
  questions: ['Ideal components are used; loading, tolerances, and parasitics are not modelled.'],
};

export const COMPLEX_EXAMPLE = {
  id: 'complex-rc', label: 'Complex RC', short: '6 parts · 4 nets', mode: 'json',
  text: JSON.stringify(complexCircuit), circuit: complexCircuit,
};
export const ALL_EXAMPLES = [...EXAMPLES, COMPLEX_EXAMPLE];

export function getExample(id) {
  return ALL_EXAMPLES.find((example) => example.id === id);
}
