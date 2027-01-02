// Makes dist/tscircuit.js (one file for the browser) and dist/licenses.txt for everything inside it.
import { build } from "esbuild";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

// Circuit board routing and 3D code: a schematic never runs it. Left out to save download, and
// some of these publish no licence.
const unused = /^(@tscircuit\/(infgrid-ijump-astar|copper-pour-solver|mm|capacity-autorouter|manifold-2d|krt-wasm)|graphics-debug|jscad-electronics|circuit-json-to-gltf|jscad-to-gltf)(\/|$)/;

const result = await build({
  entryPoints: ["entry.js"], outfile: "dist/tscircuit.js", bundle: true, format: "esm", platform: "browser",
  minify: true, metafile: true, logLevel: "error", external: ["node:*"],
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [{
    name: "unused",
    setup(b) {
      b.onResolve({ filter: unused }, (a) => ({ path: a.path, namespace: "unused" }));
      b.onLoad({ filter: /.*/, namespace: "unused" }, () => ({ contents: "module.exports = {};", loader: "js" }));
    },
  }],
});

const folders = new Map();
for (const file of Object.keys(result.metafile.inputs)) {
  const at = file.lastIndexOf("node_modules/");
  if (at < 0) continue;
  const parts = file.slice(at + 13).split("/"), name = parts[0].startsWith("@") ? `${parts[0]}/${parts[1]}` : parts[0];
  folders.set(name, file.slice(0, at + 13) + name);
}
const notices = [...folders].sort().map(([name, dir]) => {
  const info = JSON.parse(readFileSync(`${dir}/package.json`, "utf8"));
  const file = readdirSync(dir).find((f) => /^(licen[sc]e|copying)/i.test(f));
  if (!file && !info.license) throw new Error(`${name} has no licence, so it must not be published`);
  return `${name} ${info.version}\n\n${file ? readFileSync(`${dir}/${file}`, "utf8").trim() : `Licence: ${info.license}`}\n`;
});
writeFileSync("dist/licenses.txt", notices.join("\n----------------------------------------\n\n"));
console.log(`tscircuit bundle: ${folders.size} packages`);
