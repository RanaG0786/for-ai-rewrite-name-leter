// stdin: JSON list of netlists. stdout: JSON list of {names, data:[[...]]}; complex values as [re, im].
import {Simulation} from 'eecircuit-engine';
import fs from 'fs';
const nets = JSON.parse(fs.readFileSync(0, 'utf8'));
const sim = new Simulation();
await sim.start();
const out = [];
for (const net of nets) {
  sim.setNetList(net);
  const r = await sim.runSim();
  if (!r || !r.numPoints) { out.push({error: sim.getError().join(' | ') || 'no data'}); continue; }
  out.push({names: r.variableNames.map(n => n.toLowerCase()),
    data: r.data.map(d => d.values.map(v => typeof v === 'number' ? v : [v.real, v.img]))});
}
process.stdout.write(JSON.stringify(out), () => process.exit(0));
