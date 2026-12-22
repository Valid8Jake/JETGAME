import { expect, test } from 'vitest';
import { Vector3 } from 'three';
import type { SolidBox, StructurePlacement } from '@/contracts';
import { createStructures } from '@/world/structures';

const hut: StructurePlacement = {
  id: 'hut', x: 100, y: 10, z: -50, yaw: 0.6,
  def: { id: 'hut', blocks: [
    { pos: [0, 1, 0], size: [6, 2, 1], color: '#888', strength: 2, anchor: true },
    { pos: [20, 1, 0], size: [2, 2, 2], color: '#888', strength: 1, anchor: true },
  ] },
};
const near = (s: ReturnType<typeof createStructures>, r: number) => { const l: SolidBox[] = []; s.near(100, 11, -50, r, (b) => l.push({ ...b })); return l; };

test('near() finds only the blocks in reach, where sweep() meets them', () => {
  const s = createStructures([hut], () => 10), [b, ...rest] = near(s, 3);
  expect([b.index, rest.length]).toEqual([0, 0]);
  const end = new Vector3(b.x + 2.9 * b.cos, b.y, b.z - 2.9 * b.sin), side = new Vector3(b.sin, 0, b.cos);
  const hit = s.sweep(end.clone().addScaledVector(side, 5), end.clone().addScaledVector(side, -5), 0, Infinity);
  expect(hit?.dist).toBeCloseTo(4.5, 3);
});
test('near() leaves out broken blocks', () => {
  const s = createStructures([hut], () => 10);
  expect(near(s, 60).length).toBe(2);
  s.apply({ seq: 1, kind: 'blast', x: 100, y: 11, z: -50, radius: 2, dig: 0, power: 3, by: 'p1' }, []);
  expect(near(s, 60).map((b) => b.index)).toEqual([1]);
});
