import type { BlockDef, StructureDef } from '@/contracts';
import { box, DARK, deck, PLASTER, wall, WOOD, type Hole } from './parts';
import { HOUSE } from './site';
/** Everything here is local to the house: x -17..17, z -11 (back) .. 11 (front), Y 0 is the yard. */
const { w: W, d: D } = HOUSE, X = W / 2, Z = D / 2, T = 0.5, F = 0.15, UP = 4.3, ROOF = 8.1;
const INNER = ['#b98a94', '#b18290', '#c0929a'], BOARDS = ['#8f5c44', '#85543f', '#99654a', '#7e4f3d'], CONCRETE = ['#a88a90', '#a0838c'], CAP = '#7d4d58';
const window_ = (at: number, bars = false): Hole => ({ at, w: 1.35, sill: 1.35, head: 2.95, pane: true, bars });

/** Two floors and a roof house. Ground floor: hall, bunk room, salt store, radio room and office, joined in a ring. */
export function house(): StructureDef {
  const b: BlockDef[] = [];
  // Footings and floorboards, each its own block, so a bomb can open the cellar earth.
  deck(b, -X, X, -Z, Z, -3, 3.15, 3.1, BOARDS, 3, 11, { anchor: true });
  for (const [y, h, up] of [[F, UP - 0.3 - F, 0], [UP, ROOF - 0.3 - UP, 1]] as const) {
    const front = up ? [-13, -8.5, -4, 0, 4, 8.5, 13] : [-13, -8.8, 8.8, 13];
    const o = { y, h, thick: T, colors: PLASTER, strength: 3, anchor: !up };
    wall(b, { ...o, along: 'x', from: -X, to: X, line: Z - T / 2, seed: 1 + up, out: 1, holes: [...front.map((a) => window_(a)), ...(up ? [] : [{ at: 0, w: 3.2, sill: 0, head: 3 }])] });
    wall(b, { ...o, along: 'x', from: -X, to: X, line: -Z + T / 2, seed: 3 + up, out: -1, holes: (up ? [-13, -7, 0, 7, 13] : [-13, -5]).map((a) => window_(a)) });
    for (const s of [-1, 1]) wall(b, { ...o, along: 'z', from: -Z + T, to: Z - T, line: s * (X - T / 2), seed: 5 + up + s * 9, out: s, holes: [-6, 6].map((a) => window_(a, true)) });
  }
  // Inside walls, ground floor. The openings make a ring: hall, bunks, radio, office, store and back.
  const t = 0.3, inner = { y: F, h: UP - 0.3 - F, thick: t, colors: INNER, anchor: true, strength: 3 }, way = (at: number): Hole => ({ at, w: 1.7, sill: 0, head: 2.5 });
  wall(b, { ...inner, along: 'x', from: -X + T, to: X - T, line: 1, seed: 21, holes: [way(-12), way(11)] });
  wall(b, { ...inner, along: 'z', from: 1 + t / 2, to: Z - T, line: -6, seed: 22, holes: [way(6)] });
  wall(b, { ...inner, along: 'z', from: 1 + t / 2, to: Z - T, line: 6, seed: 23, holes: [way(6)] });
  wall(b, { ...inner, along: 'z', from: -Z + T, to: 1 - t / 2, line: 4, seed: 24, holes: [way(-5)] });
  // Upstairs is one long loft, held up by two rows of posts.
  deck(b, -X, X, -Z, Z, UP - 0.3, 0.3, 3.4, CONCRETE, 3, 12);
  for (const x of [-8.5, 0, 8.5]) for (const z of [-3.6, 3.6]) b.push(box(x, UP, z, 0.45, ROOF - 0.3 - UP, 0.45, WOOD, 1));
  // Roof with a deep overhang, a low parapet, and the roof house to one side.
  deck(b, -X - 0.7, X + 0.7, -Z - 0.7, Z + 0.7, ROOF - 0.3, 0.45, 3.54, [CAP, '#754855'], 3, 13);
  const r = ROOF + 0.15, rh = 2.7;
  const pent = { y: r, h: rh, thick: 0.4, colors: ['#8d6a7c', '#856376'], strength: 2 };
  wall(b, { ...pent, along: 'x', from: -13, to: 1, line: 3.8, seed: 31, out: 1, holes: [-10.4, -6, -1.6].map((at) => ({ at, w: 1.2, sill: 0.9, head: 1.9, pane: true })) });
  wall(b, { ...pent, along: 'x', from: -13, to: 1, line: -7.8, seed: 32 });
  for (const x of [-12.8, 0.8]) wall(b, { ...pent, along: 'z', from: -7.6, to: 3.6, line: x, seed: 33 + x });
  deck(b, -13.5, 1.5, -8.5, 4.5, r + rh, 0.35, 3.2, ['#5f4056', '#583b50'], 2, 14);
  // Roof clutter: a blue dish, a water tank, vents and an aerial.
  b.push(box(5, r, 3, 0.4, 1.2, 0.4, DARK, 1), box(5, r + 1.2, 3.1, 1.3, 2, 0.3, '#6f86c0', 1), box(5, r + 1.55, 3.1, 2, 1.3, 0.34, '#7f96cc', 1), box(5, r + 2.05, 3.6, 0.2, 0.2, 0.8, DARK, 1));
  b.push(box(11, r, -5, 3, 0.4, 3, DARK, 2), box(11, r + 0.4, -5, 2.6, 2.2, 2.6, '#4f6a86', 2), box(11, r + 2.6, -5, 2, 0.3, 2, '#415a76', 1));
  b.push(box(9, r, 5, 1.8, 1, 1.4, '#6a5a72', 1), box(13, r, 5.4, 1.2, 0.8, 1.2, '#6a5a72', 1), box(3.6, r, -8, 0.25, 7, 0.25, DARK, 1), box(3.6, r + 4.6, -8, 2.2, 0.16, 0.16, DARK, 1), box(3.6, r + 5.8, -8, 1.4, 0.16, 0.16, DARK, 1), box(3.6, r + 7, -8, 0.4, 0.4, 0.4, '#ff5a48', 1, { glow: true }));
  // Red porch.
  for (const x of [-3.4, 3.4]) b.push(box(x, -1, Z + 3, 0.42, 4.4, 0.42, '#b9665c', 2, { anchor: true }));
  for (const x of [-2, 2]) b.push(box(x, 3.4, Z + 1.75, 4, 0.42, 3.5, '#d43a34', 1));
  b.push(box(0, -1, Z + 1.7, 8, 1.12, 3.4, '#9b7480', 3, { anchor: true }));
  // Ceiling lamps.
  for (const [x, z] of [[0, 6], [-11.5, 6], [11.5, 6], [-11, -5], [-2, -5], [10.5, -5]]) b.push(box(x, 3.35, z, 0.08, 0.66, 0.08, DARK, 1), box(x, 3.2, z, 1, 0.2, 1, '#4f6f60', 1), box(x, 3.1, z, 0.6, 0.12, 0.6, '#fff0b8', 1, { glow: true }));
  return { id: 'house', blocks: b };
}
/** Double front door: two leaves with panels and brass handles. Every block stands by itself, as the raid asks of doors. */
export function frontDoor(): StructureDef {
  const b: BlockDef[] = [], O = { anchor: true };
  for (const s of [-1, 1]) {
    b.push(box(s * 0.8, 0, 0, 1.57, 2.98, 0.16, '#5f3a3c', 2, O));
    for (const [y, h] of [[0.35, 1.05], [1.65, 1.1]]) for (const f of [-1, 1]) b.push(box(s * 0.82, y, f * 0.09, 1.05, h, 0.05, '#7b4a44', 2, O));
    for (const f of [-1, 1]) b.push(box(s * 0.16, 1.05, f * 0.14, 0.08, 0.6, 0.12, '#e8a93a', 2, O));
  }
  return { id: 'door-front', blocks: b };
}
export function innerDoor(): StructureDef {
  const O = { anchor: true }, b = [box(0, 0, 0, 1.68, 2.33, 0.12, '#6b4038', 2, O)];
  for (const f of [-1, 1]) { for (const y of [0.3, 1.3]) b.push(box(0, y, f * 0.07, 1.1, 0.85, 0.04, '#83523f', 2, O)); b.push(box(0.66, 1.05, f * 0.12, 0.2, 0.08, 0.12, '#e8a93a', 2, O)); }
  return { id: 'door-inner', blocks: b };
}
