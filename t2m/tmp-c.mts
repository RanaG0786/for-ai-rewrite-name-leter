import { readFileSync, writeFileSync } from "node:fs";
import * as F from "./src/core/flow.ts";
import { load } from "./src/core/project.ts";
import { wireScore } from "./src/core/tidy.ts";
for (const f of process.argv.slice(2)) {
  const c = load(readFileSync(f, "utf8")).circuit!, t = Date.now();
  const d = await F.drawAny(c);
  writeFileSync("/tmp/" + f.split("/").pop()!.replace(".json", ".svg"), d.svg);
  console.log(f, wireScore(d.svg), Date.now() - t, "ms");
}
