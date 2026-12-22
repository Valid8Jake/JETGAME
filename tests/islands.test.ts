import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Boom, LevelSpec } from '@/contracts';
import { createWorld } from '@/world';
import { arch } from '@/world/kits/rock';
import { coaster } from '@/world/kits/harbour';
import islands from '@/world/maps/islands';
const boom = (seq: number, x: number, y: number, z: number, o: Partial<Boom> = {}): Boom => ({ seq, kind: 'blast', x, y, z, radius: 12, dig: 0.7, power: 2, by: 't', ...o });
const make = (seed = 7, o: Partial<LevelSpec> = {}) => islands.create({ map: 'islands', seed, ...o });
const find = (m: ReturnType<typeof make>, id: string) => { const p = m.structures.find((s) => s.id === id); if (!p) throw new Error(`no ${id}`); return p; };
/** Block centre in the world. */
const at = (p: ReturnType<typeof find>, b: { pos: number[] }) => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw); return [p.x + b.pos[0] * c + b.pos[2] * s, p.y + b.pos[1], p.z - b.pos[0] * s + b.pos[2] * c] as const; };

describe('islands', () => {
  it('has every place on every seed, standing on something', () => {
    for (let seed = 1; seed <= 24; seed++) {
      const m = make(seed), ids = m.structures.map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ['arch-1', 'arch-2', 'lighthouse', 'bridge-1', 'quay', 'jetty-1', 'jetty-2', 'jetty-3', 'church', 'village-1', 'village-9', 'boat-1', 'boat-12', 'farm-3', 'truck-1']) expect(ids, `seed ${seed}`).toContain(id);
      for (const p of m.structures) for (const b of p.def.blocks) if (b.anchor) {
        const [x, y, z] = at(p, b);
        expect(m.base(x, z), `seed ${seed} ${p.id} hangs`).toBeGreaterThan(y - b.size[1] / 2 - 1.5);
      }
      // Boats float in water, streets are above it.
      for (const p of m.structures) if (p.id.startsWith('boat')) expect(m.base(p.x, p.z), `seed ${seed} ${p.id} aground`).toBeLessThan(-2);
      else if (/village|farm|church|shed/.test(p.id)) expect(m.base(p.x, p.z)).toBeGreaterThan(1.5);
    }
  });
  it('lets a jet through the arches and under the bridge', () => {
    for (const seed of [1, 7, 42]) {
      const w = createWorld({ map: 'islands', seed }), m = make(seed);
      for (const [id, y] of [['arch-1', 28], ['arch-2', 28], ['bridge-1', 16]] as const) {
        const p = find(m, id), s = new Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw)), mid = new Vector3(p.x, y, p.z);
        // A bridge has a pier in the middle: go through the next opening.
        if (id === 'bridge-1') mid.add(new Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw)).multiplyScalar(23));
        expect(w.sweep(mid.clone().addScaledVector(s, 90), mid.clone().addScaledVector(s, -90), 9), `seed ${seed} ${id}`).toBeNull();
      }
    }
  });
  it('breaks: lighthouse, houses, jetty, boats, bridge', () => {
    const w = createWorld({ map: 'islands', seed: 7 }), m = make(7);
    let n = 0;
    const hit = (id: string, y: number, o: Partial<Boom> = {}) => { const p = find(m, id); return w.apply(boom(++n, p.x, p.y + y, p.z, o)); };
    // A missile at the foot of the tower drops all of it.
    expect(hit('lighthouse', 6).blocks.some((b) => b.fell)).toBe(true);
    expect(w.standing('lighthouse')).toBeLessThan(0.4);
    hit('village-2', 3); expect(w.standing('village-2')).toBeLessThan(0.85);
    hit('church', 3); expect(w.standing('church')).toBeLessThan(0.8);
    const j = find(m, 'jetty-1');
    w.apply(boom(++n, j.x + 30 * Math.sin(j.yaw), 1, j.z + 30 * Math.cos(j.yaw), { radius: 6, power: 1 }));
    expect(w.standing('jetty-1')).toBeLessThan(0.9); expect(w.standing('jetty-1')).toBeGreaterThan(0.4);
    hit('boat-1', 1); expect(w.standing('boat-1')).toBeLessThan(0.1);
    // Missiles only dent the big ship; a laser bomb sinks it.
    hit('boat-6', 14); expect(w.standing('boat-6')).toBeGreaterThan(0.4);
    hit('boat-6', 1, { radius: 24, power: 3 }); expect(w.standing('boat-6')).toBeLessThan(0.3);
    const before = w.standing('bridge-1');
    hit('bridge-1', 20, { radius: 24, power: 3 });
    expect(before).toBe(1); expect(w.standing('bridge-1')).toBeLessThan(0.9); expect(w.standing('bridge-1')).toBeGreaterThan(0.3);
  });
  it('leaves a near miss standing', () => {
    const w = createWorld({ map: 'islands', seed: 7 }), p = find(make(7), 'boat-12');
    w.apply(boom(1, p.x + 32, 1, p.z + 20));
    expect(w.standing('boat-12')).toBe(1);
  });
  it('keeps a course clear, open at the end, and holds up arches a level adds', () => {
    // Straight over the town and the big island, then away.
    const route = [new Vector3(0, 60, 3000), new Vector3(690, 60, 560), new Vector3(2200, 70, 900), new Vector3(2600, 90, -1500), new Vector3(0, 60, -4500)];
    const gate = { id: 'gate', def: arch(70, 60, 20), x: 1300, y: 0, z: -3000, yaw: 0 };
    const spec: LevelSpec = { map: 'islands', seed: 3, route, routeWidth: 50, structures: [gate] }, w = createWorld(spec), m = islands.create(spec);
    for (let i = 0; i + 1 < route.length; i++) for (let t = 0; t <= 1; t += 0.02) {
      const p = route[i].clone().lerp(route[i + 1], t);
      expect(m.base(p.x, p.z)).toBeLessThanOrEqual(p.y - 28);
    }
    for (let i = 0; i < 2; i++) expect(w.sweep(route[i], route[i + 1], 6)).toBeNull();
    // Hills between the last point and the first are left alone.
    const plain = make(3);
    expect(m.base(-1100, -3300)).toBeCloseTo(plain.base(-1100, -3300));
    w.apply(boom(1, 1300, 90, -3000, { radius: 6, power: 1 }));
    expect(w.standing('gate')).toBe(1);
  });
  it('builds a ship you can recognise by size', () => {
    const d = coaster(1); expect(Math.max(...d.blocks.map((b) => Math.abs(b.pos[2]) + b.size[2] / 2))).toBeGreaterThan(28);
  });
});
