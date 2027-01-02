// Only what is needed to place parts on a schematic and draw it.
import React from "react";
import { Circuit } from "@tscircuit/core";
import { convertCircuitJsonToSchematicSvg } from "circuit-to-svg";

// elements: [tag, props][]
export async function draw(elements) {
  const circuit = new Circuit();
  circuit.add(React.createElement("board", { routingDisabled: true, schAutoLayoutEnabled: true },
    elements.map(([tag, props], i) => React.createElement(tag, { key: i, ...props }))));
  await circuit.renderUntilSettled();
  return convertCircuitJsonToSchematicSvg(circuit.getCircuitJson(), { grid: false });
}
