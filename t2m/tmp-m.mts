import { readFileSync } from "node:fs";
import * as F from "./src/core/flow.ts";
import { load } from "./src/core/project.ts";
for (const f of ["problem/ca869k.json", "tests/chips/boost.json", "tests/chips/buck.json"]) {
  const c = load(readFileSync(f, "utf8")).circuit!, d = await F.drawAny(c);
  let moved = 0, turned = 0; const refused: string[] = [];
  const known = { spots: d.auto, lines: d.lines };
  for (const p of c.parts) {
    const s = d.auto!.get(p.ref)!;
    for (const [kind, m] of [["move", { ref: p.ref, x: s.x + 20, y: s.y }], ["turn", { ref: p.ref, turn: 90 }]] as const) {
      if (kind === "turn" && (p.type === "ic" || p.type === "connector")) continue;
      try { await F.drawAny(c, 2400, [m as any], known); kind === "move" ? moved++ : turned++; } catch { refused.push(`${kind} ${p.ref}`); }
    }
  }
  console.log(f, "spots", d.auto?.size, "of", c.parts.length, "moved", moved, "turned", turned, "refused", refused.join(", "));
}
