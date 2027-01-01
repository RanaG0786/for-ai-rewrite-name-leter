import test from 'node:test';
import assert from 'node:assert/strict';
import { getExample } from '../src/examples.js';
import { localPins, makeLayout, validateLayout } from '../src/layout.js';
import { parseDSL } from '../src/parser.js';
import { renderSchematic } from '../src/render.js';
import { renderPart } from '../src/symbols.js';
import { catalogVariants, getTscircuitVariant, libraryLocalPins, resolveLibraryPinMap, suggestedPartType } from '../src/tscircuit.js';
import { TSCIRCUIT_LIBRARY } from '../src/tscircuit-catalog.js';
import { renderLibraryPreview } from '../src/tscircuit-render.js';
import { validateCircuit } from '../src/validate.js';
import { roundTripSchematic } from '../src/roundtrip.js';

const sourceCommit = '964517cd52d0345f83ae27b111aa58aef052a995';

function genericPart(variant) {
  return {
    ref: 'X1', type: 'library_symbol', value: { text: 'catalog test' },
    pins: Object.fromEntries(variant.ports.map((port, index) => [`p${index + 1}`, `N${index + 1}`])),
    properties: {
      symbol_variant: variant.name,
      pinout: variant.ports.map((port, index) => ({ name: `p${index + 1}`, port: port.labels[0] })),
    },
    provenance: 'pinned catalog test',
  };
}

function loadedCircuit(parts) {
  return { schema: 'circuitlens/1', title: 'tscircuit integration test', revision: 'A', ground: 'GND', parts };
}

function batteryAndLoad(load) {
  return [
    { ref: 'V1', type: 'battery', value: { number: 9, unit: 'V' }, pins: { p: 'VCC', n: 'GND' }, provenance: 'test supply' },
    load,
  ];
}

test('[W1] pinned catalog renders all 445 variants and supports an explicit complete pinout', () => {
  assert.equal(TSCIRCUIT_LIBRARY.source.commit, sourceCommit);
  assert.equal(TSCIRCUIT_LIBRARY.source.license, 'MIT');
  const variants = catalogVariants();
  assert.equal(variants.length, 445);
  for (const variant of variants) {
    const preview = renderLibraryPreview(variant);
    assert.doesNotMatch(preview, /NaN|undefined|Infinity/, variant.name);
    assert.match(preview, new RegExp(`data-symbol-preview="${variant.name}"`), variant.name);
    const part = genericPart(variant);
    const resolved = resolveLibraryPinMap(part, variant);
    assert.equal(resolved.ok, true, `${variant.name}: ${JSON.stringify(resolved.issues)}`);
    const pins = libraryLocalPins(part, variant);
    assert.equal(Object.keys(pins).length, variant.ports.length, variant.name);
    for (const point of Object.values(pins)) assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y), variant.name);
    const svg = renderPart(part, { ref: part.ref, type: part.type, x: 200, y: 200, rotation: 0, part }, { parts: [part] });
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/, variant.name);
    assert.match(svg, new RegExp(`data-symbol-variant="${variant.name}"`), variant.name);
  }
});

