/** The blocks round the yard in 2 m squares, so finding a way does not have to ask the whole world each step. Follows what breaks. */
import type { Broken, World } from '@/contracts';
import type { Vector3 } from '@/core/math';
import { RADIUS, STEP } from './body';

interface Solid { x: number; y: number; z: number; hx: number; hy: number; hz: number; cos: number; sin: number; name: string }
const SQ = 2;
export function createSolids(w: World, at: { x: number; y: number; z: number }, reach: number) {
  const grid = new Map<number, Solid[]>(), key = (i: number, j: number) => (i + 32768) * 65536 + j + 32768, sq = (v: number) => Math.floor(v / SQ);
  const over = (b: Solid, f: (k: number) => void) => {
    const ex = Math.abs(b.cos) * b.hx + Math.abs(b.sin) * b.hz + 0.3, ez = Math.abs(b.sin) * b.hx + Math.abs(b.cos) * b.hz + 0.3;
    for (let i = sq(b.x - ex); i <= sq(b.x + ex); i++) for (let j = sq(b.z - ez); j <= sq(b.z + ez); j++) f(key(i, j));
  };
  const all = new Map<string, Solid>();
  w.near(at.x, at.y, at.z, reach, (o) => {
    const b: Solid = { x: o.x, y: o.y, z: o.z, hx: o.hx, hy: o.hy, hz: o.hz, cos: o.cos, sin: o.sin, name: `${o.structure}#${o.index}` };
    all.set(b.name, b);
    over(b, (k) => { const l = grid.get(k); if (l) l.push(b); else grid.set(k, [b]); });
  });
  /** Does a ball going a to b touch the block? The same rounding as world.sweep. */
  const cuts = (b: Solid, ax: number, ay: number, az: number, bx: number, by: number, bz: number, grow: number): boolean => {
    const px = ax - b.x, pz = az - b.z, qx = bx - b.x, qz = bz - b.z;
    const x0 = px * b.cos - pz * b.sin, z0 = px * b.sin + pz * b.cos, y0 = ay - b.y;
    const dx = qx * b.cos - qz * b.sin - x0, dz = qx * b.sin + qz * b.cos - z0, dy = by - ay;
    let t0 = 0, t1 = 1;
    for (let n = 0; n < 3; n++) {
      const o = n === 0 ? x0 : n === 1 ? y0 : z0, d = n === 0 ? dx : n === 1 ? dy : dz, h = (n === 0 ? b.hx : n === 1 ? b.hy : b.hz) + grow;
      if (Math.abs(d) < 1e-9) { if (Math.abs(o) > h) return false; continue; }
      const u = (-h - o) / d, v = (h - o) / d;
      t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
      if (t0 > t1) return false;
    }
    return true;
  };
  const blocked = (ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean => {
    for (let i = sq(Math.min(ax, bx)); i <= sq(Math.max(ax, bx)); i++) for (let j = sq(Math.min(az, bz)); j <= sq(Math.max(az, bz)); j++) {
      const l = grid.get(key(i, j));
      if (l) for (const b of l) if (cuts(b, ax, ay, az, bx, by, bz, RADIUS * 0.7)) return true;
    }
    return false;
  };
  return {
    /** Highest thing to stand on, from a step above y down to `drop` below. */
    floor(x: number, y: number, z: number, drop: number): number | null {
      const g = w.ground(x, z), hi = y + STEP + 0.05, lo = y - drop;
      let f = g <= hi && g >= lo ? g : -Infinity;
      const l = grid.get(key(sq(x), sq(z)));
      if (l) for (const b of l) {
        const top = b.y + b.hy;
        if (top > hi || top < lo || top <= f) continue;
        const px = x - b.x, pz = z - b.z;
        if (Math.abs(px * b.cos - pz * b.sin) <= b.hx + 0.035 && Math.abs(px * b.sin + pz * b.cos) <= b.hz + 0.035) f = top;
      }
      return f === -Infinity ? null : f;
    },
    /** Room for a body to go from one spot to another. */
    clear(from: Vector3, x: number, y: number, z: number, tall = 1.8): boolean {
      const base = Math.max(from.y, y);
      return !blocked(from.x, base + 0.82, from.z, x, base + 0.82, z) && !blocked(from.x, base + tall - 0.3, from.z, x, base + tall - 0.3, z);
    },
    gone(list: Broken['blocks']) {
      for (const k of list) {
        const b = all.get(`${k.structure}#${k.index}`);
        if (!b) continue;
        all.delete(b.name);
        over(b, (c) => { const l = grid.get(c); if (l) grid.set(c, l.filter((o) => o !== b)); });
      }
    },
  };
}
export type Solids = ReturnType<typeof createSolids>;
