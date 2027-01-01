import test from 'node:test';
import assert from 'node:assert/strict';
import { validateLayout } from '../src/layout.js';
import { junctionDots, renderSchematic } from '../src/render.js';

function point(x, y) { return { x, y }; }

function terminal(ref, net, x, y, rotation = 0) {
  const part = { ref, type: 'testpoint', value: { text: ref }, pins: { 1: net }, provenance: 'W3 geometry test' };
  return {
    part,
    placement: { ref, type: 'testpoint', x: x + (rotation === 180 ? -60 : 60), y, rotation, part },
  };
}

function crossingFixture({ sameNet = false } = {}) {
  const terminals = [
    terminal('TP1', 'A', 0, 100, 180),
    terminal('TP2', 'A', 200, 100),
    terminal('TP3', sameNet ? 'A' : 'B', 100, 50),
    terminal('TP4', sameNet ? 'A' : 'B', 100, 150),
  ];
  const circuit = { title: 'W3 crossing fixture', revision: 'A', ground: 'GND', parts: terminals.map((item) => item.part) };
  const layout = {
    mode: 'wired', width: 300, height: 250,
    placements: terminals.map((item) => item.placement),
    wires: [
      { net: 'A', points: [point(0, 100), point(200, 100)] },
      { net: sameNet ? 'A' : 'B', points: [point(100, 50), point(100, 150)] },
    ],
    grounds: [],
  };
  return { circuit, layout };
}

function teeFixture() {
  const terminals = [
    terminal('TP1', 'A', 0, 100, 180),
    terminal('TP2', 'A', 200, 100),
    terminal('TP3', 'A', 100, 150),
  ];
  const circuit = { title: 'W3 tee fixture', revision: 'A', ground: 'GND', parts: terminals.map((item) => item.part) };
  return {
    circuit,
    layout: {
      mode: 'wired', width: 300, height: 250,
      placements: terminals.map((item) => item.placement),
      wires: [
        { net: 'A', points: [point(0, 100), point(200, 100)] },
        { net: 'A', points: [point(100, 100), point(100, 150)] },
      ],
      grounds: [],
    },
  };
}

function hasRule(errors, rule) { return errors.some((error) => error.rule === rule); }

test('[W3] every wire segment is horizontal or vertical and diagonal wires fail closed', () => {
  const { circuit, layout } = crossingFixture();
  layout.wires[0].points = [point(0, 100), point(100, 150), point(200, 100)];
  const errors = validateLayout(circuit, layout);
  assert.ok(hasRule(errors, 'LAY-002'), JSON.stringify(errors));
  assert.throws(() => renderSchematic(circuit, layout), /invalid layout/);
});

test('[W3] a crossing without a dot is not joined', () => {
  const sameNet = crossingFixture({ sameNet: true });
  const errors = validateLayout(sameNet.circuit, sameNet.layout);
  assert.ok(hasRule(errors, 'LAY-004'), JSON.stringify(errors));
  assert.equal(junctionDots(sameNet.layout, sameNet.circuit).length, 0);

  const differentNets = crossingFixture();
  assert.deepEqual(validateLayout(differentNets.circuit, differentNets.layout), []);
  assert.equal(junctionDots(differentNets.layout, differentNets.circuit).length, 0);
  assert.doesNotMatch(renderSchematic(differentNets.circuit, differentNets.layout), /class="junction"/);
});

test('[W3] wires through terminal artwork bodies are rejected', () => {
  const { circuit, layout } = crossingFixture();
  // Keep the pin at (0, 100), but put the testpoint circle on the wire.
  layout.placements[0] = { ...layout.placements[0], x: 60, rotation: 0 };
  const errors = validateLayout(circuit, layout);
  assert.ok(hasRule(errors, 'LAY-014'), JSON.stringify(errors));
  assert.throws(() => renderSchematic(circuit, layout), /invalid layout/);
});

test('[W3] a dot joins a same-net crossing and is rendered', () => {
  const { circuit, layout } = crossingFixture({ sameNet: true });
  layout.junctions = [{ x: 100, y: 100 }];
  assert.deepEqual(validateLayout(circuit, layout), []);
  assert.deepEqual(junctionDots(layout, circuit), [{ x: 100, y: 100, net: 'A' }]);
  const svg = renderSchematic(circuit, layout);
  assert.match(svg, /class="junction" data-net="A" cx="100" cy="100"/);
});

test('[W3] a dot cannot join different nets', () => {
  const { circuit, layout } = crossingFixture();
  layout.junctions = [{ x: 100, y: 100 }];
  const errors = validateLayout(circuit, layout);
  assert.ok(hasRule(errors, 'LAY-013'), JSON.stringify(errors));
  assert.throws(() => renderSchematic(circuit, layout), /invalid layout/);
});

test('[W3] a same-net tee is connected and receives a junction dot', () => {
  const { circuit, layout } = teeFixture();
  assert.deepEqual(validateLayout(circuit, layout), []);
  assert.deepEqual(junctionDots(layout, circuit), [{ x: 100, y: 100, net: 'A' }]);
  assert.match(renderSchematic(circuit, layout), /class="junction" data-net="A" cx="100" cy="100"/);
});

test('[W3] polyline vertices do not turn an undotted crossing into a join', () => {
  const { circuit, layout } = crossingFixture({ sameNet: true });
  layout.wires[0].points = [point(0, 100), point(100, 100), point(200, 100)];
  layout.wires[1].points = [point(100, 50), point(100, 100), point(100, 150)];
  assert.ok(hasRule(validateLayout(circuit, layout), 'LAY-004'));
  assert.equal(junctionDots(layout, circuit).length, 0);
  layout.junctions = [{ x: 100, y: 100 }];
  assert.deepEqual(validateLayout(circuit, layout), []);
  assert.deepEqual(junctionDots(layout, circuit), [{ x: 100, y: 100, net: 'A' }]);
});

test('[W3] malformed, off-wire, and mislabeled dots fail closed', () => {
  const { circuit, layout } = crossingFixture({ sameNet: true });
  for (const junctions of [{}, [{ x: 999, y: 999 }], [{ x: 100, y: 100, net: 'B' }]]) {
    const invalid = { ...layout, junctions };
    assert.ok(hasRule(validateLayout(circuit, invalid), 'LAY-013'), JSON.stringify(junctions));
    assert.throws(() => renderSchematic(circuit, invalid), /invalid layout/);
  }
});
