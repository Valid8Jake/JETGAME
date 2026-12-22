/** STAND-IN by raid mode, so everyone can start. The compound map thread owns this file and replaces it; keep the ids and the shape. */
import { Vector3 } from 'three';
import type { Doorway, Post, RaidSite, Room } from '@/raid/types';
const G = 60, F = G + 0.3;
const door = (id: string, x: number, z: number, yaw: number, width: number, height: number): Doorway => {
  // Standing outside the door looking at it, `yaw` is where you look.
  const rx = Math.cos(yaw), rz = -Math.sin(yaw), bx = Math.sin(yaw), bz = Math.cos(yaw), w = width / 2 + 0.8;
  const st = (s: number) => ({ x: x + rx * w * s + bx * 0.9, y: F, z: z + rz * w * s + bz * 0.9, yaw });
  return { id, structure: `door-${id}`, x, y: F, z, yaw, width, height, stacks: [st(-1), st(1)] };
};
const room = (id: string, name: string, x0: number, z0: number, x1: number, z1: number): Room => ({ id, name, min: [x0, F, z0], max: [x1, F + 3.4, z1], lamp: [(x0 + x1) / 2, F + 2.8, (z0 + z1) / 2] });
const post = (id: string, kind: Post['kind'], x: number, z: number, yaw: number, o: Partial<Post> = {}): Post => ({ id, kind, x, y: kind === 'yard' ? G : F, z, yaw, ...o });
const S = Math.PI;
/** Middle of the building is (0, -30), 32 x 20 m. Front door faces +Z. A 4 m wide corridor runs back from it; two rooms each side, the office across the back. */
export const SITE: RaidSite = {
  level: { map: 'compound', seed: 41, route: [new Vector3(300, G + 90, 3000), new Vector3(-260, G + 70, 2200), new Vector3(220, G + 60, 1400), new Vector3(0, G + 45, 600), new Vector3(0, G + 30, 40)], routeWidth: 90 },
  ground: G,
  walls: { minX: -48, maxX: 48, minZ: -48, maxZ: 48, top: G + 4.5 },
  approach: [[300, G + 90, 3000], [-260, G + 70, 2200], [220, G + 60, 1400], [0, G + 45, 600], [0, G + 30, 40]],
  starts: [{ x: 300, y: G + 90, z: 3000, yaw: 0.6 }, { x: 335, y: G + 96, z: 3040, yaw: 0.6 }],
  pads: [{ x: -16, y: G, z: 24, yaw: 0 }, { x: 16, y: G, z: 28, yaw: 0 }],
  doors: [door('front', 0, -20, 0, 2.6, 2.8), door('west-1', -2, -24, S / 2, 1.3, 2.4), door('east-1', 2, -24, -S / 2, 1.3, 2.4), door('west-2', -2, -30, S / 2, 1.3, 2.4), door('east-2', 2, -30, -S / 2, 1.3, 2.4), door('office', 0, -33, 0, 1.6, 2.4)],
  rooms: [room('hall', 'Hall', -2, -33, 2, -20), room('west-1', 'Guard room', -16, -27, -2, -20), room('east-1', 'Store', 2, -27, 16, -20), room('west-2', 'Kitchen', -16, -33, -2, -27), room('east-2', 'Radio room', 2, -33, 16, -27), room('office', 'Office', -16, -40, 16, -33)],
  office: 'office', desk: [0, F + 1, -37], roof: [0, G + 8, -30],
  posts: [
    ...([[-9, -16, S], [9, -16, S], [-30, -10, S], [30, -10, S], [-36, 20, -S / 2], [36, 18, S / 2], [-24, 2, S], [24, 0, S]] as const).map(([x, z, yaw], i) => post(`guard-${i + 1}`, 'yard', x, z, yaw, i > 3 ? { route: [[x, G, z], [x, G, z - 14], [x + (x < 0 ? 8 : -8), G, z - 14]] } : {})),
    ...([[-42, 42, 0], [42, 42, 0], [42, -42, S]] as const).map(([x, z, yaw], i) => post(`tower-${i + 1}`, 'tower', x, z, yaw, { y: G + 7, structure: `tower-${i + 1}` })),
    post('inside-1', 'room', -9, -23.5, -S / 2, { room: 'west-1' }), post('inside-2', 'room', 9, -23.5, S / 2, { room: 'east-1' }), post('inside-3', 'room', -9, -30, -S / 2, { room: 'west-2' }),
    post('inside-4', 'room', 9, -30, S / 2, { room: 'east-2' }), post('inside-5', 'room', -8, -36, S, { room: 'office' }), post('target', 'target', 0, -38.2, S, { room: 'office' }),
  ],
  cover: [[-12, -8], [12, -8], [-22, 8], [22, 8], [-6, 6], [6, 4], [-32, -4], [32, -4]].map(([x, z]) => ({ x, y: G, z, yaw: S })),
  nav: {
    points: [[-16, G, 14], [16, G, 14], [0, G, 10], [0, G, -10], [-24, G, -8], [24, G, -8], [0, G, -18.5], [0, F, -21.5], [0, F, -24], [-3.5, F, -24], [3.5, F, -24], [0, F, -30], [-3.5, F, -30], [3.5, F, -30], [0, F, -34.5]],
    links: [{ a: 0, b: 2 }, { a: 1, b: 2 }, { a: 2, b: 3 }, { a: 3, b: 4 }, { a: 3, b: 5 }, { a: 0, b: 4 }, { a: 1, b: 5 }, { a: 3, b: 6 }, { a: 6, b: 7, door: 'front' }, { a: 7, b: 8 }, { a: 8, b: 9, door: 'west-1' }, { a: 8, b: 10, door: 'east-1' }, { a: 8, b: 11 }, { a: 11, b: 12, door: 'west-2' }, { a: 11, b: 13, door: 'east-2' }, { a: 11, b: 14, door: 'office' }],
  },
  building: ['house'],
};
