import ELK, { type ElkNode } from "elkjs/lib/elk.bundled.js";
import { expect, test } from "vitest";

test("elkjs trial: fixed ports, orthogonal wire, same result twice", async () => {
  const port = (id: string, x: number, side: string) =>
    ({ id, x, y: 10, width: 0, height: 0, layoutOptions: { "elk.port.side": side } });
  const node = (id: string) => ({
    id, width: 60, height: 20, layoutOptions: { "elk.portConstraints": "FIXED_POS" },
    ports: [port(`${id}.1`, 0, "WEST"), port(`${id}.2`, 60, "EAST")],
  });
  const graph = (): ElkNode => ({
    id: "root",
    layoutOptions: { "elk.algorithm": "layered", "elk.direction": "RIGHT", "elk.edgeRouting": "ORTHOGONAL" },
    children: [node("a"), node("b")],
    edges: [{ id: "e", sources: ["a.2"], targets: ["b.1"] }],
  });
  const first = await new ELK().layout(graph());
  const [a, b] = first.children!;
  expect(b!.x!).toBeGreaterThan(a!.x! + 60);
  const s = first.edges![0]!.sections![0]!;
  const points = [s.startPoint, ...(s.bendPoints ?? []), s.endPoint];
  expect(s.startPoint).toEqual({ x: a!.x! + 60, y: a!.y! + 10 });
  expect(s.endPoint).toEqual({ x: b!.x!, y: b!.y! + 10 });
  for (let i = 1; i < points.length; i++)
    expect(points[i]!.x === points[i - 1]!.x || points[i]!.y === points[i - 1]!.y).toBe(true);
  // "$H" is an internal counter of elkjs that differs between runs (see DECISIONS.md)
  const clean = (g: ElkNode) => JSON.stringify(g, (k, v) => (k === "$H" ? undefined : v));
  expect(clean(await new ELK().layout(graph()))).toBe(clean(first));
});
