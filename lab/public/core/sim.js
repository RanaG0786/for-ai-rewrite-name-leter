// Thin wrapper over eecircuit-engine (ngspice compiled to WebAssembly). Works in Node and in a Web Worker.
export async function createSim(Simulation) {
  const engine = new Simulation();
  await engine.start();
  let queue = Promise.resolve();
  const once = async (net) => {
    engine.setNetList(net);
    const r = await engine.runSim();
    // A run that aborts or cannot write leaves the PREVIOUS circuit's results in place, so never return them.
    const errors = engine.getError().join(' | ');
    if (!r || !r.numPoints || /no writable vector|simulation\(s\) aborted/i.test(errors)) throw new Error('ngspice: ' + (errors || 'no data'));
    const out = {points: r.numPoints};
    r.variableNames.forEach((name, i) => {
      const v = r.data[i].values;
      out[name.toLowerCase()] = typeof v[0] === 'number'
        ? Float64Array.from(v)
        : {re: Float64Array.from(v, (c) => c.real), im: Float64Array.from(v, (c) => c.img)};
    });
    return out;
  };
  // One engine instance, so runs are serialised.
  return (net) => (queue = queue.catch(() => {}).then(() => once(net)));
}
