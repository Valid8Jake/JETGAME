// npm run goggles: serves the built game and the head look helper together at http://localhost:4243
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startBridge, UDP_PORT, WS_PORT } from './head.mjs';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff' };
async function serve(req, res) {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname), file = normalize(join(dist, path === '/' ? 'index.html' : path));
    if (!file.startsWith(dist + sep)) throw new Error('outside');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(body);
  } catch { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('Not found'); }
}
if (!existsSync(join(dist, 'index.html'))) { console.log('The game is not built yet. Run: npm run goggles'); process.exit(1); }

let last = 0, live = false;
try { await startBridge({ serve, onHead: () => { last = Date.now(); } }); }
catch (e) {
  if (e.code !== 'EADDRINUSE') throw e;
  console.log(`Port ${e.port ?? `${UDP_PORT} or ${WS_PORT}`} is taken. Close opentrack, the older goggles test or another copy of this, then try again.`);
  process.exit(1);
}
console.log(`\nLow Level is ready. Open this in Chrome:\n\n   http://localhost:${WS_PORT}/?screen=goggles\n\nLeave this window open while you play. Ctrl+C stops it.\n`);
setInterval(() => {
  const now = Date.now() - last < 500;
  if (now !== live) { live = now; console.log(live ? 'Head movement is coming in.' : 'Head movement stopped. Waiting for the goggles.'); }
}, 250);