test('[W1] fixed aliases use actual ports and existing automatic routes stay landed', () => {
  const transistor = { type: 'npn', properties: { symbol_variant: 'npn_bipolar_transistor_right' } };
  const resolved = resolveLibraryPinMap(transistor, getTscircuitVariant('npn_bipolar_transistor_right'));
  assert.equal(resolved.ok, true);
  assert.deepEqual(resolved.mappings.map((mapping) => [mapping.pin, mapping.port.labels[0]]), [['B', '2'], ['C', '1'], ['E', '3']]);
  assert.deepEqual(Object.keys(localPins('npn', transistor)).sort(), ['B', 'C', 'E']);
  assert.equal(suggestedPartType(getTscircuitVariant('resistor_right')), 'resistor');
  assert.equal(suggestedPartType(getTscircuitVariant('opamp_with_power_right')), 'library_symbol');

  const input = structuredClone(getExample('divider').circuit);
  input.parts.find((part) => part.ref === 'R1').properties = { symbol_variant: 'resistor_right' };
  const report = validateCircuit(input);
  assert.equal(report.ok, true, JSON.stringify(report.errors));
  const layout = makeLayout(report.circuit);
  assert.equal(layout.mode, 'divider');
  assert.deepEqual(validateLayout(report.circuit, layout), []);
  const svg = renderSchematic(report.circuit, layout, { hash: report.hash });
  assert.match(svg, /data-symbol-variant="resistor_right"/);
  assert.doesNotMatch(svg, /NaN|undefined/);

  const vertical = structuredClone(getExample('divider').circuit);
  vertical.parts.find((part) => part.ref === 'R1').properties = { symbol_variant: 'resistor_up' };
  const verticalReport = validateCircuit(vertical);
  assert.equal(verticalReport.ok, true);
  assert.equal(makeLayout(verticalReport.circuit).mode, 'labeled-pin');

  const speakerInput = loadedCircuit([
    { ref: 'V1', type: 'battery', value: { number: 9, unit: 'V' }, pins: { p: 'VCC', n: 'GND' }, provenance: 'test supply' },
    { ref: 'R1', type: 'resistor', value: { number: 1, unit: 'kΩ' }, pins: { a: 'VCC', b: 'MID' }, provenance: 'test resistor' },
    { ref: 'SPK1', type: 'speaker', value: { number: 8, unit: 'Ω' }, pins: { a: 'MID', b: 'GND' }, properties: { symbol_variant: 'speaker_up' }, provenance: 'test speaker' },
  ]);
  const speakerReport = validateCircuit(speakerInput);
  assert.equal(speakerReport.ok, true, JSON.stringify(speakerReport.errors));
  assert.equal(makeLayout(speakerReport.circuit).mode, 'labeled-pin');

  const parsed = parseDSL('title: Mapped resistor\nR1 resistor "1k" a=VCC b=GND symbol_variant=resistor_right');
  assert.equal(parsed.errors.length, 0, JSON.stringify(parsed.errors));
  assert.equal(parsed.circuit.parts[0].properties.symbol_variant, 'resistor_right');
});

