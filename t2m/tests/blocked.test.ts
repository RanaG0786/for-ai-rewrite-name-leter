// A wrong drawing from the elkjs fallback must never leave the app, and the screen must say why.
// elkjs is not known to be wrong, so the test damages its answer: one wire is lost.
import ELK from "elkjs/lib/elk.bundled.js";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { answer } from "../src/app/answer.ts";
import { Results } from "../src/app/Results.tsx";
import { drawAny, useLayoutEngine } from "../src/core/flow.ts";
import { checkDrawing } from "../src/core/roundtrip.ts";
import { validate } from "../src/core/validate.ts";
import { ngspice } from "../src/engine.ts";

const text = readFileSync(new URL("./fixtures/elk-fallback.json", import.meta.url), "utf8");
const circuit = validate(JSON.parse(text)).circuit!;
const real = new ELK();
let calls = 0;
const engine = (loseWire: boolean) => useLayoutEngine({
  layout: async (graph: Parameters<typeof real.layout>[0]) => {
    calls++;
    const laid = await real.layout(graph);
    if (loseWire) laid.edges![0]!.sections = [];
    return laid;
  },
} as unknown as InstanceType<typeof ELK>);

describe("the elkjs fallback is checked", () => {
  test("[W1] control: the untouched fallback draws this circuit correctly", async () => {
    engine(false);
    calls = 0;
    const d = await drawAny(circuit);
    expect(calls).toBeGreaterThan(0); // it really is the fallback
    expect(checkDrawing(circuit, d.svg)).toEqual([]);
  });

  test("[W1] a wrong fallback drawing is not returned", async () => {
    engine(true);
    await expect(drawAny(circuit)).rejects.toThrow(/leaves .* apart from its net/);
  });

  test("[W1] nothing is exported and the screen says why", async () => {
    engine(true);
    const got = await answer(text, ngspice());
    expect(got.built).toBeNull();
    const screen = renderToStaticMarkup(createElement(Results, { answer: got }));
    expect(screen).toContain("Drawing blocked");
    expect(screen).toContain("Nothing was exported");
    expect(screen).toMatch(/leaves .* apart from its net/);
    expect(screen).not.toContain("download=");
    expect(screen).not.toContain("The app failed");
  });
});
