import { chatbotPrompt } from "../src/core/prompt.ts";
import { describe, expect, test } from "vitest";
import { draw } from "../src/core/draw.ts";
import { manual } from "../src/core/manual.ts";
import { validate } from "../src/core/validate.ts";
import { example } from "./helpers.ts";

const codes = (edit: (c: ReturnType<typeof example>) => void) => {
  const c = example("divider");
  edit(c);
  return validate(c).findings.map((f) => f.code);
};

describe("checking the circuit file", () => {
  test("[D1] the examples are accepted", () => {
    for (const name of ["divider", "lowpass"]) expect(validate(example(name)).findings).toEqual([]);
  });
  test("[D1] unknown fields, types and pins are rejected with place and fix", () => {
    expect(codes((c) => (c.parts[1].colour = "red"))).toContain("UNKNOWN_FIELD");
    expect(codes((c) => (c.parts[1].type = "flux"))).toContain("UNKNOWN_TYPE");
    expect(codes((c) => (c.nets[0].pins[1] = "R1.3"))).toContain("NO_PIN");
    const c = example("divider");
    c.parts[1].colour = "red";
    const f = validate(c).findings[0]!;
    expect(f.where).toBe("parts[1].colour");
    expect(f.fix).toContain("remove it");
  });
  test("[D1] ordinary names with dots, slashes and symbols are accepted, and escaped in output", () => {
    const c = example("divider");
    c.meta = { title: 'Preamp <b> & "tone" v1.2', rev: "1.2" };
    c.nets[0].name = "+3.3V I/O";
    const r = validate(c);
    expect(r.findings).toEqual([]);
    expect(draw(r.circuit!).svg).toContain("+3.3V I/O");
    const html = manual(r.circuit!, "x", "", { status: "NOT RUN", why: [], netVolts: {}, parts: {}, ac: null, generic: [] }, [], []);
    expect(html).not.toContain("<b>");
    expect(codes((x) => (x.meta.title = "two\nlines"))).toContain("SCHEMA");
  });
  test("[D1] junk input never crashes", () => {
    for (const junk of [null, 5, "x", [], {}, { parts: [null], nets: [{ pins: [7] }], goals: [1] }])
      expect(validate(junk).circuit).toBeUndefined();
  });
  test("[D3] duplicate ref, pin twice, pin unused, missing value", () => {
    expect(codes((c) => (c.parts[2].ref = "r1"))).toContain("DUPLICATE_REF");
    expect(codes((c) => c.nets[0].pins.push("R2.1"))).toContain("PIN_TWICE");
    expect(codes((c) => c.nets[1].pins.pop())).toContain("PIN_UNUSED");
    expect(codes((c) => delete c.parts[1].value)).toContain("MISSING_VALUE");
    expect(codes((c) => (c.nets[1].name = "in"))).toContain("DUPLICATE_NET");
  });
  test("[D3] UNKNOWN is allowed and warned about", () => {
    const c = example("divider");
    c.parts[1].value = "UNKNOWN";
    const r = validate(c);
    expect(r.circuit).toBeDefined();
    expect(r.findings).toMatchObject([{ code: "UNKNOWN_VALUE", severity: "warning", where: "R1" }]);
  });
  test("[X1] boards, sheets and connectors are checked", () => {
    expect(codes((c) => (c.parts[0].board = "psu"))).toContain("NO_BOARD");
    expect(codes((c) => (c.parts[0].sheet = "other"))).toContain("NO_SHEET");
    const c = example("divider");
    c.boards.push({ id: "load", sheets: ["s"] });
    const conn = (ref: string, board: string, sheet: string, mate: string) =>
      ({ ref, board, sheet, type: "connector", pin_count: 1, mate, evidence: "USER" });
    c.parts.push(conn("J1", "main", "input", "J2"), conn("J2", "load", "s", "J1"));
    c.nets[1].pins.push("J1.1");
    c.nets.push({ name: "OUT", board: "load", pins: ["J2.1"], evidence: "USER" });
    c.goals[0].board = "main";
    expect(validate(c).findings).toEqual([]);
    c.parts[3].mate = "R1";
    expect(validate(c).findings.map((f) => f.code)).toContain("BAD_MATE");
  });

  test("a bad mate gives one error that says what mate is, and no second one", () => {
    const c = example("divider");
    const j1: any = { ref: "J1", board: "main", sheet: c.parts[0].sheet, type: "connector", pin_count: 1, evidence: "USER" };
    c.parts.push(j1);
    c.nets[1].pins.push("J1.1");
    // Not a ref at all, not a part, not a connector, itself, not even text.
    for (const mate of ["4-pin solder pads (VGH, VGL, GND, 12V)", "J9", "R1", "J1", 7, ""]) {
      j1.mate = mate;
      const found = validate(c).findings;
      expect(found.map((f) => `${f.code} ${f.where}`), String(mate)).toEqual(["BAD_MATE J1.mate"]);
      expect(found[0]!.message).toContain("mate must be the ref of another connector, such as J2");
      expect(found[0]!.fix).toContain("remove it if nothing plugs in");
    }
    // The partner of a connector with a bad mate is not blamed as well.
    c.parts.push({ ...j1, ref: "J2", mate: "J1" });
    c.nets[1].pins.push("J2.1");
    j1.mate = "solder pads";
    expect(validate(c).findings.map((f) => f.where)).toEqual(["J1.mate"]);
  });
  test("the chatbot prompt says mate is optional and where descriptions go", () => {
    const prompt = chatbotPrompt("a lamp");
    expect(prompt).toContain('"mate" is optional');
    expect(prompt).toContain('Put descriptions in "purpose"');
  });
});
