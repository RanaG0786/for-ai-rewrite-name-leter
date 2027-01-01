// What a tap on the drawing finds, and where an error sits in the text.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { drawAny } from "../src/core/flow.ts";
import { load } from "../src/core/project.ts";
import { netShapes } from "../src/core/roundtrip.ts";
import { pinsOf } from "../src/core/model.ts";
import { hit, boundsOf, targetOf } from "../src/app/pick.ts";
import { locate } from "../src/app/locate.ts";

const example = (name: string) => readFileSync(`examples/${name}`, "utf8");

describe("tapping the drawing", () => {
  for (const name of readdirSync("examples")) {
    test(`${name}: a tap on any part's middle finds it, and every pin belongs to its net's highlight`, async () => {
      const circuit = load(example(name)).circuit!;
      const d = await drawAny(circuit);
      const nets = netShapes(circuit, d.svg);
      for (const part of circuit.parts) {
        const box = d.parts.find((b) => b.ref === part.ref)!;
        expect(hit(nets, d.parts, { x: box.x + box.w / 2, y: box.y + box.h / 2 }, 1), part.ref).toEqual({ kind: "part", ref: part.ref });
        for (const pin of pinsOf(part)) {
          const net = circuit.nets.find((n) => n.pins.includes(`${part.ref}.${pin}`));
          if (!net) continue;
          const at = box.pins[pin]!;
          expect(nets.get(`${net.board}/${net.name}`)!.points, `${part.ref}.${pin}`).toContainEqual([at.x, at.y]);
        }
      }
    }, 30000);
  }

  test("a tap on a wire finds its net, and the highlight holds every wire of that net only", async () => {
    const circuit = load(example("divider.json")).circuit!;
    const d = await drawAny(circuit);
    const nets = netShapes(circuit, d.svg);
    const all = [...nets.values()].flatMap((n) => n.lines);
    expect(all.length).toBe([...d.svg.matchAll(/<path class="w"/g)].length);
    for (const [key, { lines }] of nets) {
      const [x1, y1, x2, y2] = [...lines].sort((a, b) => Math.hypot(b[2] - b[0], b[3] - b[1]) - Math.hypot(a[2] - a[0], a[3] - a[1]))[0]!;
      expect(hit(nets, d.parts, { x: (x1 + x2) / 2, y: (y1 + y2) / 2 + 3 }, 1)).toEqual({ kind: "net", key });
    }
    expect(hit(nets, d.parts, { x: -500, y: -500 }, 1)).toBeNull();
    expect(boundsOf({ kind: "net", key: "main/OUT" }, nets, d.parts)).not.toBeNull();
  }, 30000);

  test("an error or goal names a part or a net", () => {
    const circuit = load(example("divider.json")).circuit!;
    expect(targetOf(circuit, "R1")).toEqual({ kind: "part", ref: "R1" });
    expect(targetOf(circuit, "R1.2")).toEqual({ kind: "part", ref: "R1" });
    expect(targetOf(circuit, "main/OUT")).toEqual({ kind: "net", key: "main/OUT" });
    expect(targetOf(circuit, "file")).toBeNull();
  });
});

describe("finding an error in the text", () => {
  const text = example("divider.json");
  const found = (where: string, message = "", from = text) => { const at = locate(from, where, message); return at && from.slice(...at); };

  test("by path, pin, part and net", () => {
    expect(found("parts[1].value")).toBe('{"n": 1, "unit": "kohm"}');
    expect(found("nets[1].pins[0]")).toBe('"R1.2"');
    expect(found("R2.2")).toBe('"R2.2"');
    expect(found("R2")).toContain('"ref": "R2"');
    expect(found("OUT")).toContain('"name": "OUT"');
    expect(found("nothing-like-this")).toBeNull();
  });
  test("a missing field points at the thing that misses it", () => expect(found("parts[0].rating")).toContain('"ref": "V1"'));
  test("inside a chatbot's code fence", () => expect(found("meta.title", "", "```json\n" + text + "\n```")).toBe('"Divider"'));
  test("broken text points at the place the reader stopped", () => {
    const broken = '{"meta": 1,,}';
    const why = load(broken).findings[0]!.message;
    expect(locate(broken, "file", why)![0]).toBe(11);
  });
});
