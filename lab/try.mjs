import {setup, checkTargets} from './test/common.mjs';
const {bench, circuits} = await setup();
for (const c of circuits) {
  if (process.argv[2] && !process.argv.slice(2).includes(c.id)) continue;
  const t = Date.now();
  console.log('##', c.id, (await checkTargets(bench(c.id))).map((r) => `${r.id}=${r.value}${r.ok ? '' : '✗'}${r.error ? ' ' + r.error : ''}`).join(' '), `${Date.now() - t}ms`);
}