test('[W1] source-verified battery and inductor mappings preserve nets and routing', () => {
  let mappedVariants = 0;
  for (const [family, type, pins] of [
    ['battery', 'battery', ['p', 'n']],
    ['inductor', 'inductor', ['a', 'b']],
  ]) {
    const variants = catalogVariants().filter((variant) => variant.family === family);
    assert.equal(variants.length, family === 'battery' ? 6 : 4);
    for (const variant of variants) {
      mappedVariants += 1;
      assert.equal(suggestedPartType(variant), type, variant.name);
      const part = { type, properties: { symbol_variant: variant.name } };
      const resolved = resolveLibraryPinMap(part, variant);
      assert.equal(resolved.ok, true, `${variant.name}: ${JSON.stringify(resolved.issues)}`);
      assert.deepEqual(
        resolved.mappings.map((mapping) => [mapping.pin, mapping.port.labels[0]]),
        pins.map((pin, index) => [pin, String(index + 1)]),
        variant.name,
      );
      const local = libraryLocalPins(part, variant);
      assert.deepEqual(Object.keys(local).sort(), [...pins].sort(), variant.name);
      for (const point of Object.values(local)) assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y), variant.name);
    }
  }
  assert.equal(mappedVariants, 10);
  for (const name of ['opamp_no_power_right', 'opamp_with_power_right', 'potentiometer3_right', 'transformer_4_winding_right', 'current_source_right']) {
    assert.equal(suggestedPartType(getTscircuitVariant(name)), 'library_symbol', name);
  }

  const batteryInput = structuredClone(getExample('divider').circuit);
  const batterySource = batteryInput.parts.find((part) => part.ref === 'V1');
  batterySource.type = 'battery';
  batterySource.properties = { symbol_variant: 'battery_right' };
  const batteryReport = validateCircuit(batteryInput);
  assert.equal(batteryReport.ok, true, JSON.stringify(batteryReport.errors));
  const mappedBattery = batteryReport.circuit.parts.find((part) => part.ref === 'V1');
  const batteryBaseline = structuredClone(batteryInput);
  delete batteryBaseline.parts.find((part) => part.ref === 'V1').properties;
  const baselineBattery = validateCircuit(batteryBaseline).circuit.parts.find((part) => part.ref === 'V1');
  assert.deepEqual(mappedBattery.pins, baselineBattery.pins);
  assert.deepEqual(mappedBattery.value, baselineBattery.value);
  const batteryLayout = makeLayout(batteryReport.circuit);
  assert.equal(batteryLayout.mode, 'divider');
  assert.deepEqual(validateLayout(batteryReport.circuit, batteryLayout), []);
  assert.match(renderSchematic(batteryReport.circuit, batteryLayout), /data-symbol-variant="battery_right"/);

  const verticalBattery = structuredClone(batteryInput);
  verticalBattery.parts.find((part) => part.ref === 'V1').properties.symbol_variant = 'battery_up';
  const verticalBatteryReport = validateCircuit(verticalBattery);
  assert.equal(verticalBatteryReport.ok, true, JSON.stringify(verticalBatteryReport.errors));
  const verticalBatteryLayout = makeLayout(verticalBatteryReport.circuit);
  assert.equal(verticalBatteryLayout.mode, 'wired');
  assert.deepEqual(validateLayout(verticalBatteryReport.circuit, verticalBatteryLayout), []);
  const verticalBatterySvg = renderSchematic(verticalBatteryReport.circuit, verticalBatteryLayout, { hash: verticalBatteryReport.hash });
  const verticalBatteryRoundTrip = roundTripSchematic(verticalBatterySvg, verticalBatteryReport.circuit);
  assert.equal(verticalBatteryRoundTrip.ok, true, JSON.stringify(verticalBatteryRoundTrip.errors));

  const inductorInput = loadedCircuit([
    { ref: 'V1', type: 'battery', value: { number: 9, unit: 'V' }, pins: { p: 'IN', n: 'GND' }, provenance: 'test source' },
    { ref: 'L1', type: 'inductor', value: { number: 10, unit: 'mH' }, pins: { a: 'IN', b: 'MID' }, properties: { symbol_variant: 'inductor_right' }, provenance: 'test inductor' },
    { ref: 'R1', type: 'resistor', value: { number: 1, unit: 'kΩ' }, pins: { a: 'MID', b: 'GND' }, provenance: 'test load' },
  ]);
  const inductorReport = validateCircuit(inductorInput);
  assert.equal(inductorReport.ok, true, JSON.stringify(inductorReport.errors));
  const mappedInductor = inductorReport.circuit.parts.find((part) => part.ref === 'L1');
  const inductorBaseline = structuredClone(inductorInput);
  delete inductorBaseline.parts.find((part) => part.ref === 'L1').properties;
  const baselineInductor = validateCircuit(inductorBaseline).circuit.parts.find((part) => part.ref === 'L1');
  assert.deepEqual(mappedInductor.pins, baselineInductor.pins);
  assert.deepEqual(mappedInductor.value, baselineInductor.value);
  const inductorLayout = makeLayout(inductorReport.circuit);
  assert.equal(inductorLayout.mode, 'series');
  assert.deepEqual(validateLayout(inductorReport.circuit, inductorLayout), []);
  assert.match(renderSchematic(inductorReport.circuit, inductorLayout), /data-symbol-variant="inductor_right"/);

  const reversedInductor = structuredClone(inductorInput);
  reversedInductor.parts.find((part) => part.ref === 'L1').properties.symbol_variant = 'inductor_left';
  const reversedReport = validateCircuit(reversedInductor);
  assert.equal(reversedReport.ok, true, JSON.stringify(reversedReport.errors));
  assert.equal(makeLayout(reversedReport.circuit).mode, 'labeled-pin');
});

