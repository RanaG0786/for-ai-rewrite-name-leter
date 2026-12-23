// REPORT_10/11 candidate: tscircuit headless — code -> circuit-json -> schematic SVG
import { Circuit, Board, Resistor, Capacitor, VoltageSource, Led, Trace } from "@tscircuit/core"
import { convertCircuitJsonToSchematicSvg } from "circuit-to-svg"
import { writeFileSync } from "fs"

const circuit = new Circuit()
const board = new Board({ width: "40mm", height: "24mm" })
circuit.add(board)

const V1 = new VoltageSource({ name: "V1", voltage: "5V", schX: -30, schY: 0 })
const R1 = new Resistor({ name: "R1", resistance: "1k", schX: -8, schY: -16 })
const L1 = new Led({ name: "L1", schX: 16, schY: -16 })
const R2 = new Resistor({ name: "R2", resistance: "2k", schX: 30, schY: 0 })
for (const c of [V1, R1, L1, R2]) board.add(c)

const link = (from, to) => board.add(new Trace({ width: "0.2mm", from, to }))
link(".V1 > .pin1", ".R1 > .pin1")
link(".R1 > .pin2", ".L1 > .pin1")
link(".L1 > .pin2", ".R2 > .pin1")
link(".R2 > .pin2", ".V1 > .pin2")

let json = circuit.getCircuitJson()
if (json?.then) json = await json

const counts = {}
for (const e of json) counts[e.type] = (counts[e.type] || 0) + 1
console.log("elements:", json.length)
console.log("warnings/errors:", JSON.stringify(Object.fromEntries(Object.entries(counts).filter(([k]) => /warning|error/.test(k)))))
console.log("schematic ports:", counts.schematic_port, "schematic components:", counts.schematic_component)

const svg = convertCircuitJsonToSchematicSvg(json, { width: 1200, height: 600 })
writeFileSync("divider_schematic.svg", svg)
console.log("wrote divider_schematic.svg", svg.length, "bytes")
