import type { BlockDef, StructureDef } from '@/contracts';
import { hash2 } from '@/core/noise';
import { box, DARK, LAMP, pick, WOOD } from './parts';
/** Furniture, room by room. House axes, Y 0 is the yard, the floor is at 0.15. Each piece that touches the floor stands by itself. */
const F = 0.15, ON = { anchor: true }, BOOKS = ['#4f78a8', '#d98a3a', '#e0c9a0', '#6a8a5a', '#b5443c', '#5a8fae'];
type Out = BlockDef[];
const crate = (b: Out, x: number, z: number, s = 1.1, y = F, c = '#8d6a4a') => { b.push(box(x, y, z, s, s, s, c, 1, y <= F ? ON : {}), box(x, y + s * 0.42, z, s + 0.06, s * 0.16, s + 0.06, '#6f5040', 1)); };
const table = (b: Out, x: number, z: number, w: number, d: number, h = 0.85, c = WOOD) => { b.push(box(x, F + h - 0.1, z, w, 0.1, d, c, 1)); for (const i of [-1, 1]) for (const k of [-1, 1]) b.push(box(x + i * (w / 2 - 0.1), F, z + k * (d / 2 - 0.1), 0.12, h - 0.1, 0.12, '#6b4335', 1, ON)); };
/** Shelves against a wall. `face` is the way they look: +1 or -1 along Z. */
function books(b: Out, x: number, z: number, w: number, face: number) {
  b.push(box(x, F, z - face * 0.2, w, 2.7, 0.08, '#5a3530', 1, ON));
  for (const s of [-1, 1]) b.push(box(x + s * (w / 2), F, z, 0.1, 2.7, 0.45, '#6b4036', 1, ON));
  for (let r = 0; r < 4; r++) {
    b.push(box(x, F + 0.1 + r * 0.65, z, w - 0.1, 0.07, 0.42, '#7a4a3c', 1));
    const n = Math.floor((w - 0.3) / 0.3);
    for (let i = 0; i < n; i++) { const h = hash2(i, r, 41); if (h > 0.14) b.push(box(x - w / 2 + 0.27 + i * 0.3, F + 0.17 + r * 0.65, z + face * 0.02, 0.26, 0.36 + 0.13 * hash2(i, r, 42), 0.3, pick(BOOKS, hash2(i, r, 43)))); }
  }
  b.push(box(x, F + 2.7, z, w + 0.2, 0.1, 0.5, '#7a4a3c', 1));
}
const hall = (b: Out) => {
  b.push(box(0, F, 6.6, 2.4, 0.03, 7.4, '#b5443c', 1, ON));
  // A stone counter to hide behind, facing the door.
  b.push(box(0, F, 3.2, 1.7, 1.1, 0.7, '#8f7484', 2, ON), box(-1.7, F, 3.2, 1.7, 1.1, 0.7, '#87697c', 2, ON), box(0, F + 1.1, 3.2, 1.8, 0.1, 0.9, WOOD, 1), box(-1.7, F + 1.1, 3.2, 1.8, 0.1, 0.9, WOOD, 1), box(-1.9, F + 1.2, 3.2, 0.5, 0.35, 0.35, '#5a7a8a', 1));
  for (const s of [-1, 1]) b.push(box(s * 4.8, F, 9.4, 0.7, 0.6, 0.7, '#a5563f', 1, ON), box(s * 4.8, F + 0.6, 9.4, 0.9, 0.9, 0.9, '#5a7f4a', 1));
  b.push(box(4.6, F, 2, 1.8, 0.5, 0.6, WOOD, 1, ON));
};
const bunks = (b: Out) => {
  for (const z of [3, 5.6, 9]) {
    for (const [i, k] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.push(box(-15.3 + i * 1.02, F, z + k * 0.45, 0.1, 1.9, 0.1, DARK, 1, ON));
    for (const y of [0.4, 1.5]) b.push(box(-15.3, F + y, z, 2.1, 0.2, 1, '#6f7a5a', 1), box(-16.1, F + y + 0.2, z, 0.45, 0.14, 0.8, '#e0d0b8', 1));
  }
  for (let i = 0; i < 4; i++) b.push(box(-10.6 + i * 0.75, F, 9.95, 0.72, 2, 0.6, i % 2 ? '#5f7080' : '#566676', 2, ON));
  table(b, -9.4, 3, 1.6, 1.1); b.push(box(-9.6, F + 0.85, 3, 0.3, 0.3, 0.3, LAMP, 1, { glow: true })); crate(b, -8, 2.1, 0.6);
};
const store = (b: Out) => {
  // Sacks and slabs of salt, stacked high enough to hide behind.
  for (let i = 0; i < 5; i++) for (let y = 0; y < 3 - (i % 2); y++) b.push(box(15.4, F + y * 0.55, 2.4 + i * 1.6, 1.5, 0.53, 1.5, pick(['#e6d3cf', '#d9c2c0', '#efe0da'], hash2(i, y, 44)), 1, y ? {} : ON));
  for (let i = 0; i < 2; i++) for (let y = 0; y < 2; y++) b.push(box(9.2 + i * 1.3, F + y * 0.65, 8.9, 1.26, 0.64, 1.1, y ? '#e6d3cf' : '#cdb3b4', 2, y ? {} : ON));
  crate(b, 7.2, 2, 1.2); crate(b, 7.2, 2, 0.8, F + 1.2, '#7a6a4a'); crate(b, 13, 8.9, 1.3); crate(b, 7.1, 9.8, 0.9, F, '#5f7058');
};
const radio = (b: Out) => {
  // Sets along the back wall, screens lit.
  for (let i = 0; i < 4; i++) { const x = -9.6 + i * 1.7; b.push(box(x, F, -10, 1.6, 1.9, 0.8, i % 2 ? '#4f5a66' : '#465160', 2, ON), box(x, F + 1.15, -9.57, 1.1, 0.5, 0.06, i === 2 ? '#ff9b5a' : '#7fe0c8', 1, { glow: true })); for (let k = 0; k < 4; k++) b.push(box(x - 0.45 + k * 0.3, F + 0.8, -9.56, 0.14, 0.14, 0.08, pick(['#ff5a48', '#ffd98a', '#7fe0c8'], hash2(i, k, 45)), 1, { glow: true })); }
  table(b, -8.5, -4.6, 3.4, 1.9, 0.95); b.push(box(-8.5, F + 0.95, -4.6, 2.6, 0.03, 1.4, '#d9b980', 1), box(-8.1, F + 0.98, -4.5, 0.9, 0.02, 0.5, '#4f88a8', 1), box(-7, F + 0.95, -5.2, 0.25, 0.4, 0.25, LAMP, 1, { glow: true }));
  for (const z of [-7.6, -2.2]) b.push(box(-0.6, F, z, 0.7, 3.85, 0.7, '#9b7480', 3, ON));
  for (let i = 0; i < 3; i++) b.push(box(-16, F, -8.8 + i * 1.5, 0.9, 2, 1.4, i % 2 ? '#7a6a5a' : '#6d5e52', 1, ON));
  crate(b, 1.2, -0.4, 1.1); crate(b, 2.5, -9.8, 1.2); crate(b, -15.6, -0.3, 1.2);
};
const office = (b: Out) => {
  // Red carpet with a gold edge, set on the floorboards.
  b.push(box(10.5, F, -5, 7, 0.03, 9, '#c23a44', 1, ON));
  for (const s of [-1, 1]) b.push(box(10.5 + s * 3.1, F + 0.03, -5, 0.25, 0.015, 8.4, '#e8a040', 1), box(10.5, F + 0.03, -5 + s * 4.1, 5.9, 0.015, 0.25, '#e8a040', 1));
  // Desk: solid front, good cover for the one behind it.
  b.push(box(10.5, F, -7.3, 3.6, 0.85, 0.16, '#8a5238', 2, ON), box(8.9, F, -7.75, 0.6, 0.85, 0.8, '#7d4a34', 1, ON), box(12.1, F, -7.75, 0.6, 0.85, 0.8, '#7d4a34', 1, ON), box(10.5, F + 0.85, -7.7, 4, 0.12, 1.3, '#a5673f', 1));
  b.push(box(9.3, F + 0.97, -7.5, 0.95, 0.7, 0.12, '#30344e', 1), box(11.9, F + 0.97, -7.6, 0.3, 0.08, 0.3, '#5a7f6a', 1), box(11.9, F + 1.05, -7.6, 0.08, 0.35, 0.08, '#5a7f6a', 1), box(11.9, F + 1.4, -7.6, 0.5, 0.32, 0.5, '#ffe9a0', 1, { glow: true }), box(11.1, F + 0.97, -7.5, 0.18, 0.24, 0.18, '#3fb8c0', 1));
  b.push(box(10.5, F, -9.9, 0.8, 0.5, 0.7, '#5a3530', 1, ON), box(10.5, F + 0.5, -10.15, 0.8, 0.8, 0.16, '#6b4036', 1));
  // Wall map: land and sea in squares, with the caravan road in red. Hung from two battens that reach the floor.
  const mx = 7.4, mw = 3.2, mh = 1.9, z = -10.42;
  for (const s of [-1, 1]) b.push(box(mx + s * 1.5, F, z - 0.03, 0.14, 1.1, 0.1, '#6b4036', 1, ON));
  b.push(box(mx, F + 1.05, z, mw + 0.2, mh + 0.2, 0.08, '#5a3530', 1));
  for (let i = 0; i < 12; i++) for (let j = 0; j < 7; j++) {
    const h = hash2(i >> 1, j >> 1, 46) * 0.6 + hash2(i, j, 47) * 0.4;
    b.push(box(mx - mw / 2 + (i + 0.5) * (mw / 12), F + 1.15 + j * (mh / 7), z + 0.06, mw / 12, mh / 7, 0.05, h < 0.4 ? '#3f88a8' : h < 0.52 ? '#ecd08a' : h < 0.75 ? '#cf9f58' : '#a5733f', 1));
  }
  [[-1, 0.4], [-0.65, 0.62], [-0.3, 0.85], [0.05, 1], [0.4, 1.12], [0.75, 1.3]].forEach(([x, y]) => b.push(box(mx + x, F + 1.15 + y, z + 0.1, 0.3, 0.07, 0.04, '#e0402f', 1)));
  books(b, 13.8, -10.2, 3.6, 1);
  crate(b, 5.1, -10, 1.1); crate(b, 5, -10, 0.7, F + 1.1, '#7a6a4a'); crate(b, 15.6, -1.2, 1.2);
  b.push(box(15.8, F, -5.5, 0.9, 0.5, 2.4, '#7d3f4a', 1, ON), box(16.2, F + 0.5, -5.5, 0.25, 0.6, 2.4, '#8d4a54', 1));
};
export const ROOMS: [string, (b: Out) => void][] = [['hall', hall], ['bunks', bunks], ['store', store], ['radio', radio], ['office', office]];
export const furniture = (): StructureDef[] => ROOMS.map(([id, f]) => { const blocks: Out = []; f(blocks); return { id: `room-${id}`, blocks }; });
