import { describe, expect, test } from "vitest";
import { route, type Point, type Terminal } from "../src/core/route.ts";

const pin = (x: number, y: number, dx: number, dy: number): Terminal => ({ at: { x, y }, out: { x: dx, y: dy } });
const length = (wire: [Point, Point][]) => wire.reduce((n, [a, b]) => n + Math.abs(a.x - b.x) + Math.abs(a.y - b.y), 0);

describe("the penalty for running beside another net", () => {
  test("[W1] a net is not pushed away from its own wire", () => {
    // One net, nothing in the way. Stubs end at (10,0) and (15,20): 10 + 25 + 10 = 45.
    const wire = route([["A", [pin(0, 0, 1, 0), pin(15, 10, 0, 1)]]], [], [])!.get("A")!;
    expect(length(wire)).toBe(45);
  });

  test("[W1] another net running the same way is still kept at a distance", () => {
    // B lies along y=0. A would run 5 px under it; it must move at least 15 px away.
    const b: [string, Point, Point] = ["B", { x: -50, y: 0 }, { x: 150, y: 0 }];
    const wire = route([["A", [pin(0, 5, 1, 0), pin(100, 5, -1, 0)]]], [], [b])!.get("A")!;
    const long = wire.filter(([p, q]) => p.y === q.y && Math.abs(p.x - q.x) > 30);
    expect(long.length).toBeGreaterThan(0);
    for (const [p] of long) expect(Math.abs(p.y)).toBeGreaterThanOrEqual(15);
  });
});
