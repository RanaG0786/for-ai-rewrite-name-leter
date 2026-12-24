// Static server for the lab. Simulation runs in the visitor's browser, so this only hands out files.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';

const lab = path.dirname(fileURLToPath(import.meta.url));
const repo = path.dirname(lab);
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.md': 'text/plain', '.pdf': 'application/pdf'};
// Only these folders are readable.
const ROUTES = [
  ['/node_modules/eecircuit-engine/', path.join(lab, 'node_modules/eecircuit-engine')],
  ['/specs/text2circuit/specs/', path.join(repo, 'text2circuit/specs')],
  ['/specs/tool_tests/datasheet_check/', path.join(repo, 'tool_tests/datasheet_check')],
  ['/docs/', path.join(repo, 'docs')],
  ['/', path.join(lab, 'public')],
];

export const server = http.createServer(async (req, res) => {
  try {
    let url = decodeURIComponent(req.url.split('?')[0]);
    if (url === '/') url = '/index.html';
    const [prefix, dir] = ROUTES.find(([p]) => url.startsWith(p));
    const file = path.join(dir, url.slice(prefix.length));
    if (!file.startsWith(dir + path.sep) || !TYPES[path.extname(file)]) throw new Error('not allowed');
    let body = await fs.readFile(file);
    const headers = {'content-type': `${TYPES[path.extname(file)]}; charset=utf-8`, 'cache-control': 'no-cache'};
    if (body.length > 1e5 && /gzip/.test(req.headers['accept-encoding'] || '')) {
      body = zlib.gzipSync(body);
      headers['content-encoding'] = 'gzip';
    }
    res.writeHead(200, headers).end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8800);
  server.listen(port, '0.0.0.0', () => console.log(`Virtual lab on port ${port}`));
}
