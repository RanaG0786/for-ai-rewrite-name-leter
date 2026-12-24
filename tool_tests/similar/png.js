// svg -> png on white, at most 1600 px wide or tall
const { Resvg } = require('@resvg/resvg-js'); const fs = require('fs')
const [src, dst] = process.argv.slice(2); const svg = fs.readFileSync(src, 'utf8')
const o = { background: 'white', font: { loadSystemFonts: true, defaultFontFamily: 'DejaVu Sans' } }
const s = new Resvg(svg, o); const fit = s.width >= s.height ? { mode: 'width', value: 1600 } : { mode: 'height', value: 1600 }
fs.writeFileSync(dst, new Resvg(svg, { ...o, fitTo: fit }).render().asPng())
