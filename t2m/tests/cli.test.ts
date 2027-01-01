import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { example } from "./helpers.ts";

const run = (...args: string[]) => spawnSync("node", ["cli/t2m.ts", ...args], { encoding: "utf8", timeout: 60000 });
const dir = mkdtempSync(join(tmpdir(), "t2m-"));
const file = (name: string, content: unknown) => {
  const path = join(dir, name);
  writeFileSync(path, typeof content === "string" ? content : JSON.stringify(content));
  return path;
};

test("[A1] every command works on a good file and exits 0", () => {
  const good = "examples/divider.json";
  for (const command of ["validate", "check", "draw", "sim", "manual"]) {
    const r = run(command, good, "--json");
    expect(r.status, `${command} ${r.stderr}`).toBe(0);
    expect(JSON.parse(r.stdout).ok).toBe(true);
  }
  expect(JSON.parse(run("inspect", good, "R1", "--json").stdout).parts[0].ref).toBe("R1");
  const out = join(dir, "m.html");
  expect(run("manual", good, "-o", out).status).toBe(0);
  expect(readFileSync(out, "utf8")).toContain("NOT BENCH VERIFIED");
}, 120000);

test("[A1] errors give a non-zero exit code", () => {
  const missed = example("divider");
  missed.parts[2].value = "3k";
  expect(run("check", file("missed.json", missed)).status).toBe(1);
  delete missed.parts[1].value;
  const r = run("validate", file("missing.json", missed), "--json");
  expect(r.status).toBe(1);
  expect(JSON.parse(r.stdout).findings[0].code).toBe("MISSING_VALUE");
  expect(run("draw", file("broken.json", "{")).status).toBe(1);
  expect(run("inspect", "examples/divider.json", "R9").status).toBe(1);
  expect(run("fly", "examples/divider.json").status).toBe(2);
  expect(run("validate", "nofile.json").status).toBe(2);
}, 120000);
