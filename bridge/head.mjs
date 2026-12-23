// The head look helper. A web page cannot read UDP, so this passes the goggles' head movement on to the game.
//   in:  UDP 127.0.0.1:4242, 48 bytes, six little-endian doubles x y z yaw pitch roll, in degrees (opentrack's format)
//   out: WebSocket ws://127.0.0.1:4243, text frames {"yaw":..,"pitch":..,"roll":..}
// It talks only to this computer, and only to a game opened from this computer or from the game's own site. No packages needed.
import { createHash } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { createServer } from 'node:http';

export const UDP_PORT = 4242, WS_PORT = 4243;

/** Degrees, or null for anything that is not a head packet. */
export function readPacket(b) {
  if (b.length !== 48) return null;
  const yaw = b.readDoubleLE(24), pitch = b.readDoubleLE(32), roll = b.readDoubleLE(40);
  return [yaw, pitch, roll].every((v) => Number.isFinite(v) && Math.abs(v) <= 100000) ? { yaw, pitch, roll } : null;
}
export function writePacket({ yaw, pitch, roll }) {
  const b = Buffer.alloc(48);
  b.writeDoubleLE(yaw, 24); b.writeDoubleLE(pitch, 32); b.writeDoubleLE(roll, 40);
  return b;
}
/** The game online. */
export const LIVE = 'https://low-level-jet.vercel.app';
/** Only the game online and pages served from this computer may listen. */
export function allowed(origin) {
  if (origin === LIVE) return true;
  try { const u = new URL(origin); return u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname); } catch { return false; }
}
/** A short text message, server to page. */
function frame(text) {
  const d = Buffer.from(text);
  return Buffer.concat([Buffer.from([0x81, d.length]), d]);
}

/** `serve(req, res)` answers ordinary web requests on the same port. Resolves once both ports are open. */
export async function startBridge({ udpPort = UDP_PORT, wsPort = WS_PORT, serve, onHead } = {}) {
  const pages = new Set();
  const web = createServer(serve ?? ((_q, s) => { s.writeHead(404); s.end(); }));
  web.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    socket.on('error', () => socket.destroy());
    if (!key || !allowed(req.headers.origin)) { socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return; }
    const accept = createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.setNoDelay(true);
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    pages.add(socket);
    // The game never sends anything, so the only thing that can arrive is a goodbye.
    socket.on('data', () => socket.end());
    socket.on('close', () => pages.delete(socket));
  });
  const udp = createSocket('udp4');
  udp.on('message', (b) => {
    const head = readPacket(b);
    if (!head) return;
    onHead?.(head);
    const f = frame(JSON.stringify({ yaw: +head.yaw.toFixed(3), pitch: +head.pitch.toFixed(3), roll: +head.roll.toFixed(3) }));
    // A page that stopped reading misses poses instead of getting them late.
    for (const s of pages) if (s.writableLength < 1024) s.write(f);
  });
  const close = () => { for (const s of pages) s.destroy(); web.close(); try { udp.close(); } catch { /* never opened */ } };
  try {
    await new Promise((ok, no) => { web.once('error', no); web.listen(wsPort, '127.0.0.1', ok); });
    await new Promise((ok, no) => { udp.once('error', no); udp.bind(udpPort, '127.0.0.1', ok); });
  } catch (e) { close(); throw e; }
  return { close, wsPort: web.address().port, udpPort: udp.address().port, pages };
}
