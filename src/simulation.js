import { circuitHash } from './model.js';
import { exportSpice } from './export.js';

function numericValue(value, complex = false) {
  if (typeof value === 'number') return value;
  if (value && typeof value === 'object') {
    if (complex) return Math.hypot(value.real || 0, value.img || 0);
    return value.real ?? value.img ?? 0;
  }
  return 0;
}

function normalizeResult(raw, spice, analysis) {
  const xVariable = raw.data.find((item) => item.type === 'frequency' || item.type === 'time');
  const x = xVariable ? xVariable.values.map((value) => numericValue(value)) : [];
  const traces = raw.data.filter((item) => item !== xVariable).map((item) => {
    let name = item.name;
    const voltage = item.name.match(/^v\((.+)\)$/i);
    if (voltage) {
      const original = Object.entries(spice.nodeMap).find(([, node]) => node.toLowerCase() === voltage[1].toLowerCase())?.[0];
      if (original) name = `v(${original})`;
    }
    return { name, type: item.type, values: item.values.map((value) => numericValue(value, raw.dataType === 'complex')) };
  });
  const command = raw.header.match(/Command:\s*([^\n]+)/)?.[1] || 'ngspice';
  // ngspice writes the current time into every result. Keep the evidence, but
  // remove that volatile field so identical circuits have reproducible exports.
  const normalizedRaw = { ...raw, header: raw.header.replace(/^Date:[^\n]*$/m, 'Date: <normalized>') };
  return {
    ok: true, status: 'SIMULATED', analysis,
    engine: `${command} · eecircuit-engine 2.2.0 · local WebAssembly`,
    circuitHash: spice.circuitHash, deckHash: circuitHash({ deck: spice.deck }), nodeMap: spice.nodeMap,
    x, xLabel: xVariable?.type === 'frequency' ? 'Frequency (Hz)' : xVariable?.type === 'time' ? 'Time (s)' : 'Point',
    traces, raw: normalizedRaw,
  };
}

export async function runSimulation(input, analysis = 'op') {
  const spice = exportSpice(input, analysis);
  if (!spice.ok) return { ok: false, status: 'NOT RUN', analysis, errors: spice.errors, deck: spice.deck || null };
  try {
    const { Simulation } = await import('eecircuit-engine');
    const simulation = new Simulation();
    await simulation.start();
    simulation.setNetList(spice.deck);
    const raw = await simulation.runSim();
    if (!raw?.data || !raw?.header) throw new Error('The engine returned no readable result data.');
    return normalizeResult(raw, spice, analysis);
  } catch (error) {
    return { ok: false, status: 'NOT RUN', analysis, errors: [error?.stack || error?.message || String(error)], deck: spice.deck, circuitHash: spice.circuitHash };
  }
}
