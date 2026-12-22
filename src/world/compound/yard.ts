import type { BlockDef, StructureDef } from '@/contracts';
import { hash2 } from '@/core/noise';
import { box, DARK, deck, LAMP, pick, PLASTER, STONE, wall, WOOD } from './parts';
import { WALL_HIGH } from './site';
/** What stands in the yard and along the valley. Y 0 is the ground. */
const ON = { anchor: true }, STEEL = '#5a6078', CAP = '#5f4a66';
/** Outer wall along X, `len` long, in panels a charge can open. */
export function outerWall(len: number, seed: number): StructureDef {
  const b: BlockDef[] = [], n = Math.max(1, Math.round(len / 3)), s = len / n;
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * s - len / 2, c = (k: number) => pick(STONE, hash2(i, k, seed));
    b.push(box(x, -2, 0, s, 4.2, 0.9, c(1), 3, ON), box(x, 2.2, 0, s, WALL_HIGH - 2.2, 0.8, c(2), 3), box(x, WALL_HIGH, 0, s, 0.3, 1.3, CAP, 2));
    if (i % 4 === 2) b.push(box(x, -2, 0, 1, WALL_HIGH + 1.9, 1.5, '#7b6276', 3, ON));
  }
  return { id: `wall-${len.toFixed(1)}-${seed}`, blocks: b };
}
/** Round-ish corner bastion that hides where two walls meet. */
export const corner = (): StructureDef => ({ id: 'corner', blocks: [box(0, -2, 0, 2.6, WALL_HIGH + 2.8, 2.6, '#7b6276', 3, ON), box(0, WALL_HIGH + 0.8, 0, 3, 0.35, 3, CAP, 2)] });
/** Steel double gate, 9 m, standing half open so there is a way out on foot. */
export function gate(): StructureDef {
  const b: BlockDef[] = [];
  for (const s of [-1, 1]) {
    b.push(box(s * 4.7, -2, 0, 1, 7.6, 1.6, '#7b6276', 3, ON), box(s * 4.7, 5.6, 0, 1.2, 0.5, 1.2, LAMP, 1, { glow: true }));
    b.push(box(s * 4.1, 0.1, -1.9, 0.14, 3.6, 3.6, STEEL, 2, ON));
    for (const y of [0.6, 1.8, 3]) b.push(box(s * 4.1, y, -1.9, 0.24, 0.16, 3.6, DARK, 2));
  }
  return { id: 'gate', blocks: b };
}
/** Watch tower: four braced legs, a floor at 6.2 m, a waist-high rail and a flat roof. */
export function tower(): StructureDef {
  const b: BlockDef[] = [], legs = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  for (const [i, k] of legs) {
    b.push(box(i * 1.7, -1, k * 1.7, 0.36, 4, 0.36, '#4f3a48', 1, ON), box(i * 1.7, 3, k * 1.7, 0.36, 2.9, 0.36, '#4f3a48', 1));
    b.push(box(i * 1.8, 6.2, k * 1.8, 0.2, 2.6, 0.2, '#4f3a48', 1));
  }
  for (const y of [1.6, 4]) { for (const k of [-1, 1]) b.push(box(0, y, k * 1.7, 3.1, 0.2, 0.2, '#5d4450', 1)); if (y > 2) for (const k of [-1, 1]) b.push(box(k * 1.7, y, 0, 0.2, 0.2, 3.1, '#5d4450', 1)); }
  for (const i of [-1, 1]) for (const k of [-1, 1]) b.push(box(i * 1.05, 5.9, k * 1.05, 2.1, 0.3, 2.1, i * k > 0 ? '#6f5058' : '#67494f', 1));
  for (const k of [-1, 1]) b.push(box(0, 6.2, k * 2, 4, 0.95, 0.12, '#6b5560', 1), box(k * 2, 6.2, 0, 0.12, 0.95, 3.88, '#645058', 1));
  for (const i of [-1, 1]) b.push(box(i * 1.3, 8.8, 0, 2.6, 0.24, 5.2, '#4b3a4e', 1));
  for (let y = 0.3; y < 5.6; y += 0.55) b.push(box(0, y, -1.95, 0.9, 0.08, 0.1, DARK, 1));
  for (const s of [-1, 1]) b.push(box(s * 0.45, 0, -1.95, 0.09, 5.95, 0.12, DARK, 1, ON));
  b.push(box(0, 7.1, 1.95, 0.6, 0.5, 0.6, '#fff0b8', 1, { glow: true }));
  return { id: 'tower', blocks: b };
}
/** Long low building with a sloping tin roof and a lit window. Hollow. Front is +Z. */
export function lodge(w: number, d: number, seed: number): StructureDef {
  const b: BlockDef[] = [], h = 3.3, X = w / 2, Z = d / 2, o = { y: 0, h, thick: 0.4, colors: ['#c98a5a', '#c28352', '#d09464'], anchor: true };
  deck(b, -X, X, -Z, Z, -2, 2.08, 3.5, ['#8a6458'], 3, seed, ON);
  const y = 0.08, p = { ...o, y };
  wall(b, { ...p, along: 'x', from: -X, to: X, line: Z - 0.2, seed, out: 1, holes: [{ at: -X * 0.55, w: 1.5, sill: 1.1, head: 2.4, pane: true }, { at: 0, w: 1.6, sill: 0, head: 2.4 }, { at: X * 0.55, w: 1.5, sill: 1.1, head: 2.4, pane: true }] });
  wall(b, { ...p, along: 'x', from: -X, to: X, line: -Z + 0.2, seed: seed + 1 });
  for (const s of [-1, 1]) wall(b, { ...p, along: 'z', from: -Z + 0.4, to: Z - 0.4, line: s * (X - 0.2), seed: seed + 2 + s });
  const n = Math.round(w / 3);
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) b.push(box((i + 0.5) * ((w + 1) / n) - (w + 1) / 2, y + h + (s < 0 ? 0 : 0.12), s * (Z + 0.5) / 2, (w + 1) / n, 0.22, Z + 0.5, (i + (s > 0 ? 1 : 0)) % 2 ? '#8d6a5a' : '#84614f', 1));
  for (const s of [-1, 1]) b.push(box(s * X * 0.5, y, -Z * 0.35, 2, 0.6, 1, '#6f7a5a', 1, ON));
  return { id: `lodge-${w}-${d}-${seed}`, blocks: b };
}
/** Open shelter for the trucks: posts and a ribbed blue roof. Open to -X. */
export function carport(): StructureDef {
  const b: BlockDef[] = [];
  for (const z of [-9, -3, 3, 9]) for (const x of [-4.6, 4.6]) b.push(box(x, -1, z, 0.35, x < 0 ? 4.7 : 4.3, 0.35, DARK, 2, ON));
  for (let i = 0; i < 8; i++) for (const s of [-1, 1]) b.push(box(s * 2.6, s < 0 ? 3.55 : 3.3, i * 2.5 - 8.75, 5.2, 0.28, 2.5, i % 2 ? '#4a62a8' : '#42589a', 1));
  return { id: 'carport', blocks: b };
}
/** Wind catcher: a square mud tower with slots that pull the breeze down to the wells. The one landmark you can see from down the valley. */
export function windTower(): StructureDef {
  const b: BlockDef[] = [];
  for (let i = 0; i < 6; i++) { const s = 6.4 - i * 0.28, y = i * 2.4 - (i ? 0 : 2), h = i ? 2.4 : 4.4; for (const k of [-1, 1]) b.push(box((k * s) / 4, y, 0, s / 2, h, s, pick(PLASTER, hash2(i, k, 51)), 2, i ? {} : ON)); }
  for (const i of [-1, 0, 1]) for (const k of [-1, 1]) { b.push(box(i * 2.1, 14.4, k * 2.1, 0.7, 4, 0.7, '#c98a76', 2)); if (!i) b.push(box(k * 2.1, 14.4, 0, 0.7, 4, 0.7, '#c98a76', 2)); }
  b.push(box(0, 14.4, 0, 2.2, 4, 2.2, '#4a3048', 2), box(0, 18.4, 0, 5.6, 0.5, 5.6, '#7d4d58', 2), box(0, 18.9, 0, 3.6, 0.8, 3.6, '#d2917a', 2));
  for (const y of [5, 9]) for (const k of [-1, 1]) b.push(box(0, y, k * 3, 5.4, 0.25, 0.7, WOOD, 1));
  return { id: 'wind-tower', blocks: b };
}
export function lampPost(): StructureDef {
  return { id: 'lamp-post', blocks: [box(0, -1, 0, 0.5, 1.4, 0.5, DARK, 2, ON), box(0, 0.4, 0, 0.18, 5.4, 0.18, DARK, 1), box(0, 5.8, 0.35, 0.9, 0.12, 1.1, DARK, 1), box(0, 5.62, 0.4, 0.7, 0.2, 0.8, '#fff0b8', 1, { glow: true })] };
}
/** Stacks of crates, chest high in front so they can be shot over. Bullets don't break them, a grenade does. */
export function crates(seed: number): StructureDef {
  const b: BlockDef[] = [], put = (x: number, y: number, z: number, w: number, h: number, d: number, steel: boolean, n: number) => {
    const c = steel ? pick(['#5f7058', '#6a5f7a', '#4f6a72'], hash2(seed, n, 52)) : pick(['#9a6f4c', '#8d6347'], hash2(seed, n, 53));
    b.push(box(x, y, z, w, h, d, c, 2, y ? {} : ON), box(x, y + h * 0.68, z, w + 0.06, 0.12, d + 0.06, steel ? DARK : '#6b4a3a', 2));
  };
  put(-1.4, 0, 0, 1.8, 1.25, 1.5, true, 1); put(0.5, 0, 0.1, 1.8, 1.25, 1.4, false, 2);
  if (seed % 3 !== 1) put(2.2, 0, -0.1, 1.4, 1.1, 1.4, true, 3);
  if (seed % 2) put(-0.9, 1.25, 0, 1.3, 1, 1.2, false, 4);
  return { id: `crates-${seed}`, blocks: b };
}
/** Three salt slabs end to end: low, thick cover. */
export const barrier = (): StructureDef => ({ id: 'barrier', blocks: [-2.05, 0, 2.05].flatMap((x) => [box(x, -0.5, 0, 2, 0.95, 1, '#b79aa2', 3, ON), box(x, 0.45, 0, 1.96, 0.65, 0.6, '#cdb3b4', 3)]) });
export const drums = (seed: number): StructureDef => ({ id: `drums-${seed}`, blocks: [[0, 0], [1, 0.2], [0.4, 0.95]].flatMap(([x, z], i) => { const c = pick(['#b5443c', '#4a62a8', '#b5443c'], hash2(seed, i, 54)); return [box(x, 0, z, 0.8, 1.15, 0.55, c, 1, ON), box(x, 0.02, z, 0.55, 1.12, 0.8, c, 1, ON)]; }) });
/** Six-wheeled army truck, nose to -Z. The bed is high enough to crawl behind, not under. */
export function truck(seed: number): StructureDef {
  const c = pick(['#5f7a5a', '#6d7352'], hash2(seed, 1, 55)), b: BlockDef[] = [box(0, 0.75, 0, 2.3, 0.4, 7.4, DARK, 2)];
  for (const z of [-2.5, 1.2, 2.6]) for (const s of [-1, 1]) b.push(box(s * 1, 0, z, 0.45, 1.1, 0.8, '#2c2436', 2, ON), box(s * 1, 0.16, z, 0.42, 0.78, 1.12, '#2c2436', 2, ON));
  b.push(box(0, 1.15, -3.2, 2.1, 0.95, 1.3, c, 2), box(0, 1.15, -1.85, 2.4, 1.1, 1.4, c, 2), box(0, 2.25, -1.8, 2.3, 0.85, 1.2, '#4a5a7a', 1), box(0, 3.1, -1.8, 2.4, 0.14, 1.4, c, 2));
  for (const s of [-1, 1]) b.push(box(s * 0.75, 1.4, -3.88, 0.36, 0.36, 0.1, '#fff0b8', 1, { glow: true }), box(s * 1.18, 1.15, 1.4, 0.12, 0.8, 4.6, c, 1));
  b.push(box(0, 1.15, 1.4, 2.3, 0.1, 4.6, WOOD, 1), box(0, 1.15, 3.68, 2.4, 0.8, 0.12, c, 1));
  if (hash2(seed, 2, 55) > 0.4) for (const z of [0, 1.45, 2.9]) b.push(box(0, 1.95, z + 0.05, 2.44, 1.15, 1.44, z === 1.45 ? '#a58a62' : '#9a7f5a', 1));
  else b.push(box(-0.4, 1.25, 0.4, 1.2, 0.9, 1.2, '#9a6f4c', 1), box(0.3, 1.25, 2.2, 1.4, 0.7, 1.4, '#8d6347', 1));
  return { id: `army-truck-${seed}`, blocks: b };
}
/** Old aqueduct across the valley. Each pier carries its own half arches, so one gone leaves a gap. */
export function aqueduct(spans: number, span: number, high: number): StructureDef {
  const b: BlockDef[] = [], tone = (i: number, k: number) => pick(['#c98a68', '#bf7f60', '#d09674'], hash2(i, k, 56));
  for (let i = 0; i <= spans; i++) {
    const x = (i - spans / 2) * span;
    b.push(box(x, -30, 0, 9, 34, 9, '#a56a56', 3, ON));
    for (let y = 4, k = 0; y < high - 9; y += 9, k++) b.push(box(x, y, 0, 6.4 - k * 0.2, Math.min(9, high - 9 - y), 6.4, tone(i, k), 3));
    for (let k = 0; k < 3; k++) { const w = 6.4 + ((k + 1) * (span - 7.4)) / 3.6; b.push(box(x, high - 9 + k * 3, 0, w, 3, 6, tone(i, k + 9), 3)); }
    if (i < spans) for (const k of [0.25, 0.75]) b.push(box(x + span * k, high, 0, span / 2, 2, 7, tone(i, k * 40), 2), box(x + span * k, high + 2, 3, span / 2, 1.4, 1, '#9c6460', 2), box(x + span * k, high + 2, -3, span / 2, 1.4, 1, '#9c6460', 2));
  }
  return { id: `aqueduct-${spans}`, blocks: b };
}
/** Raked heap of salt, in steps. */
export function heap(seed: number): StructureDef {
  const b: BlockDef[] = [], r = 2.6 + 1.6 * hash2(seed, 1, 59);
  for (let i = 0; i < 4; i++) { const w = 2 * r * (1 - i * 0.235), c = pick(['#ecd9d2', '#e2cac6', '#f3e4dc'], hash2(seed, i, 60)); b.push(box(0, i * r * 0.27, 0, w, r * 0.27, w * 0.66, c, 2, i ? {} : ON), box(0, i * r * 0.27, 0, w * 0.66, r * 0.265, w, c, 2, i ? {} : ON)); }
  return { id: `heap-${seed}`, blocks: b };
}
/** Drying shed: a long roof on posts over racks of salt slabs. */
export function shed(): StructureDef {
  const b: BlockDef[] = [];
  for (let i = 0; i < 6; i++) {
    const x = i * 5 - 12.5;
    for (const k of [-1, 1]) b.push(box(x, -1.5, k * 3.6, 0.35, 5.3, 0.35, WOOD, 1, ON), box(x, 3.8, k * 2.1, 5.2, 0.25, 4.4, i % 2 ? '#8d6a5a' : '#84614f', 1));
    for (const y of [0.5, 1.4, 2.3]) if (i < 5) b.push(box(x + 2.5, y, 0, 4.4, 0.1, 3, WOOD, 1), box(x + 2.5, y + 0.1, 0, 3.8, 0.3, 2.5, '#e6d3cf', 1));
    b.push(box(x, -1.5, 0, 0.3, 5.3, 3, '#7a4f3a', 1, ON));
  }
  return { id: 'shed', blocks: b };
}
/** Mud farmhouse by the track. */
export function hut(seed: number): StructureDef {
  const w = 7 + 4 * hash2(seed, 1, 57), d = 6 + 2 * hash2(seed, 2, 57), h = 3.2, b: BlockDef[] = [];
  for (const s of [-1, 1]) b.push(box((s * w) / 4, -3, 0, w / 2, h + 3, d, pick(PLASTER, hash2(seed, s, 58)), 2, ON), box((s * w) / 4, h, 0, w / 2 + 0.4, 0.4, d + 0.8, '#8d5a50', 1), box(s * w * 0.3, 1.1, d / 2, 1.1, 1.1, 0.2, LAMP, 1, { glow: true }));
  b.push(box(0, 0, d / 2, 1.2, 2.2, 0.24, '#5f3a3c', 1, ON));
  if (hash2(seed, 3, 57) > 0.4) b.push(box(-w * 0.2, h + 0.4, 0, w * 0.45, 2.4, d * 0.7, pick(PLASTER, hash2(seed, 4, 57)), 2));
  return { id: `farm-${seed}`, blocks: b };
}
export const pole = (): StructureDef => ({ id: 'pole', blocks: [box(0, -2, 0, 0.35, 11, 0.35, '#5a4048', 1, ON), box(0, 8, 0, 3, 0.25, 0.25, '#5a4048', 1), box(0, 7.1, 0, 2.2, 0.2, 0.2, '#5a4048', 1)] });
