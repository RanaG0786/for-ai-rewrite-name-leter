import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'build', 'site');
const files = [
  'index.html', 'app.js', 'views.js', 'chart.js', 'styles.css', 'sw.js',
  'manifest.webmanifest', 'icon.svg',
];

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });
for (const file of files) fs.copyFileSync(path.join(root, file), path.join(output, file));
fs.cpSync(path.join(root, 'src'), path.join(output, 'src'), { recursive: true });
console.log(`STATIC_SITE_OK ${output}`);
