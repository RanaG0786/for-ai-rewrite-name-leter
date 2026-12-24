// tscircuit: automatic schematic layout (no schX/schY given), then count errors it reports
const fs = require('fs'); const React = require('react')
const [els, out] = process.argv.slice(2)
;(async () => {
  const { Circuit } = await import('@tscircuit/core')
  const { convertCircuitJsonToSchematicSvg } = await import('circuit-to-svg')
  const h = React.createElement
  const kids = eval('[' + fs.readFileSync(els, 'utf8') + ']')
  const c = new Circuit({ platform: { pcbDisabled: true } })
  c.add(h('board', { routingDisabled: true }, ...kids))
  await c.renderUntilSettled()
  const json = c.getCircuitJson()
  const bad = json.filter(e => /error/.test(e.type))
  console.log('errors:', bad.length, [...new Set(bad.map(e => e.type))].join(','), (bad[0]?.message || '').slice(0, 200))
  console.log('net labels:', json.filter(e => e.type === 'schematic_net_label').length,
    'traces:', json.filter(e => e.type === 'schematic_trace').length)
  fs.writeFileSync(out, convertCircuitJsonToSchematicSvg(json))
})().catch(e => { console.log('FAILED', e.message.slice(0, 400)); process.exit(1) })
