import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Boom, MapId } from '@/contracts';
import { createWorld } from '@/world';
const boom = (seq: number, x: number, z: number, y: number, o: Partial<Boom> = {}): Boom => ({ seq, kind: 'blast', x, y, z, radius: 16, dig: 1, power: 3, by: 't', ...o });
/** Somewhere dry. */
const land = (w: ReturnType<typeof createWorld>) => { for (let i = 0; i < 4000; i++) { const x = (i % 63) * 90 - 2800, z = Math.floor(i / 63) * 90 - 2800; if (w.ground(x, z) > 25) return [x, z]; } throw new Error('no land'); };
describe.each(['islands', 'canyon', 'snow', 'strait'] as MapId[])('%s', (map) => {
  it('gives the same world and the same damage twice', () => {
    const run = () => {
      const w = createWorld({ map, seed: 7 }), [x, z] = land(w), out: unknown[] = [];
      for (let i = 0; i < 6; i++) out.push(w.apply(boom(i + 1, x + i * 9, z, w.ground(x + i * 9, z))));
      for (let i = 0; i < 200; i++) out.push(w.ground(x - 60 + (i % 20) * 8, z - 40 + Math.floor(i / 20) * 8));
      return JSON.stringify(out);
    };
    expect(run()).toBe(run());
  });
  it('digs a hole and fells the trees in it', () => {
    const w = createWorld({ map, seed: 7 }), [x, z] = land(w), before = w.ground(x, z);
    w.apply(boom(1, x, z, before));
    expect(before - w.ground(x, z)).toBeGreaterThan(5);
    expect(w.apply(boom(2, x, z, before)).trees).toHaveLength(0);
  });
  it('stops a jet at the ground', () => {
    const w = createWorld({ map, seed: 7 }), [x, z] = land(w), h = w.ground(x, z);
    expect(w.sweep(new Vector3(x, h + 200, z), new Vector3(x, h - 50, z), 2)).not.toBeNull();
    expect(w.sweep(new Vector3(x, 2500, z), new Vector3(x + 50, 2500, z), 2)).toBeNull();
  });
});
describe('structures', () => {
  it('drop what they were holding up', () => {
    const w = createWorld({ map: 'islands', seed: 7 });
    expect(w.standing('arch-1')).toBe(1);
    const p = w.sweep(new Vector3(260, 40, -1300), new Vector3(330, 40, -1700), 40);
    expect(p?.what).toBe('block');
    for (const s of [-1, 1]) w.apply(boom(s + 2, 260 + s * 42 * Math.cos(0.35), -1500 - s * 42 * Math.sin(0.35), 2, { radius: 26 }));
    expect(w.standing('arch-1')).toBeLessThan(0.35);
  });
});
it('reset() puts everything back', () => {
  const w = createWorld({ map: 'islands', seed: 7 }), [x, z] = land(w), look = () => { const o: unknown[] = [w.standing('arch-1')]; for (let i = 0; i < 200; i++) { const a = x - 60 + (i % 20) * 8, b = z - 40 + Math.floor(i / 20) * 8; o.push(w.ground(a, b), w.sweep(new Vector3(a - 20, w.ground(a, b) + 7, b), new Vector3(a + 20, w.ground(a, b) + 7, b), 1)?.what); } return JSON.stringify(o); };
  const before = look();
  for (let i = 0; i < 5; i++) w.apply(boom(i + 1, x + i * 9, z, w.ground(x + i * 9, z)));
  w.apply(boom(6, 220, -1500, 2, { radius: 40 }));
  expect(look()).not.toBe(before); w.reset(); expect(look()).toBe(before);
});
