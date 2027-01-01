// Fails if a requirement that is due has no passing test named [ID], or if any test of it fails.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const due = JSON.parse(readFileSync(new URL("due.json", import.meta.url), "utf8")) as string[];
const out = join(mkdtempSync(join(tmpdir(), "trace-")), "report.json");
const run = spawnSync("npx", ["vitest", "run", "--reporter=json", `--outputFile=${out}`], { stdio: "ignore" });
const report = JSON.parse(readFileSync(out, "utf8")) as {
  testResults: { assertionResults: { title: string; status: string }[] }[];
};
const tests = report.testResults.flatMap((f) => f.assertionResults);
let missing = 0;
for (const id of due) {
  const mine = tests.filter((t) => t.title.startsWith(`[${id}]`));
  const ok = mine.length > 0 && mine.every((t) => t.status === "passed");
  if (!ok) missing++;
  console.log(`${ok ? "ok  " : "FAIL"} ${id}: ${mine.filter((t) => t.status === "passed").length}/${mine.length} tests pass`);
}
process.exit(missing || run.status !== 0 ? 1 : 0);
