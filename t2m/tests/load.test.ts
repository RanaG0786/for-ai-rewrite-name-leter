// An output load stands to the right of the capacitor that feeds it, however the layout is sized or the parts named.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { drawAny } from "../src/core/flow.ts";
import { isGround, pinsOf, type Circuit } from "../src/core/model.ts";
import { checkDrawing } from "../src/core/roundtrip.ts";
import { validate } from "../src/core/validate.ts";

// A capacitor is an output capacitor if one side leads only to two-pin parts to ground, with no source among them.
function loads(c: Circuit): { cap: string; load: string }[] {
  const netOf = (pin: string) => c.nets.find((n) => n.pins.includes(pin));
  return c.parts.filter((p) => p.type === "capacitor").flatMap((cap) =>
    (["1", "2"] as const).flatMap((k) => {
      const out = netOf(`${cap.ref}.${k}`), feed = netOf(`${cap.ref}.${k === "1" ? "2" : "1"}`);
      if (!out || !feed || isGround(out.name) || isGround(feed.name)) return [];
      const others = out.pins.filter((pin) => pin !== `${cap.ref}.${k}`).map((pin) => c.parts.find((p) => p.ref === pin.split(".")[0])!);
      const grounded = (ref: string) => pinsOf(c.parts.find((p) => p.ref === ref)!).some((pin) => isGround(netOf(`${ref}.${pin}`)?.name ?? "x"));
      const isLoad = others.length > 0 && others.every((p) => p.type === "resistor" && grounded(p.ref));
      return isLoad ? others.map((p) => ({ cap: cap.ref, load: p.ref })) : [];
    }));
}

const read = (file: string) => JSON.parse(readFileSync(file, "utf8"));
const circuits = [
  ...["examples", "tests/circuits"].flatMap((dir) => readdirSync(dir).map((f) => `${dir}/${f}`)),
  "problem/vshunt-circuit.json",
].map((file) => ({ file, c: validate(read(file)).circuit! })).filter(({ c }) => loads(c).length);

// The same amplifier with every part renamed, so that no rule can lean on a name: the load now sorts first.
const renamed = JSON.stringify(read("tests/circuits/18-common-emitter.json")).replace(/\b([RCVQ])(\d)\b/g, (_, letter, n) => `${letter}${9 - Number(n)}0`);
circuits.push({ file: "18, renamed", c: validate(JSON.parse(renamed)).circuit! });

describe("output loads", () => {
  test("the circuits tested here include the common-emitter amplifier", () => {
    expect(loads(circuits.find((x) => x.file.endsWith("18-common-emitter.json"))!.c)).toEqual([{ cap: "C3", load: "R5" }]);
  });
  for (const { file, c } of circuits)
    for (const width of [2400, 1000, 600])
      test(`${file} at width ${width}: load right of its output capacitor`, async () => {
        const d = await drawAny(c, width);
        expect(checkDrawing(c, d.svg)).toEqual([]);
        const at = (ref: string) => d.parts.find((b) => b.ref === ref)!;
        for (const { cap, load } of loads(c)) {
          expect(at(load).x, `${load} is right of ${cap}`).toBeGreaterThan(at(cap).x);
          expect(Math.abs(at(load).y - at(cap).y), `${load} is beside ${cap}, not on another row`).toBeLessThan(150);
          // and the capacitor is right of the transistor that drives it
          const driver = c.nets.find((n) => n.pins.some((p) => p.startsWith(`${cap}.`)) && n.pins.some((p) => /\.[CDE]$/.test(p)));
          const q = driver?.pins.find((p) => /\.[CDE]$/.test(p))!.split(".")[0];
          if (q) expect(at(cap).x, `${cap} is right of ${q}`).toBeGreaterThan(at(q).x);
        }
      }, 30000);
});
