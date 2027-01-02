import { execSync } from "node:child_process";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

function commitId(): string {
  try { return process.env.GITHUB_SHA || execSync("git rev-parse HEAD").toString().trim(); } catch { return "unknown"; }
}
const commit = commitId(), built = new Date().toISOString();

export default defineConfig({
  define: { __COMMIT__: JSON.stringify(commit), __BUILT__: JSON.stringify(built) },
  base: "./",
  test: { include: ["tests/**/*.test.ts"] },
  plugins: [react(), {
    // netlistsvg's old elkjs entry is made for Node; the browser needs the bundled one.
    name: "netlistsvg-elk",
    enforce: "pre",
    resolveId(source, importer) {
      if (source !== "elkjs" || !importer?.includes("node_modules/netlistsvg/")) return null;
      return this.resolve("elkjs/lib/elk.bundled.js", importer, { skipSelf: true });
    },
  }, {
    // The page fetches this to learn whether a newer build has been published.
    name: "version-file",
    generateBundle() { this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ commit, built }) }); },
  }],
  worker: { format: "es" },
  server: { allowedHosts: [".e2b.app"] },
  preview: { allowedHosts: [".e2b.app"] },
});
