import { createSocket } from 'node:dgram';
import { Euler, Quaternion } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript, run by node
import { allowed, readPacket, startBridge, writePacket } from '../bridge/head.mjs';
import { levelRoll } from '@/camera';
import { DEG } from '@/core/units';
import { Head, STALE } from '@/goggles/head';
import { upOf } from '@/core/math';
import { Vector3 } from 'three';

const flips = () => ({ flipTurn: false, flipTilt: false });
/** Start, then settle past the ease-in. */
const settle = (h: Head, s: { yaw: number; pitch: number; roll: number }, from = 1000) => { for (let t = 0; t <= 400; t += 10) h.feed(s, from + t); return from + 400; };

describe('head look', () => {
  it('lets go of the view when nobody listens, then starts straight ahead again', () => {
    const h = new Head(flips()), t = settle(h, { yaw: 0, pitch: 0, roll: 0 });
    h.feed({ yaw: 50, pitch: 0, roll: 0 }, t + 10); h.stop(); expect(h.pose.live).toBe(false);
    settle(h, { yaw: 50, pitch: 0, roll: 0 }, t + 1000); expect(h.pose.live).toBe(true); expect(h.pose.yaw).toBeCloseTo(0);
  });
  it('starts straight ahead wherever the head is, then uses the game signs', () => {
    const h = new Head(flips()); const t = settle(h, { yaw: 40, pitch: 10, roll: 3 });
    expect(h.pose).toMatchObject({ live: true }); expect(h.pose.yaw).toBeCloseTo(0); expect(h.pose.pitch).toBeCloseTo(0);
    h.feed({ yaw: 70, pitch: 30, roll: 8 }, t + 10);
    expect(h.pose.yaw).toBeCloseTo(-30 * DEG); expect(h.pose.pitch).toBeCloseTo(20 * DEG); expect(h.pose.roll).toBeCloseTo(-5 * DEG);
  });
  it('crosses the 180 degree seam without a jump, and stops at 150', () => {
    const h = new Head(flips()); const t = settle(h, { yaw: 175, pitch: 0, roll: 0 });
    h.feed({ yaw: -175, pitch: 0, roll: 0 }, t + 10); expect(h.pose.yaw).toBeCloseTo(-10 * DEG);
    h.feed({ yaw: -15, pitch: 0, roll: 0 }, t + 20); expect(h.pose.yaw).toBeCloseTo(-150 * DEG);
  });
  it('goes quiet after half a second and eases back in', () => {
    const h = new Head(flips()); const t = settle(h, { yaw: 0, pitch: 0, roll: 0 });
    h.feed({ yaw: 60, pitch: 0, roll: 0 }, t + 10);
    for (let q = 100; q <= STALE; q += 100) h.tick(t + 10 + q);
    expect(h.pose.live).toBe(true); h.tick(t + 11 + STALE); expect(h.pose.live).toBe(false);
    h.feed({ yaw: 60, pitch: 0, roll: 0 }, t + 5000); expect(h.pose.live).toBe(true); expect(Math.abs(h.pose.yaw)).toBeLessThan(1 * DEG);
    for (let q = 100; q <= 400; q += 100) h.tick(t + 5000 + q);
    expect(h.pose.yaw).toBeCloseTo(-60 * DEG);
  });
  it('holds the view when the page itself stalls', () => {
    const h = new Head(flips()); const t = settle(h, { yaw: 0, pitch: 0, roll: 0 });
    h.feed({ yaw: 60, pitch: 0, roll: 0 }, t + 10);
    h.tick(t + 3000); expect(h.pose.live).toBe(true);
    h.feed({ yaw: 60, pitch: 0, roll: 0 }, t + 3005); expect(h.pose.yaw).toBeCloseTo(-60 * DEG);
  });
  it('re-centres, flips and ignores rubbish', () => {
    const f = flips(), h = new Head(f); const t = settle(h, { yaw: 0, pitch: 0, roll: 0 });
    f.flipTurn = true; h.feed({ yaw: 20, pitch: 0, roll: 0 }, t + 10); expect(h.pose.yaw).toBeCloseTo(20 * DEG);
    h.feed({ yaw: NaN, pitch: 0, roll: 0 }, t + 20); expect(h.pose.yaw).toBeCloseTo(20 * DEG);
    h.recentre(); h.feed({ yaw: 20, pitch: 0, roll: 0 }, t + 30); expect(h.pose.yaw).toBeCloseTo(0);
  });
  it.each([[0, 0, 0], [20, 40, 70], [-30, 100, 170], [10, -60, -120]])('levels the horizon from pitch %i, yaw %i, roll %i', (p, y, r) => {
    const q = new Quaternion().setFromEuler(new Euler(p * DEG, y * DEG, r * DEG, 'YXZ')), { angle, sure } = levelRoll(q);
    q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), angle));
    expect(sure).toBe(1); expect(new Vector3(1, 0, 0).applyQuaternion(q).y).toBeCloseTo(0); expect(upOf(q, new Vector3()).y).toBeGreaterThan(0);
  });
});

describe('the bridge', () => {
  let b: Awaited<ReturnType<typeof startBridge>> | null = null;
  afterEach(() => { b?.close(); b = null; });
  it('reads the 48-byte packet and nothing else', () => {
    expect(readPacket(writePacket({ yaw: 12.5, pitch: -3, roll: 1 }))).toEqual({ yaw: 12.5, pitch: -3, roll: 1 });
    expect(readPacket(Buffer.alloc(47))).toBeNull(); expect(readPacket(writePacket({ yaw: NaN, pitch: 0, roll: 0 }))).toBeNull();
  });
  it('lets in pages from this computer only', () => {
    expect(allowed('http://localhost:4243')).toBe(true); expect(allowed('http://127.0.0.1:5173')).toBe(true);
    expect(allowed('https://low-level-jet.vercel.app')).toBe(true);
    for (const o of ['https://example.com', 'http://low-level-jet.vercel.app', 'https://low-level-jet.vercel.app.example.com', 'http://localhost.example.com', 'null', undefined]) expect(allowed(o), String(o)).toBe(false);
  });
  it('passes head movement from UDP to a WebSocket', async () => {
    b = await startBridge({ udpPort: 0, wsPort: 0 });
    const ws = new WebSocket(`ws://127.0.0.1:${b.wsPort}`, { headers: { origin: 'http://localhost:4243' } } as never), udp = createSocket('udp4');
    try {
      await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
      const got = new Promise<string>((ok) => { ws.onmessage = (e) => ok(String(e.data)); });
      udp.send(writePacket({ yaw: 33.25, pitch: -4, roll: 2 }), b.udpPort, '127.0.0.1');
      expect(JSON.parse(await got)).toEqual({ yaw: 33.25, pitch: -4, roll: 2 });
    } finally { ws.close(); udp.close(); }
  });
  it('turns away a page from anywhere else', async () => {
    b = await startBridge({ udpPort: 0, wsPort: 0 });
    const ws = new WebSocket(`ws://127.0.0.1:${b.wsPort}`, { headers: { origin: 'https://example.com' } } as never);
    expect(await new Promise((ok) => { ws.onopen = () => ok('in'); ws.onerror = () => ok('out'); })).toBe('out');
  });
});
