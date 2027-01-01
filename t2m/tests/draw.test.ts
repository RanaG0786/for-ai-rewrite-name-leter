import { describe, expect, test } from "vitest";
import { draw } from "../src/core/draw.ts";
import { makeDeck } from "../src/core/spice.ts";
import { validate } from "../src/core/validate.ts";
import { example } from "./helpers.ts";

const load = (name: string) => validate(example(name)).circuit!;

describe("drawing", () => {
  test("[D4] every part is drawn once and in SPICE, and drawing twice gives the same bytes", () => {
    for (const name of ["divider", "lowpass"]) {
      const c = load(name), d = draw(c);
      expect(d.parts.map((p) => p.ref).sort()).toEqual(c.parts.map((p) => p.ref).sort());
      expect(d.svg.match(/data-ref=/g)).toHaveLength(c.parts.length);
      expect(Object.keys(makeDeck(c).name)).toHaveLength(c.parts.length);
      expect(draw(load(name)).svg).toBe(d.svg);
    }
  });
  test("[D3] drawn wires join exactly the pins of each net", () => {
    const c = load("divider"), d = draw(c);
    const columns = d.parts.flatMap((p) => Object.entries(p.pins).map(([pin, at]) => ({ x: at.x, key: `${p.ref}.${pin}` })));
    expect(new Set(columns.map((p) => p.x)).size).toBe(columns.length); // no two wires share a column
    for (const net of c.nets) {
      const rail = d.nets.find((r) => r.net === net.name)!;
      expect(rail.drops.map((x) => columns.find((p) => p.x === x)!.key).sort()).toEqual([...net.pins].sort());
    }
  });
});