test('[W1] generic symbols validate only with a complete explicit port mapping', () => {
  const variant = getTscircuitVariant('resistor_right');
  const load = genericPart(variant);
  load.pins = { a: 'VCC', b: 'GND' };
  load.properties.pinout = [{ name: 'a', port: '1' }, { name: 'b', port: '2' }];
  const input = loadedCircuit(batteryAndLoad(load));
  const report = validateCircuit(input);
  assert.equal(report.ok, true, JSON.stringify(report.errors));
  const layout = makeLayout(report.circuit);
  assert.equal(layout.mode, 'labeled-pin');
  assert.deepEqual(validateLayout(report.circuit, layout), []);
  assert.match(renderSchematic(report.circuit, layout), /data-symbol-source="tscircuit"/);

  const missing = structuredClone(input);
  missing.parts[1].properties.pinout.pop();
  assert.ok(validateCircuit(missing).errors.some((error) => error.rule === 'LIB-002'));
  const unknown = structuredClone(input);
  unknown.parts[1].properties.pinout[0].port = 'not-a-port';
  assert.ok(validateCircuit(unknown).errors.some((error) => error.rule === 'LIB-002'));
  const missingVariant = structuredClone(input);
  delete missingVariant.parts[1].properties.symbol_variant;
  assert.ok(validateCircuit(missingVariant).errors.some((error) => error.rule === 'LIB-001'));
});

test('[W1] port-less artwork and incompatible fixed mappings fail closed', () => {
  const usb = genericPart(getTscircuitVariant('usbc'));
  usb.pins = {};
  usb.properties.pinout = [];
  const resistor = { ref: 'R1', type: 'resistor', value: { number: 1, unit: 'kΩ' }, pins: { a: 'VCC', b: 'GND' }, provenance: 'test load' };
  const input = loadedCircuit([...batteryAndLoad(resistor), usb]);
  const report = validateCircuit(input);
  assert.equal(report.ok, true, JSON.stringify(report.errors));
  assert.match(renderSchematic(report.circuit, makeLayout(report.circuit)), /data-symbol-variant="usbc"/);

  const incompatible = structuredClone(getExample('divider').circuit);
  incompatible.parts.find((part) => part.ref === 'V1').properties = { symbol_variant: 'battery_right' };
  const invalid = validateCircuit(incompatible);
  assert.equal(invalid.ok, false);
  assert.ok(invalid.errors.some((error) => error.rule === 'LIB-002'));

  const source = { ref: 'V1', type: 'battery', value: { number: 9, unit: 'V' }, pins: { p: 'VCC', n: 'GND' }, provenance: 'test source' };
  const explicitSource = {
    ref: 'X1', type: 'library_symbol', value: { text: 'Explicit library symbol' }, pins: { left: 'VCC', right: 'GND' },
    properties: { symbol_variant: 'resistor_right', pinout: [{ name: 'left', port: '1' }, { name: 'right', port: '2' }] }, provenance: 'explicit library mapping',
  };
  const fixedSource = {
    ref: 'I1', type: 'current_source', value: { number: 0.001, unit: 'A' }, pins: { p: 'VCC', n: 'LED_A' },
    properties: { symbol_variant: 'current_source_right', pinout: [{ name: 'p', port: '1' }, { name: 'n', port: '2' }] }, provenance: 'explicit fixed-type mapping',
  };
  const fixedInput = loadedCircuit([fixedSource, resistor, { ref: 'D1', type: 'led', value: { text: 'red' }, pins: { a: 'LED_A', k: 'GND' }, provenance: 'test LED' }]);
  assert.equal(validateCircuit(fixedInput).ok, true);
  const explicitInput = loadedCircuit([source, explicitSource]);
  const explicitReport = validateCircuit(explicitInput);
  assert.equal(explicitReport.ok, true, JSON.stringify(explicitReport.errors));
  assert.equal(resolveLibraryPinMap(explicitSource, getTscircuitVariant('current_source_right')).ok, true);
  assert.deepEqual(Object.keys(localPins('library_symbol', explicitSource)).sort(), ['left', 'right']);
  const badOverride = structuredClone(explicitSource);
  badOverride.properties.pinout[0].name = 'not-a-library-pin';
  const badOverrideReport = validateCircuit(loadedCircuit([source, badOverride]));
  assert.equal(badOverrideReport.ok, false);
  assert.ok(badOverrideReport.errors.some((error) => error.rule === 'PIN-001'));
  assert.ok(badOverrideReport.errors.some((error) => error.rule === 'PIN-002'));
});
