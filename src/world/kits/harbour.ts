import type { BlockDef, StructureDef } from '@/contracts';
import { hash2 } from '@/core/noise';
/**
 * Buildings, boats and harbour pieces for the islands, all made of blocks. Y 0 is the ground, or the water line for boats.
 * Fronts face local +Z, bows point to local -Z. Strength: 1 glass, wood, roof tiles. 2 brick, hull. 3 dressed stone.
 */
const WALLS = ['#f3e2bf', '#ead0a2', '#d99a86', '#dfae5b', '#a9bcc0', '#f0d8c8'], ROOFS = ['#b5523c', '#7d4650', '#5f5278', '#96473f'];
const LAMP = '#ffd98a', STONE = '#a8988f', STONE2 = '#968680', WOOD = '#8a6248', DARK = '#4a3b52';
const pick = <T,>(a: T[], h: number) => a[Math.min(a.length - 1, Math.floor(h * a.length))];
type Opt = { anchor?: boolean; glow?: boolean };
/** Block from its bottom centre. */
const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: string, strength: number, o: Opt = {}): BlockDef =>
  ({ pos: [x, y + h / 2, z], size: [w, h, d], color, strength, ...o });
/** Several designs in one structure, each moved into place: fewer things to draw, still breaking one by one. */
export function group(id: string, parts: { def: StructureDef; x: number; y?: number; z: number; /** Quarter turns. */ turn?: 0 | 1 | 2 | 3 }[]): StructureDef {
  const blocks: BlockDef[] = [];
  for (const { def, x, y = 0, z, turn = 0 } of parts) for (const b of def.blocks) {
    let [px, , pz] = b.pos, [w, h, d] = b.size;
    for (let i = 0; i < turn; i++) { [px, pz] = [pz, -px]; [w, d] = [d, w]; }
    blocks.push({ ...b, pos: [px + x, b.pos[1] + y, pz + z], size: [w, h, d] });
  }
  return { id, blocks };
}
/** Pitched roof in steps, ridge along X. */
function roof(out: BlockDef[], y: number, w: number, d: number, high: number, color: string, z = 0) {
  const n = 4;
  for (let i = 0; i < n; i++) out.push(box(0, y + (high * i) / n, z, w - i * 0.12, high / n + 0.02, d * (1 - (i + 0.15) / n), color, 1));
}
/** Town house, one to three floors. `s` picks its size and colours. */
export function house(s: number, tall = 0): StructureDef {
  const h = (n: number) => hash2(s, n, 71), w = 8 + 4 * h(1), d = 7.5 + 2 * h(2), floors = tall || 1 + Math.floor(h(3) * 2.4), wall = pick(WALLS, h(4)), tile = pick(ROOFS, h(5)), b: BlockDef[] = [];
  b.push(box(0, -5, 0, w + 0.5, 5.7, d + 0.5, STONE2, 2, { anchor: true }));
  for (let f = 0; f < floors; f++) {
    const y = 0.7 + f * 3;
    for (const i of [-1, 1]) {
      b.push(box((i * w) / 4, y, 0, w / 2, 3, d, wall, 2));
      for (const k of [-1, 1]) b.push(box((i * w) / 4, y + 0.9, (k * d) / 2, 1.5, 1.5, 0.3, h(f * 5 + i + k * 2 + 20) > 0.35 ? LAMP : DARK, 1, { glow: h(f * 5 + i + k * 2 + 20) > 0.35 }));
    }
  }
  const top = 0.7 + floors * 3;
  b.push(box(0, 0.7, d / 2, 1.3, 2.2, 0.36, pick(['#7a3f3a', '#3f5f70', '#5c7048'], h(6)), 1));
  roof(b, top, w + 1.2, d + 1.6, 3.4, tile);
  b.push(box(w * 0.3, top, -d * 0.18, 1.2, 4.6, 1.2, STONE2, 2));
  return { id: `house-${s}-${tall}`, blocks: b };
}
/** Big wooden shed: boat shed on the quay, barn on a farm. */
export function barn(s: number): StructureDef {
  const wall = pick(['#a8443a', '#9a5a40', '#8f4a4c'], hash2(s, 1, 72)), b: BlockDef[] = [box(0, -5, 0, 20, 5.4, 12, STONE2, 2, { anchor: true })];
  for (const x of [-7.4, -2.5, 2.5, 7.4]) b.push(box(x, 0.4, 0, 5, 5.4, 11.4, wall, 1));
  b.push(box(0, 0.4, 5.8, 5.6, 4.4, 0.5, '#f0dfc0', 1), box(-7.4, 2.2, 5.8, 1.6, 1.6, 0.3, LAMP, 1, { glow: true }), box(7.4, 2.2, 5.8, 1.6, 1.6, 0.3, LAMP, 1, { glow: true }));
  roof(b, 5.8, 21, 13, 5, pick(ROOFS, hash2(s, 2, 72)));
  return { id: `barn-${s}`, blocks: b };
}
/** Hall with a square bell tower and a stepped spire. */
export function church(): StructureDef {
  const b: BlockDef[] = [box(0, -5, 0, 11, 5.8, 21, STONE2, 3, { anchor: true }), box(0, -5, 13.4, 8, 5.8, 7, STONE2, 3, { anchor: true })];
  for (const z of [-6.6, 0, 6.6]) {
    b.push(box(0, 0.8, z, 10, 7, 6.7, '#efe0c4', 2));
    for (const k of [-1, 1]) b.push(box(k * 5, 2.8, z, 0.3, 3, 1.4, LAMP, 1, { glow: true }));
  }
  for (let i = 0; i < 4; i++) b.push(box(0, 7.8 + i * 1.3, -0.2, 11.6 * (1 - (i + 0.15) / 4), 1.32, 21, '#5f5278', 1));
  for (let i = 0; i < 5; i++) b.push(box(0, 0.8 + i * 4, 13.4, 6.4 - i * 0.08, 4, 6.4 - i * 0.08, i & 1 ? '#e5d3b4' : '#efe0c4', 2));
  b.push(box(0, 17.4, 16.6, 2.4, 2.4, 0.3, LAMP, 1, { glow: true }), box(0, 1, 16.6, 2, 3, 0.4, '#7a3f3a', 1));
  for (let i = 0; i < 5; i++) b.push(box(0, 20.8 + i * 2.2, 13.4, 7 - i * 1.4, 2.24, 7 - i * 1.4, '#5f5278', 1));
  return { id: 'church', blocks: b };
}
/** White tower with red bands and a lit lamp, 34 m, with the keeper's house beside it. */
export function lighthouse(): StructureDef {
  const b: BlockDef[] = [box(0, -6, 0, 13, 7.5, 13, STONE, 3, { anchor: true })];
  for (let i = 0; i < 7; i++) {
    const w = 8.4 - i * 0.55, c = i % 3 === 1 ? '#c2463a' : '#f6ead2', y = 1.5 + i * 3.8;
    // Two boxes crossed look round from the air.
    b.push(box(0, y, 0, w, 3.8, w * 0.62, c, 2), box(0, y, 0, w * 0.62, 3.78, w, c, 2));
    if (i % 2 === 0) b.push(box(0, y + 1.2, w / 2, 0.9, 1.4, 0.3, DARK, 1));
  }
  b.push(box(0, 28.1, 0, 7, 0.8, 7, DARK, 2), box(0, 28.9, 0, 3.6, 3.2, 3.6, '#fff0b8', 1, { glow: true }));
  for (const [x, z] of [[-1.9, -1.9], [1.9, -1.9], [-1.9, 1.9], [1.9, 1.9]]) b.push(box(x, 28.9, z, 0.5, 3.2, 0.5, DARK, 1));
  b.push(box(0, 32.1, 0, 5.2, 1, 5.2, '#c2463a', 1), box(0, 33.1, 0, 3, 1.1, 3, '#c2463a', 1), box(0, 34.2, 0, 0.5, 2.2, 0.5, DARK, 1));
  return group('lighthouse', [{ def: { id: '', blocks: b }, x: 0, z: 0 }, { def: house(5, 1), x: 15, z: 3 }]);
}
/** Plank jetty on piles, from the shore (z 0) out to z `len`. */
export function jetty(len: number, wide = 4): StructureDef {
  const b: BlockDef[] = [], n = Math.round(len / 6), s = len / n;
  for (let i = 0; i < n; i++) {
    const z = (i + 0.5) * s;
    b.push(box(0, 1.5, z, wide, 0.5, s, i & 1 ? '#a5795a' : '#97694c', 1));
    for (const k of [-1, 1]) b.push(box((k * wide) / 2, -11, z, 0.7, 13.4, 0.7, WOOD, 1, { anchor: true }));
    if (i % 3 === 2) b.push(box(wide / 2, 2.4, z, 0.5, 2.2, 0.5, DARK, 1), box(wide / 2, 4.6, z, 0.9, 0.8, 0.9, LAMP, 1, { glow: true }));
  }
  return { id: `jetty-${len}-${wide}`, blocks: b };
}
/** Stone quay along X with its face at z 0, and crates, a hut and a hand crane on top. */
export function quay(len: number): StructureDef {
  const b: BlockDef[] = [], n = Math.round(len / 12), s = len / n;
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * s - len / 2;
    b.push(box(x, -10, -4, s, 12.4 + (i & 1) * 0.06, 8.4, i & 1 ? STONE : STONE2, 3, { anchor: true }), box(x, 2.4, -0.3, 0.8, 0.8, 0.8, DARK, 1));
    const h = hash2(i, 3, 73);
    if (h > 0.45) b.push(box(x + 2, 2.4, -5, 2.2, 1.8, 2.2, pick(['#b9824f', '#5f7f86', '#a5523f'], h * 7 % 1), 1), box(x - 1, 2.4, -5.4, 1.7, 1.4, 1.7, '#a77346', 1));
  }
  const x = len * 0.36;
  b.push(box(x, 2.4, -4, 2.6, 1.6, 2.6, DARK, 2), box(x, 4, -4, 1.1, 8, 1.1, '#c98a3a', 1), box(x, 11.6, -0.6, 0.8, 0.8, 9, '#c98a3a', 1), box(x, 7.4, 3.4, 0.25, 4.3, 0.25, DARK, 1));
  return { id: `quay-${len}`, blocks: b };
}
/** Boats stand on a hidden chain to the sea bed, so they need no ground. Break the keel and the whole boat goes under. */
const chain = () => box(0, -31, 0, 0.8, 30, 0.8, DARK, 5, { anchor: true });
function hull(b: BlockDef[], w: number, l: number, high: number, c: string, trim: string, strong = 2) {
  b.push(chain(), box(0, -1.1, 0, w * 0.4, 1.4, l * 0.72, DARK, strong));
  const n = Math.max(2, Math.round(l / 7)), m = l * 0.68, s = m / n;
  for (let i = 0; i < n; i++) { const z = l * 0.12 + (i + 0.5) * s - m / 2; b.push(box(0, -0.6, z, w, high + 0.6, s, c, strong), box(0, high, z, w + 0.3, 0.35, s, trim, 1)); }
  // Bow narrows and rises in three steps.
  for (let i = 0; i < 3; i++) { const z = -l * 0.22 - (i + 0.5) * l * 0.09, k = 0.82 - i * 0.27; b.push(box(0, -0.6, z, w * k, high + 0.6 + (i + 1) * 0.3, l * 0.092, c, strong), box(0, high + (i + 1) * 0.3, z, w * k + 0.3, 0.35, l * 0.092, trim, 1)); }
}
export function fishingBoat(s: number): StructureDef {
  const b: BlockDef[] = [], c = pick(['#2f5f86', '#b8463a', '#3f7568', '#f0e2c6'], hash2(s, 1, 74));
  hull(b, 5, 17, 1.7, c, '#f6ead2');
  b.push(box(0, 2, 3, 3.4, 2.6, 4, '#f6ead2', 1), box(0, 3, 0.9, 2.8, 1, 0.3, LAMP, 1, { glow: true }), box(0, 4.6, 2.8, 4, 0.4, 5, '#b8463a', 1), box(0, 5, 3.4, 0.4, 5, 0.4, WOOD, 1),
    box(0, 2, -2.6, 0.4, 6, 0.4, WOOD, 1), box(0, 7.6, 0.2, 0.3, 0.3, 6.2, WOOD, 1), box(-1, 2, -1, 1.4, 1, 1.4, '#c98a3a', 1), box(1, 2, 6.6, 1.8, 1.1, 1.2, '#5f7f86', 1));
  return { id: `fisher-${s}`, blocks: b };
}
export function sailBoat(s: number): StructureDef {
  const b: BlockDef[] = [], sail = pick(['#c94f3a', '#f3e2bf', '#e0a040'], hash2(s, 1, 75));
  hull(b, 3.6, 13, 1.1, '#6f4638', '#ead0a2');
  b.push(box(0, 1.2, -1, 0.4, 14.5, 0.4, WOOD, 1), box(0, 2.6, 2, 0.35, 0.35, 6.2, WOOD, 1));
  for (let i = 0; i < 6; i++) { const l = 5.6 * (1 - i / 6.6); b.push(box(0, 2.95 + i * 2, -0.75 + l / 2, 0.3, 2.02, l, i === 2 ? '#fff3d8' : sail, 1)); }
  for (let i = 0; i < 4; i++) { const l = 3.2 * (1 - i / 4.4); b.push(box(0, 2.4 + i * 2.2, -1.2 - l / 2, 0.25, 2.22, l, '#f3e2bf', 1)); }
  return { id: `sail-${s}`, blocks: b };
}
/** 62 m cargo coaster. The hull takes missiles, only a bomb breaks its keel. */
export function coaster(s: number): StructureDef {
  const b: BlockDef[] = [], c = pick(['#3b4a78', '#7d3f45', '#3f6a68'], hash2(s, 1, 76));
  hull(b, 11, 62, 4.6, c, '#e5d3b4', 3);
  b.push(box(0, 4.9, 22, 9.6, 3, 11, '#f6ead2', 2), box(0, 7.9, 21.4, 8.6, 2.8, 8, '#f6ead2', 2), box(0, 10.7, 20.4, 10.4, 2.6, 5.4, '#f6ead2', 2), box(0, 11.5, 17.6, 9.4, 1.1, 0.3, LAMP, 1, { glow: true }),
    box(0, 13.3, 20.4, 10.8, 0.5, 6, '#c98a3a', 1), box(0, 10.7, 25, 3, 5.4, 3, '#c2463a', 2), box(0, 16.1, 25, 3.1, 1.2, 3.1, DARK, 1), box(0, 13.8, 19.6, 0.4, 5, 0.4, DARK, 1));
  for (const k of [-1, 1]) for (let i = 0; i < 3; i++) b.push(box(k * 4.85, 6, 19 + i * 3, 0.2, 1, 1, LAMP, 1, { glow: true }));
  for (let i = 0; i < 4; i++) for (const k of [-1, 1]) for (let j = 0; j < 1 + Math.floor(hash2(s * 9 + i, k, 77) * 2.6); j++)
    b.push(box(k * 2.45, 4.9 + j * 2.6, 12 - i * 6.6, 4.7, 2.58, 6.2, pick(['#b9573f', '#d59a45', '#5f7f86', '#8a5a6a', '#6f8a58'], hash2(i * 5 + j, k + s, 78)), 1));
  b.push(box(0, 4.9, -15.6, 0.8, 11, 0.8, '#c98a3a', 1));
  return { id: `coaster-${s}`, blocks: b };
}
export function truck(s: number): StructureDef {
  const c = pick(['#c98a3a', '#5f7f86', '#a5523f', '#f0dfc0'], hash2(s, 1, 79)), b: BlockDef[] = [box(0, 0.6, 0, 2.4, 0.6, 8, DARK, 2, { anchor: true })];
  for (const z of [-2.8, 1.4, 2.8]) b.push(box(0, 0, z, 2.8, 1.1, 1.1, '#3a3044', 1, { anchor: true }));
  b.push(box(0, 1.2, -2.8, 2.4, 2, 2, c, 1), box(0, 2.1, -3.8, 2, 0.8, 0.2, LAMP, 1, { glow: true }), box(0, 1.2, 1.1, 2.5, 2.7, 5.4, '#ead0a2', 1));
  return { id: `truck-${s}`, blocks: b };
}
/** Stone road bridge along X, `spans` arches of `span` metres with the road at y `high`. The end piers belong on land. */
export function viaduct(spans: number, span: number, high: number): StructureDef {
  const b: BlockDef[] = [], len = spans * span, pier = 6;
  for (let i = 0; i <= spans; i++) {
    const x = i * span - len / 2;
    b.push(box(x, -18, 0, pier + 2, 20, 9.5, STONE2, 3, { anchor: true }));
    for (let y = 2, k = 0; y < high - 6; y += 8, k++) b.push(box(x, y, 0, pier, Math.min(8, high - 6 - y), 7.6, k & 1 ? STONE : '#b3a297', 3));
    // Corbels step out to meet the next pier's, so each opening is an arch.
    for (let k = 0; k < 3; k++) { const w = pier + 2 * (k + 1) * 2.8, y = high - 6 + k * 2; b.push(box(x, y, 0, w, 2, 7.4, k & 1 ? STONE2 : STONE, 3)); }
  }
  const n = spans * 3, s = len / n;
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * s - len / 2;
    b.push(box(x, high, 0, s, 1.4, 8.6, i & 1 ? '#b3a297' : STONE, 3));
    for (const k of [-1, 1]) b.push(box(x, high + 1.4, k * 4, s, 1.1, 0.6, STONE2, 2));
  }
  return { id: `viaduct-${spans}-${span}-${high}`, blocks: b };
}
