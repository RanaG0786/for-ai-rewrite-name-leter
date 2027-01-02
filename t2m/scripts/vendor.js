// Builds the tscircuit drawing engine (kept in its own folder with its own packages) if it is not built yet.
import { execSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";

const dir = new URL("../vendor/tscircuit/", import.meta.url);
const built = new URL("dist/tscircuit.js", dir);
const newer = (f) => statSync(new URL(f, dir)).mtimeMs > statSync(built).mtimeMs;
if (!existsSync(built) || ["package-lock.json", "build.js", "entry.js"].some(newer)) {
  const run = (command) => execSync(command, { cwd: dir, stdio: "inherit" });
  run("npm ci --ignore-scripts --no-audit --no-fund");
  run("npm rebuild esbuild"); // its install script fetches the program for this machine
  run("npm run build");
}
