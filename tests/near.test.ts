import { expect, test } from 'vitest';
import { Vector3 } from 'three';
import type { NearBlock, StructurePlacement } from '@/contracts';
import { createStructures } from '@/world/structures';

const hut: StructurePlacement = {
  id: 'hut', x: 100, y: 10, z: -50, yaw: 0.6,
  def: { id: 'hut', blocks: [
    { pos: [0, 1, 0], size: [6, 2, 1], color: '#888', strength: 2, anchor: true },
    { pos: [20, 1, 0], size: [2, 2, 2], color: '#888', strength: 1, anchor: true },
  ] },
};
const make = () => createStructures([hut], () => 10);

test('finds only the blocks in reach, in world space', () => {
  const s = make(), out: NearBlock[] = [];
  s.near(100, 11, -50, 3, out);
  expect(out.map((b) => b.index)).toEqual([0]);
  const b = out[0];
  // The end of the wall, worked out from the answer, is where a sweep meets the wall.
  const end = new Vector3(b.x + 2.9 * b.cos, b.y, b.z - 2.9 * b.sin), side = new Vector3(b.sin, 0, b.cos);
  const hit = s.sweep(end.clone().addScaledVector(side, 5), end.clone().addScaledVector(side, -5), 0, Infinity);
  expect(hit?.dist).toBeCloseTo(4.5, 3);
});

test('reuses the array and leaves out broken blocks', () => {
  const s = make(), out: NearBlock[] = [];
  s.near(100, 11, -50, 60, out);
  expect(out.length).toBe(2);
  const first = out[0];
  s.apply({ seq: 1, kind: 'blast', x: 100, y: 11, z: -50, radius: 2, dig: 0, power: 3, by: 'p1' }, []);
  s.near(100, 11, -50, 60, out);
  expect(out.map((b) => b.index)).toEqual([1]);
  expect(out[0]).toBe(first);
});
