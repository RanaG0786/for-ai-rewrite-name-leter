import { describe, expect, test } from "vitest";
import { parseValue, toSpice, toText, type Base } from "../src/core/units.ts";

const read = (text: unknown, base: Base) => {
  const r = parseValue(text, base);
  if (!r.ok) throw new Error(r.why);
  return r.value;
};

describe("values", () => {
  test("[D2] reads the forms people write", () => {
    expect(read("4k7", "ohm")).toBe(4700);
    expect(read("0R22", "ohm")).toBe(0.22);
    expect(read("47uF", "F")).toBe(47e-6);
    expect(read("47µF", "F")).toBe(47e-6);
    expect(read("130Ω", "ohm")).toBe(130);
    expect(read("100n", "F")).toBe(100e-9);
    expect(read({ n: 1, unit: "kohm" }, "ohm")).toBe(1000);
  });
  test("[G5] 4M7 is mega and exports as 4.7MEG; 4m7 is milli", () => {
    expect(read("4M7", "ohm")).toBe(4_700_000);
    expect(toSpice(read("4M7", "ohm"))).toBe("4.7MEG");
    expect(read("4m7", "ohm")).toBe(0.0047);
    expect(toSpice(0.0047)).toBe("4.7m");
  });
  test("[D2] refuses unclear values instead of guessing", () => {
    for (const [text, base] of [["100", "F"], ["47MF", "F"], ["4k7", "F"], ["ten", "ohm"], ["", "ohm"],
      ["1.5k5", "ohm"], ["10V", "ohm"], ["5R", "V"]] as [string, Base][])
      expect(parseValue(text, base).ok, `${text} ${base}`).toBe(false);
  });
  test("[D2] shows values with the right prefix", () => {
    expect(toText(4700, "ohm")).toBe("4.7 kΩ");
    expect(toText(999.99999, "ohm")).toBe("1 kΩ");
    expect(toText(0, "V")).toBe("0 V");
  });
});
