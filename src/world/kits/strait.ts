import type { BlockDef, StructureDef } from '@/contracts';
import { hash2 } from '@/core/noise';
/** Things that stand in the Halla strait, all made of blocks. Y 0 is the sea unless it says otherwise. */
type V3 = [number, number, number];
const kit = (id: string) => {
  const blocks: BlockDef[] = [];
  return { def: { id, blocks } as StructureDef, add: (pos: V3, size: V3, color: string, strength = 2, o: Partial<BlockDef> = {}) => void blocks.push({ pos, size, color, strength, ...o }) };
};
/** Pieces in one cable of the kite. */
const CABLE = 58;
const LAMP = '#ffe9a8', ICE = ['#cfe6ee', '#a9d3e0', '#e6f3f4', '#86bfd4', '#bfe0ea'], STONE = ['#6b6a72', '#767379', '#5f5f6a'];

/** A berg `wide` across along X. It is a wall of tall columns that stand on the sea bed, so breaking the foot of one drops it. */
export function berg(id: string, wide: number, seed: number, bed: number): StructureDef {
  const { def, add } = kit(id), c = 13, n = Math.ceil(wide / c), low = -bed - 2;
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    const x = (i + 0.5 - n / 2) * c, h = (q: number) => hash2(i * 3 + k, q, seed), hump = 0.5 + 0.5 * hash2(Math.floor(i / 4), k, seed + 9);
    const top = 14 + 46 * hump * hump * (k === 1 ? 1 : 0.6) + 11 * h(1), z = (k - 1) * 14 + (h(2) - 0.5) * 5, parts = Math.max(2, Math.round((top + low) / 15)), t = (top + low) / parts;
    for (let j = 0; j < parts; j++) add([x, -low + (j + 0.5) * t, z], [c + 0.6, t + 0.1, 14 + h(3 + j) * 4 - j * 0.9], ICE[Math.floor(h(8 + j) * ICE.length)], 2, { anchor: j === 0 });
    add([x, top + 0.8, z], [c + 0.2, 1.8, 12], '#f7fbfb', 1);
  }
  return def;
}
/** A moored mine: a fat dark ball with horns and a red lamp, on a chain. */
export function mine(bed: number): StructureDef {
  const { def, add } = kit('mine');
  add([0, -bed / 2 - 0.5, 0], [0.9, bed + 1, 0.9], '#3a3b44', 1, { anchor: true });
  add([0, 1.6, 0], [6, 4.4, 6], '#454250', 1); add([0, 1.6, 0], [7.4, 2.4, 4], '#3a3744', 1); add([0, 1.6, 0], [4, 2.4, 7.4], '#3a3744', 1);
  for (const [x, z] of [[2, 2], [-2, 2], [2, -2], [-2, -2]]) add([x, 4.4, z], [0.8, 1.6, 0.8], '#8a5a3c', 1);
  add([0, 4.9, 0], [1.8, 2.4, 1.8], '#ff5a3c', 1, { glow: true });
  return def;
}
/** Squat round sea fort, y 0 is its rock. */
export function fort(id: string, seed: number): StructureDef {
  const { def, add } = kit(id), sides = 12;
  // Rings of stone. Points on the circle are worked out without trig, as a rotation repeated.
  const cos = 0.8660254, sin = 0.5;
  for (let tier = 0; tier < 4; tier++) {
    let x = 1, z = 0; const r = [23, 22, 21, 17][tier], y = tier * 7, tall = tier === 3 ? 5 : 7.1;
    for (let i = 0; i < sides; i++) {
      add([x * r, y + tall / 2 - (tier ? 0 : 2), z * r], [13, tall + (tier ? 0 : 4), 13], STONE[Math.floor(hash2(i, tier, seed) * 3)], 3, { anchor: !tier });
      if (tier === 1) add([x * (r + 6.7), y + 3.4, z * (r + 6.7)], [2.2, 1.5, 2.2], i % 3 ? '#2a2a36' : '#ffb35a', 1, { glow: i % 3 === 0 });
      [x, z] = [x * cos - z * sin, x * sin + z * cos];
    }
    add([0, y + tall / 2 - (tier ? 0 : 2), 0], [36 - tier * 2, tall + (tier ? 0 : 4), 36 - tier * 2], '#5a5963', 3, { anchor: !tier });
  }
  add([0, 27.4, 0], [38, 1.2, 38], '#4d5a4c', 2);
  // Rusty sheds and a crane the raiders have added.
  add([-7, 30.4, 6], [10, 5, 8], '#8a4f3c', 1); add([-7, 33.3, 6], [11, 0.9, 9], '#5c3a36', 1); add([8, 31, -8], [6, 6, 6], '#6a6f62', 1);
  add([9, 35, 9], [2, 14, 2], '#b0803a', 2); add([2, 41.4, 9], [18, 1.6, 1.6], '#b0803a', 2); add([-6, 38.6, 9], [0.4, 4.4, 0.4], '#2f2f3a', 1);
  return def;
}
/** The searchlight: a stone tower with a glass lamp house. The glass is the weak part. `up` is the lamp's height over the rock. */
export function lampTower(id: string, up: number): StructureDef {
  const { def, add } = kit(id), n = 5, h = (up - 4) / n;
  for (let i = 0; i < n; i++) add([0, (i + 0.5) * h - (i ? 0 : 1), 0], [9 - i * 0.7, h + (i ? 0.1 : 2), 9 - i * 0.7], i % 2 ? '#b9b3a4' : '#8f3f35', 3, { anchor: !i });
  add([0, up - 3.6, 0], [12, 0.9, 12], '#33343f', 2);
  for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) add([x * 2.3, up, z * 2.3], [4.5, 6.4, 4.5], LAMP, 1, { glow: true });
  add([0, up + 3.9, 0], [11, 1.4, 11], '#33343f', 1); add([0, up + 5.4, 0], [6, 1.8, 6], '#33343f', 1);
  return def;
}
/** Twin guns on a concrete drum. */
export function seaGun(id: string): StructureDef {
  const { def, add } = kit(id);
  add([0, 1.5, 0], [13, 9, 13], '#6d6c75', 3, { anchor: true }); add([0, 7.4, 0], [6, 3.4, 6], '#4c5348', 3);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) add([s * 1.3, 8.8 + i * 1.3, 1.6 + i * 2.2], [0.9, 1.6, 2.6], '#2f303b', 3);
  return def;
}
/**
 * The Kite: a gasbag with a gun station under it, held down by four cables. Local Y 0 is the rocks' own height.
 * Blocks 0 to 3 are the winches, in the order of `feet`. The bag has no other hold on the world: cut all four and it comes down.
 */
