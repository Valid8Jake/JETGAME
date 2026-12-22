/** A plain yard, a two-storey house and a tower on flat ground, for tests and the lab. The game itself uses the compound map. */
import { Scene, Vector3 } from 'three';
import type { BlockDef, Boom, Broken, World } from '@/contracts';
import { createStructures } from '@/world/structures';
import type { Post, RaidSite } from '@/raid/types';

const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: string, strength: number, anchor = false): BlockDef => ({ pos: [x, y + h / 2, z], size: [w, h, d], color, strength, anchor });
const CRATE = '#7d8a58', WALL = '#c99a7a', FLOOR = '#8a6248';
export function createTestLevel(look = {} as World['look']): { world: World; site: RaidSite } {
  const crates = [[-9, 2], [-3, -4], [5, 0], [11, -6], [-13, -8], [2, 9], [-7, 12], [9, 11]].map(([x, z], i) => ({ id: `crate-${i}`, def: { id: `crate-${i}`, blocks: [box(0, 0, 0, 2, 1.1, 1.2, CRATE, 1, true)] }, x, y: 0, z, yaw: 0 }));
  // House: 14 x 10, door in the +Z side, stairs up the left, a room on top.
  const h: BlockDef[] = [];
  for (const y of [0.2, 3.4]) {
    for (let x = -6; x <= 6; x += 2) {
      h.push(box(x, y, -5, 2, 3, 0.3, WALL, 2, y < 1));
      if (x !== 0 || y > 1) h.push(box(x, y, 5, 2, y > 1 && x === 0 ? 1 : 3, 0.3, WALL, 2, y < 1));
    }
    for (let z = -4; z <= 4; z += 2) for (const x of [-7, 7]) h.push(box(x, y, z, 0.3, 3, 2, WALL, 2, y < 1));
  }
  h.push(box(0, 0, 0, 14, 0.2, 10, FLOOR, 3, true));
  // Upper floor in strips, with a gap over the stairs.
  for (let x = -6; x <= 6; x += 2) for (let z = -4; z <= 4; z += 2) if (x !== -6 || z < -2 || z > 2) h.push(box(x, 3.2, z, 2, 0.2, 2, FLOOR, 2));
  for (let i = 0; i < 9; i++) h.push(box(-6.1, 0.2 + 0.0, 3.0 - i * 0.6, 1.6, 0.36 * (i + 1) - 0.18, 0.6, FLOOR, 2, true));
  h.push(box(3, 3.4, 1, 2, 1, 0.9, FLOOR, 1), box(2, 0.2, 0, 1.6, 1, 0.9, FLOOR, 1, true));
  // Tower: four legs, a deck and a rail.
  const t: BlockDef[] = [];
  for (const x of [-1.6, 1.6]) for (const z of [-1.6, 1.6]) t.push(box(x, 0, z, 0.4, 6, 0.4, FLOOR, 2, true));
  t.push(box(0, 6, 0, 4, 0.3, 4, FLOOR, 2));
  for (const k of [-1.9, 1.9]) t.push(box(k, 6.3, 0, 0.2, 1, 4, FLOOR, 1), box(0, 6.3, k, 3.6, 1, 0.2, FLOOR, 1));
  const structures = [...crates, { id: 'house', def: { id: 'test-house', blocks: h }, x: 0, y: 0, z: -22, yaw: 0 }, { id: 'tower', def: { id: 'test-tower', blocks: t }, x: 18, y: 0, z: -14, yaw: 0 }];
  const ground = () => 0, built = createStructures(structures, ground), scene = new Scene();
  scene.add(built.root);
  const post = (id: string, kind: Post['kind'], x: number, y: number, z: number, yaw: number, o: Partial<Post> = {}): Post => ({ id, kind, x, y, z, yaw, ...o });
  const posts: Post[] = [
    post('yard-1', 'yard', -10, 0, -10, Math.PI, { route: [[-10, 0, -10], [8, 0, -9], [8, 0, 4], [-10, 0, 5]] }),
    post('yard-2', 'yard', 3, 0, -14, Math.PI),
    post('yard-3', 'yard', -3, 0, -14, Math.PI),
    post('tower-1', 'tower', 18, 6.3, -14, Math.PI * 0.75),
    post('room-1', 'room', 4, 0.2, -24, Math.PI / 2),
    post('target', 'target', 4, 3.4, -23, Math.PI / 2),
  ];
  const world: World = {
    scene, map: 'compound', spec: { map: 'compound', seed: 1 }, look, water: null, route: [], near: built.near,
    height: ground, ground, normal: (_x, _z, o) => o.set(0, 1, 0),
    spawn: () => { throw new Error('no jets here'); },
    sweep(a, b, r) {
      let best = Infinity, floor = null;
      const y0 = a.y - r * 0.6, y1 = b.y - r * 0.6;
      if (y1 < 0) { const k = y0 <= 0 ? 0 : y0 / (y0 - y1); best = a.distanceTo(b) * k; floor = { pos: new Vector3().lerpVectors(a, b, k).setY(0), normal: new Vector3(0, 1, 0), what: 'ground' as const, dist: best }; }
      return built.sweep(a, b, r, best) ?? floor;
    },
    apply(b: Boom): Broken { const out: Broken = { trees: [], blocks: [], ground: false, water: false }; built.apply(b, out.blocks); return out; },
    reset: () => built.mend(), standing: built.standing,
    update(dt, cam) { built.update(dt, new Vector3().setFromMatrixPosition(cam.matrixWorld), () => {}); },
    dispose() { built.dispose(); },
  };
  return { world, site: { posts, rooms: [{ id: 'office', name: 'Office', min: [-7, 3.4, -27], max: [7, 6.4, -17] }] } as unknown as RaidSite };
}
