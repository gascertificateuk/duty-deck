/* Local dev server: serves the static site and the API like Vercel does.
   Usage: DATABASE_URL=... AUTH_SECRET=... node dev/server.js  (PORT defaults to 3000) */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle } from '../lib/router.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.csv': 'text/csv' };
const PUBLIC_DIRS = ['css', 'js', 'img'];

export function createServer() {
  return http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname.startsWith('/api/')) return handle(req, res);
    let p = decodeURIComponent(u.pathname);
    if (p === '/') p = '/index.html';
    const file = path.join(root, path.normalize(p));
    const top = path.relative(root, file).split(path.sep)[0];
    if (!file.startsWith(root) || (p !== '/index.html' && !PUBLIC_DIRS.includes(top))) { res.statusCode = 404; return res.end('Not found'); }
    fs.readFile(file, (err, data) => {
      if (err) { res.statusCode = 404; return res.end('Not found'); }
      res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
      res.end(data);
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  createServer().listen(port, () => console.log(`DutyDeck dev server on http://localhost:${port}`));
}
