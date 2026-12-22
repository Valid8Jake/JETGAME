import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Boom, LevelSpec } from '@/contracts';
import { createWorld } from '@/world';
import { CANYON, canyonAt, canyonStretch, type Lane } from '@/world/kits/canyon';
const make = (o: Partial<LevelSpec> = {}) => createWorld({ map: 'canyon', seed: 7, ...o });
const boom = (seq: number, x: number, y: number, z: number, radius = 24): Boom => ({ seq, kind: 'blast', x, y, z, radius, dig: 1, power: 3, by: 't' });
/** Everything a jet meets flying a path, trees and blocks included. */
const hits = (w: ReturnType<typeof make>, path: Vector3[], r: number) => path.slice(1).map((p, i) => w.sweep(path[i], p, r)).filter((h) => h).map((h) => `${h!.what} ${h!.structure ?? ''} ${h!.pos.toArray().map(Math.round)}`);

describe('red canyon', () => {
  it.each([1, 7, 23])('is clear to its promised width, seed %i', (seed) => {
    const w = make({ seed });
    for (const [lane, len] of [['main', CANYON.length], ['cut', CANYON.cutLength]] as [Lane, number][]) for (let s = 0; s <= len; s += 40) {
      const { pos, dir, half } = canyonAt(s, lane);
      for (const k of [-1, -0.5, 0, 0.5, 1]) expect(w.ground(pos.x - dir.z * half * k, pos.z + dir.x * half * k)).toBeLessThan(18);
    }
  });
  it('can be flown both ways round the split, under every roof and bridge', () => {
    const w = make();
    for (const height of [28, 42, 50]) for (const cut of [false, true]) expect(hits(w, canyonStretch(0, CANYON.length, { cut, height }), 9)).toEqual([]);
  });
  it('keeps every bridge and roof when a trial flies through them, and stays clear', () => {
    const route = canyonStretch(2000, 24000), w = make({ route, routeWidth: 55 });
    for (const id of ['bridge-1', 'bridge-2', 'tunnel-1-01', 'tunnel-2-07', 'tunnel-3-01', 'rock-arch-1', 'cut-arch-2']) expect(w.standing(id), id).toBe(1);
    expect(hits(w, route, 9)).toEqual([]);
  });
  it('carves a new channel along a route that leaves the canyon', () => {
    const route = [new Vector3(-5000, 45, 3000), new Vector3(-4000, 45, 2000), new Vector3(-3000, 60, 2200), new Vector3(-1500, 60, 1000)], w = make({ route, routeWidth: 50 });
    for (let i = 0; i < route.length - 1; i++) for (let t = 0; t <= 1; t += 0.02) {
      const p = route[i].clone().lerp(route[i + 1], t), d = route[i + 1].clone().sub(route[i]).normalize();
      for (const k of [-50, 0, 50]) expect(w.ground(p.x - d.z * k, p.z + d.x * k)).toBeLessThan(p.y - 25);
    }
    expect(hits(w, route, 9)).toEqual([]);
  });
  it('saves about a kilometre by the short cut', () => {
    const saved = CANYON.split[1] - CANYON.split[0] - CANYON.cutLength;
    expect(saved).toBeGreaterThan(850); expect(saved).toBeLessThan(1300);
  });
  it.each(['bridge-1', 'bridge-2'])('%s drops its middle when a leg is shot out, and the rest holds', (id) => {
    const w = make(), s = CANYON.bridges[id === 'bridge-1' ? 0 : 1], { pos, dir, half } = canyonAt(s), x = half + 6;
    const out = w.apply(boom(1, pos.x - dir.z * x, 12, pos.z + dir.x * x));
    expect(out.blocks.some((b) => b.fell && b.pos.y > 70)).toBe(true);
    expect(w.standing(id)).toBeGreaterThan(0.4); expect(w.standing(id)).toBeLessThan(0.9);
  });
  it('opens a tunnel roof to the sky', () => {
    const w = make(), { pos } = canyonAt(CANYON.tunnels[0][0] + 45);
    const up = () => w.sweep(new Vector3(pos.x, 40, pos.z), new Vector3(pos.x, 160, pos.z), 1);
    expect(up()?.what).toBe('block');
    w.apply(boom(1, pos.x, 72, pos.z, 26));
    expect(up()).toBeNull();
  });
});
