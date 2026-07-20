import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const host = '127.0.0.1';
const port = Number(process.env.PORT || 3000);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${host}:${port}`);
  let requested = decodeURIComponent(url.pathname);
  if (requested === '/') requested = '/index.html';
  const target = path.normalize(path.join(root, requested));
  if (!target.startsWith(root) || target.includes(`${path.sep}source-private${path.sep}`)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  fs.stat(target, (error, stat) => {
    const file = !error && stat.isFile() ? target : path.join(root, 'index.html');
    fs.readFile(file, (readError, body) => {
      if (readError) { res.writeHead(404); res.end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(body);
    });
  });
});
server.listen(port, host, () => console.log(`http://${host}:${port}`));
