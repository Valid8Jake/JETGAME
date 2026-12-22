// Pretends to be the goggles, so head look can be tried without them: node bridge/fake-head.mjs [seconds]
// Looks right, left, up and down, then tips the head, 100 times a second.
import { createSocket } from 'node:dgram';
import { UDP_PORT, writePacket } from './head.mjs';
const secs = Number(process.argv[2]) || Infinity, udp = createSocket('udp4'), start = performance.now();
console.log('Sending a slow head turn. Ctrl+C stops it.');
const timer = setInterval(() => {
  const t = (performance.now() - start) / 1000;
  if (t > secs) { clearInterval(timer); udp.close(); return; }
  const head = { yaw: 70 * Math.sin(t * 0.7), pitch: 20 * Math.sin(t * 0.45), roll: 8 * Math.sin(t * 0.3) };
  udp.send(writePacket(head), UDP_PORT, '127.0.0.1');
}, 10);