export function kite(up: number, feet: { x: number; z: number }[]): StructureDef {
  const { def, add } = kit('kite');
  for (const f of feet) add([f.x, 3, f.z], [13, 12, 13], '#8a4f3c', 2, { anchor: true });
  // The bag, longest along Z.
  const c = 13, L = 96, R = 31, red = '#a3392f', pale = ['#d8cfb4', '#cdc3a6', '#e0d8c0'];
  for (let k = -7; k <= 7; k++) for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const x = i * c, y = j * c, z = k * c, d = (x * x + y * y) / (R * R) + (z * z) / (L * L);
    if (d > 1 || d < 0.3) continue;
    add([x, up + 34 + y, z], [c + 0.4, c + 0.4, c + 0.4], Math.abs(k) === 3 || Math.abs(k) === 6 ? red : pale[Math.floor(hash2(i * 9 + k, j, 4) * 3)], 3);
  }
  // Fins.
  for (const [x, y, w, h] of [[0, 34, 3, 26], [0, -30, 3, 18], [34, 0, 26, 3], [-34, 0, 26, 3]]) add([x, up + 34 + y, 80], [w, h, 24], red, 2);
  add([0, up + 34, 82], [16, 20, 16], pale[1], 3); add([0, up + 34, 96], [10, 12, 14], red, 3);
  // Struts and the station.
  for (const z of [-34, 0, 34]) for (const s of [-1, 1]) add([s * 7, up + 7, z], [2.4, 16, 2.4], '#3b3c48', 3);
  add([0, up - 4, 0], [22, 8, 84], '#59606a', 3); add([0, up - 9.5, 0], [15, 5, 64], '#484e58', 3); add([0, up - 4, -46], [16, 7, 10], '#6a717b', 3);
  for (const s of [-1, 1]) for (let i = -3; i <= 3; i++) add([s * 11.4, up - 3.4, i * 11], [0.8, 2.6, 5], i % 2 ? '#ff7a4a' : LAMP, 1, { glow: true });
  for (const z of [-26, 0, 26]) { add([0, up - 14, z], [5, 5, 5], '#33343f', 2); add([0, up - 18, z], [1.6, 5, 1.6], '#23242d', 1); }
  // Cables, stepping up from each winch to the corner of the station.
  const n = CABLE;
  for (const f of feet) {
    const to = [Math.sign(f.x) * 10.5, up - 5, Math.sign(f.z) * 40], from = [f.x, 9, f.z], step = to.map((t, a) => (t - from[a]) / n);
    for (let i = 0; i < n; i++) add([0, 1, 2].map((a) => from[a] + step[a] * (i + 0.5)) as V3, step.map((s) => Math.abs(s) + 0.5) as V3, i % 6 < 3 ? '#2c2d38' : '#d9a03a', 2);
  }
  return def;
}
/** Which mooring a block of the kite belongs to, winch or cable, 0 to 3, or -1. `total` is how many blocks the kite has. */
export const mooringOf = (index: number, total: number): number => (index < 4 ? index : index >= total - 4 * CABLE ? Math.floor((index - total + 4 * CABLE) / CABLE) : -1);
/** A pillar of six-sided rock, as columns. Lose the foot and it falls. */
export function stack(id: string, high: number, seed: number, bed: number): StructureDef {
  const { def, add } = kit(id), cols = ['#4b4c59', '#565664', '#41424f', '#605e68'];
  for (let i = -2; i <= 2; i++) for (let k = -2; k <= 2; k++) {
    const r = Math.hypot(i, k); if (r > 2.4) continue;
    const top = high * (1 - r * 0.2) + (hash2(i, k, seed) - 0.5) * 13, n = Math.max(2, Math.round((top + bed) / 15)), t = (top + bed + 2) / n, x = i * 7.4 + (hash2(i, k, seed + 1) - 0.5) * 2, z = k * 7.4 + (hash2(i, k, seed + 2) - 0.5) * 2;
    for (let j = 0; j < n; j++) add([x, -bed - 2 + (j + 0.5) * t, z], [8.6, t + 0.1, 8.6], cols[Math.floor(hash2(i * 7 + k, j, seed) * 4)], 3, { anchor: j === 0 });
    add([x, top + 0.7, z], [8, 1.6, 8], hash2(i, k, seed + 3) > 0.4 ? '#6f8156' : '#dfeae6', 1);
  }
  return def;
}
/** Stone quay along X with bollards and a crane. Built from y = -9 so it stands on the harbour floor. */
export function quayside(length: number): StructureDef {
  const { def, add } = kit('quay'), n = Math.ceil(length / 14);
  for (let i = 0; i < n; i++) { const x = (i + 0.5) * 14 - length / 2; add([x, -3, 0], [14, 13, 16], STONE[i % 3], 3, { anchor: true }); add([x, 3.8, 0], [14, 0.8, 16.6], '#8f8b86', 3); add([x, 4.8, 6.8], [1.2, 1.4, 1.2], '#33343f', 1); }
  add([26, 12, -2], [3, 16, 3], '#b0803a', 2); add([26, 20.6, 7], [2, 2, 26], '#b0803a', 2);
  for (const x of [-50, -12]) { add([x, 7.4, -3], [18, 7, 9], x < -20 ? '#8a4f3c' : '#50707e', 1); add([x, 11.4, -3], [19.4, 1.2, 10.4], '#e8efee', 1); }
  return def;
}
/** Same thing with every lamp out. The mission lights them again at the end. */
export const dark = (d: StructureDef): StructureDef => ({ id: `${d.id}-dark`, blocks: d.blocks.map((b) => (b.glow ? { ...b, glow: false, color: '#2b2d3d' } : b)) });
