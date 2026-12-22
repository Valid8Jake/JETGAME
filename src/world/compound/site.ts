import type { Doorway, P3, Post, RaidSite, Room, Spot } from '@/raid/types';
/**
 * Where everything in the raid stands, for the mission, the guards and soldiers on foot. World metres, +Y up.
 * The place is invented: Saltpan Nine, an old desert salt works at the head of a dry valley, held by the private army from Kessa Dam.
 * You fly in from the south (+Z) heading north; the house front faces the pad. Yaw 0 looks along -Z, as jets do.
 */
/** Height of the yard, which is dead level inside the walls. */
export const YARD = 20;
/** Floor inside the house. */
export const FLOOR = YARD + 0.15;
/** Middle of the house. Its walls are square to the world. */
export const HOUSE = { x: 0, z: -30, w: 34, d: 22, storey: 4.15 };
/** Corners of the outer wall, in order. */
export const WALL: [number, number][] = [[-48, 60], [42, 60], [67, 22], [62, -54], [-40, -60], [-68, -20]];
export const WALL_HIGH = 4.6;
/** Gap for the gate, metres along the south wall as world X. */
export const GATE = { x0: 14.5, x1: 23.5, z: 60 };

const S = Math.PI, W = Math.PI / 2, E = -Math.PI / 2, { x: HX, z: HZ } = HOUSE;
const at = (x: number, z: number, y = YARD): P3 => [x, y, z];
const indoors = (x: number, z: number): P3 => [HX + x, FLOOR, HZ + z];
const spot = ([x, y, z]: P3, yaw: number): Spot => ({ x, y, z, yaw });
/** Rooms and doors are given in the house's own axes: x -17..17, z -11 (back) .. 11 (front). */
const room = (id: string, name: string, x0: number, x1: number, z0: number, z1: number, lamp: [number, number]): Room => ({ id, name, min: indoors(x0, z0), max: [HX + x1, YARD + 4, HZ + z1], lamp: [HX + lamp[0], YARD + 3, HZ + lamp[1]] });
/** `yaw` looks in through the door. */
const door = (id: string, x: number, z: number, yaw: number, width: number, height: number): Doorway => {
  const rx = Math.cos(yaw), rz = -Math.sin(yaw), bx = Math.sin(yaw), bz = Math.cos(yaw), w = width / 2 + 0.75;
  const stack = (s: number) => spot(indoors(x + rx * w * s + bx * 0.95, z + rz * w * s + bz * 0.95), yaw);
  return { id, structure: `door-${id}`, ...spot(indoors(x, z), yaw), width, height, stacks: [stack(-1), stack(1)] };
};

/** Middle line of the valley. */
export const valleyX = (z: number) => {
  const k = Math.min(1, Math.max(0, (z - 350) / 900));
  return k * k * (3 - 2 * k) * (260 * Math.sin(z * 0.0021 + 0.6) + 90 * Math.sin(z * 0.0053));
};
export const TOWERS = [{ id: 'tower-1', x: -41, z: 53, yaw: E }, { id: 'tower-2', x: 40, z: 51, yaw: W }, { id: 'tower-3', x: 54, z: -46, yaw: W }];
export const TOWER_FLOOR = YARD + 6.2;

const approach: P3[] = [...Array.from({ length: 15 }, (_, i) => { const z = 3400 - i * 225; return at(valleyX(z), z, YARD + 45); }), at(0, 130, YARD + 26), at(0, 32, YARD + 14)];
const heading = Math.atan2(approach[0][0] - approach[1][0], approach[0][2] - approach[1][2]);
const yard = (n: number, x: number, z: number, yaw: number, route: [number, number][] = []): Post => ({ id: `guard-${n}`, kind: 'yard', ...spot(at(x, z), yaw), ...(route.length ? { route: [at(x, z), ...route.map(([a, b]) => at(a, b))] } : {}) });
const inside = (id: string, x: number, z: number, yaw: number, where: string, kind: Post['kind'] = 'room'): Post => ({ id, kind, ...spot(indoors(x, z), yaw), room: where });

