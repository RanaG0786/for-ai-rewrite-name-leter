// Switching-regulator chips are drawn as a block: inputs left, output chain to the right, feedback underneath.
// Three different circuits, so that the placing cannot be fitted to one of them.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { drawAny } from "../src/core/flow.ts";
import { load } from "../src/core/project.ts";
import { checkDrawing } from "../src/core/roundtrip.ts";
import { wireScore } from "../src/core/tidy.ts";

for (const file of ["problem/ca869k.json", "tests/chips/boost.json", "tests/chips/buck.json"]) {
  test(`${file}: wired without crossings, inputs left of the chip, outputs right`, async () => {
    const c = load(readFileSync(file, "utf8")).circuit!;
    const d = await drawAny(c);
    expect(checkDrawing(c, d.svg)).toEqual([]);
    expect(wireScore(d.svg).crossings).toBe(0);
    for (const chip of c.parts.filter((p) => p.type === "ic")) {
      const box = d.parts.find((p) => p.ref === chip.ref)!, middle = box.x + box.w / 2;
      for (const [pin, name] of Object.entries(chip.pinTable!)) {
        if (/^(VIN|EN)$/.test(name)) expect(box.pins[pin]!.x, `${chip.ref} ${name}`).toBeLessThan(middle);
        if (/^(SW|FB|OUT)$/.test(name)) expect(box.pins[pin]!.x, `${chip.ref} ${name}`).toBeGreaterThan(middle);
      }
    }
    expect((await drawAny(c)).svg).toBe(d.svg);
  }, 60000);
}
