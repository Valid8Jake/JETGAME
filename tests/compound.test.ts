import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Boom, SolidBox } from '@/contracts';
import type { P3 } from '@/raid/types';
import { createWorld } from '@/world';
import { SITE } from '@/world/compound';
const make = () => createWorld(SITE.level);
const boom = (seq: number, [x, y, z]: P3, radius: number, power: number, dig = 0): Boom => ({ seq, kind: 'blast', x, y, z, radius, dig, power, by: 't' });
/** Structures a standing person would be inside of, feet at p. Steps up to 0.35 m are fine. */
const inWay = (w: ReturnType<typeof make>, [x, y, z]: P3, r = 0.35) => {
  const out = new Set<string>();
  for (const h of [0.75, 1.1, 1.45]) w.near(x, y + h, z, r, (b: SolidBox) => out.add(b.structure));
  return [...out];
};
const G = SITE.ground, along = (a: P3, b: P3, f: (p: P3) => void, step = 0.25) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / step); for (let i = 0; i <= n; i++) f([a[0] + ((b[0] - a[0]) * i) / n, Math.max(a[1], b[1]), a[2] + ((b[2] - a[2]) * i) / n]); };

describe('raid compound', () => {
  it('has a dead level yard', () => {
    const w = make();
    for (let x = -60; x <= 60; x += 6) for (let z = -52; z <= 58; z += 5) expect(w.ground(x, z)).toBe(G);
  });
  it('keeps both pads clear for 11 m', () => {
    const w = make();
    for (const p of SITE.pads) for (let r = 0; r <= 11; r++) for (let a = 0; a < 6.28; a += 0.3) {
      const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      w.near(x, G + 2, z, 1.5, (b) => { throw new Error(`${b.structure} on a pad`); });
      expect(w.sweep(new Vector3(x, G + 30, z), new Vector3(x, G + 0.5, z), 0.1)?.what ?? 'ground').toBe('ground');
    }
  });
  it('lets a helicopter fly the valley to the yard', () => {
    const w = make(), v = SITE.approach.map((p) => new Vector3(...p));
    for (const lift of [-20, 0, 15]) for (let i = 1; i < v.length - 1; i++) { const up = new Vector3(0, lift < 0 && i > 13 ? 0 : lift, 0), h = w.sweep(v[i - 1].clone().add(up), v[i].clone().add(up), 9); expect(h && `${h.what} ${h.structure} ${h.pos.toArray()}`).toBeNull(); }
  });
  it('gives everyone room to stand', () => {
    const w = make();
    for (const p of [...SITE.posts, ...SITE.cover.map((c, i) => ({ ...c, id: `cover-${i}` })), ...SITE.doors.flatMap((d) => d.stacks.map((s) => ({ ...s, id: `stack ${d.id}` })))]) expect(inWay(w, [p.x, p.y, p.z], 0.3), p.id).toEqual([]);
    for (const p of SITE.posts) for (let i = 1; i < (p.route?.length ?? 0); i++) along(p.route![i - 1], p.route![i], (q) => expect(inWay(w, q), `${p.id} ${q}`).toEqual([]));
  });
  it('has clear walks, with a door across exactly the links that say so', () => {
    const w = make(), { points, links } = SITE.nav;
    for (const l of links) { const met = new Set<string>(); along(points[l.a], points[l.b], (q) => inWay(w, q).forEach((s) => met.add(s))); expect([...met], `${l.a}-${l.b}`).toEqual(l.door ? [`door-${l.door}`] : []); }
    const seen = new Set([0]); for (let n = 0; n < points.length; n++) for (const l of links) { if (seen.has(l.a)) seen.add(l.b); if (seen.has(l.b)) seen.add(l.a); }
    expect(seen.size).toBe(points.length);
  });
  it('has cover that stops a shot to the chest when crouched', () => {
    const w = make();
    for (const c of SITE.cover) { const a = new Vector3(c.x, G + 0.8, c.z), dir = new Vector3(-Math.sin(c.yaw), 0, -Math.cos(c.yaw)); expect(w.sweep(a, a.clone().addScaledVector(dir, 3.5), 0.03)?.what, `${c.x},${c.z}`).toBe('block'); }
  });
  it('opens each door with a small charge and leaves the walls standing', () => {
    const w = make();
    SITE.doors.forEach((d, i) => { expect(w.standing(d.structure)).toBe(1); w.apply(boom(i + 1, [d.x, d.y + 1.2, d.z], 2, 2)); expect(w.standing(d.structure), d.id).toBeLessThan(0.5); });
    expect(w.standing('house')).toBeGreaterThan(0.95);
  });
  it('drops a tower when its legs go', () => {
    const w = make(), t = SITE.posts.find((p) => p.id === 'tower-1')!;
    w.apply(boom(1, [t.x, G + 1, t.z], 4, 2)); expect(w.standing('tower-1')).toBeLessThan(0.1);
  });
  it('caves in where the jets hit, the same way twice, and mends', () => {
    const run = () => { const w = make(); const out = [0, 1, 2].map((i) => w.apply(boom(i + 1, [SITE.roof[0] + (i - 1) * 9, SITE.roof[1], SITE.roof[2]], 11, 3, 1)).blocks.length); return { w, out, left: w.standing('house') }; };
    const a = run(), b = run();
    expect(a.out).toEqual(b.out); expect(a.left).toBe(b.left); expect(a.left).toBeLessThan(0.6);
    a.w.reset(); expect(a.w.standing('house')).toBe(1);
  });
});