export const SITE: RaidSite = {
  level: { map: 'compound', seed: 41 },
  ground: YARD,
  // The wall has six sides. This is the box round it.
  walls: { minX: Math.min(...WALL.map((p) => p[0])), maxX: Math.max(...WALL.map((p) => p[0])), minZ: Math.min(...WALL.map((p) => p[1])), maxZ: Math.max(...WALL.map((p) => p[1])), top: YARD + WALL_HIGH + 0.3 },
  approach,
  starts: [spot(approach[0], heading), { x: approach[0][0] + 34, y: approach[0][1] + 6, z: approach[0][2] + 40, yaw: heading }],
  pads: [spot(at(0, 32), 0), spot(at(-34, 24), 0)],
  // A ring: hall, bunk room, radio room, office, salt store and back to the hall. So the office has two doors.
  doors: [
    door('front', 0, 10.75, 0, 3.2, 3), door('bunks', -6, 6, W, 1.7, 2.35), door('store', 6, 6, E, 1.7, 2.35), door('radio', -12, 1, 0, 1.7, 2.35),
    door('office', 4, -5, E, 1.7, 2.35), door('office-side', 11, 1, 0, 1.7, 2.35),
  ],
  rooms: [
    room('hall', 'Hall', -5.85, 5.85, 1.15, 10.5, [0, 6]), room('bunks', 'Bunk room', -16.5, -6.15, 1.15, 10.5, [-11.5, 6]), room('store', 'Salt store', 6.15, 16.5, 1.15, 10.5, [11.5, 6]),
    room('radio', 'Radio room', -16.5, 3.85, -10.5, 0.85, [-6.5, -5]), room('office', 'Office', 4.15, 16.5, -10.5, 0.85, [10.5, -5]),
  ],
  office: 'office', desk: [HX + 10.6, FLOOR + 1, HZ - 7.6], roof: [HX, YARD + 8.3, HZ],
  posts: [
    yard(1, -9, -13.6, S, [[-24, -13], [-24, 2]]), yard(2, 9, -14.6, S, [[24, -13], [24, 4]]), yard(3, 35, 2, W, [[35, 22]]), yard(4, -37, 0, E, [[-37, -20]]),
    yard(5, 19, 48, W, [[19, 28]]), yard(6, 4, -14.6, S), yard(7, -23, 4, S), yard(8, -26, -38, W, [[-26, -14]]),
    ...TOWERS.map((t): Post => ({ id: t.id, kind: 'tower', ...spot(at(t.x, t.z, TOWER_FLOOR), t.yaw), structure: t.id })),
    inside('inside-1', -3.6, 2.2, S, 'hall'), inside('inside-2', -13, 7, E, 'bunks'), inside('inside-3', 12.8, 5, W, 'store'), inside('inside-4', -10.5, -8.3, S, 'radio'), inside('inside-5', 6, -8.2, S, 'office'),
    inside('target', 10.5, -8.9, S, 'office', 'target'),
  ],
  cover: [
    [-9.5, 12.2, S], [9, 12, S], [-18, -1.6, S], [18, 14.4, S], [-27, 7.2, S], [1.2, -2.6, S], [30, 11.2, S], [-11, -17.6, S],
    [-9.5, 15.8, 0], [9, 15.6, 0], [1.2, 0.6, 0], [-18, 1.6, 0], [18, 17.6, 0],
  ].map(([x, z, yaw]) => spot(at(x, z), yaw)),
  nav: {
    points: [
      at(0, 17), at(-14, 8), at(14, 5), at(-13, -8), at(13, -8), at(0, -14), at(-22, 13), at(26, 20), at(-29, -10), at(27, -10), // 0-9 the yard
      at(-23, -45), at(23, -45), at(0, -48), at(19, 40), at(-20, 44), // 10-14 round the back, and by the gate
      indoors(0, 8.6), indoors(3.2, 6), indoors(-3.2, 6), indoors(-8, 6), indoors(-12, 2.6), indoors(-12, -1.2), indoors(-4, -2), indoors(2.4, -5), indoors(5.7, -5), // 15-23 hall, bunks, radio, office
      indoors(8, 6), indoors(11, 2.8), indoors(11, -0.8), // 24-26 store, office
      at(0, 32), at(-34, 24), indoors(7.4, -6), indoors(7.4, -9), indoors(13.9, -6), indoors(13.9, -8.8), // 27-32 pads, both sides of the desk
    ],
    links: [
      ...([[0, 1], [0, 2], [1, 3], [2, 4], [3, 5], [4, 5], [1, 6], [2, 7], [3, 8], [4, 9], [7, 9], [8, 10], [9, 11], [10, 12], [11, 12], [7, 13], [6, 14], [27, 0], [27, 7], [28, 6], [27, 28],
        [15, 16], [15, 17], [16, 17], [18, 19], [20, 21], [21, 22], [23, 26], [24, 25], [23, 29], [26, 29], [29, 30], [26, 31], [31, 32]] as const).map(([a, b]) => ({ a, b })),
      { a: 5, b: 15, door: 'front' }, { a: 17, b: 18, door: 'bunks' }, { a: 19, b: 20, door: 'radio' }, { a: 22, b: 23, door: 'office' }, { a: 16, b: 24, door: 'store' }, { a: 25, b: 26, door: 'office-side' },
    ],
  },
  building: ['house'],
};
export const roomAt = (x: number, z: number): string | null => SITE.rooms.find((r) => x > r.min[0] && x < r.max[0] && z > r.min[2] && z < r.max[2])?.id ?? null;
const lamp = ([x, y, z]: P3, colour: string, range: number, power: number) => ({ pos: { x, y, z }, colour, range, power });
/** For renderer.setLamps(), which takes eight: one in each room, one under the porch, two on the yard's poles. */
export const LAMPS = [
  lamp(SITE.rooms[0].lamp!, '#ffd9a0', 11, 0.55), lamp(SITE.rooms[1].lamp!, '#ffc98a', 11, 0.5), lamp(SITE.rooms[2].lamp!, '#ffc98a', 11, 0.5), lamp(SITE.rooms[3].lamp!, '#bfe0d8', 14, 0.5), lamp(SITE.rooms[4].lamp!, '#ffe0a8', 12, 0.55),
  lamp(at(0, -16.4, YARD + 3.2), '#ffb070', 12, 0.6), lamp(at(-15, -10.4, YARD + 5.2), '#ffbe78', 21, 0.8), lamp(at(15, -10.4, YARD + 5.2), '#ffbe78', 21, 0.8),
];
