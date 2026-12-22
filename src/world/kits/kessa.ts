import type { BlockDef, StructureDef } from '@/contracts';
import { hash2 } from '@/core/noise';
type V3 = [number, number, number];
type Floor = (x: number, z: number) => number;
const kit = (id: string) => {
  const blocks: BlockDef[] = [];
  return { def: { id, blocks } as StructureDef, add: (pos: V3, size: V3, color: string, strength = 2, o: Partial<BlockDef> = {}) => void blocks.push({ pos, size, color, strength, ...o }) };
};
const SNOW = '#eef2fa', LAMP = '#ffd98a';

/**
 * Rail bridge along X, deck `clear` metres over y = 0. Two towers stand in the river, `gap` apart. The deck is cut in the
 * middle and beside each bank, so each tower carries its own length and drops it when it goes.
 */
export function railBridge(id: string, floor: Floor, clear: number, gap: number, steel: boolean, train: boolean): StructureDef {
  const { def, add } = kit(id);
  const reach = (s: number) => { let x = gap / 2; while (x < 420 && floor(s * x, 0) < clear + 6) x += 4; return x + 6; };
  const ends = [-reach(-1), reach(1)], girder = steel ? '#8a3f38' : '#a39ca0', dark = steel ? '#642f36' : '#827b88', tall = clear + 7;
  for (const s of [-1, 1]) {
    const end = Math.abs(ends[s < 0 ? 0 : 1]), foot = (gap / 2 + 9) * s, y0 = floor(foot, 0), n = 6, h = (clear - y0 + 5) / n;
    // Tower.
    for (let i = 0; i < n; i++) {
      const y = y0 - 5 + (i + 0.5) * h, spread = 7 - i * 0.6;
      if (steel) {
        for (const a of [-1, 1]) for (const b of [-1, 1]) add([foot + a * 4.5, y, b * spread], [2.2, h, 2.2], girder, 2, { anchor: i === 0 });
        add([foot, y + h / 2 - 0.7, 0], [11.4, 1.4, spread * 2 + 2.4], dark, 2);
        add([foot, y - h * 0.12, spread], [8, 1.1, 1.1], dark, 2); add([foot, y - h * 0.12, -spread], [8, 1.1, 1.1], dark, 2);
      } else add([foot, y, 0], [13 - i * 0.6, h, 17 - i], i % 2 ? '#a39ca0' : '#968f98', 3, { anchor: i === 0 });
    }
    // Deck, from the cut in the middle to the bank.
    const len = end - 0.25, k = Math.max(5, Math.round(len / 13)), w = len / k;
    for (let i = 0; i < k; i++) {
      const c = 0.25 + (i + 0.5) * w, joint = i === k - 2 ? 0.5 : 0, x = s * (c - joint / 2), sx = w - joint, last = i === k - 1;
      add([x, clear + 2.5, 0], [sx, 5, 11], i % 2 ? girder : dark, steel ? 2 : 3, { anchor: last });
      add([x, clear + 5.3, 0], [sx, 0.7, 12.4], '#e4e9f4', 1);
      for (const b of [-1, 1]) {
        if (steel) { add([x, tall + 5.4, b * 5.6], [sx, 1.2, 0.9], girder, 1); add([x - sx / 2 + 0.6, clear + 9, b * 5.6], [1.1, 7, 0.9], dark, 1); }
        else add([x, clear + 6.4, b * 5.8], [sx, 1.6, 0.7], '#c9c3c2', 1);
        add([x, clear + 5.9, b * 1.6], [sx, 0.5, 0.5], '#4d4a60', 1);
      }
      // Arched haunches under a concrete deck.
      if (!steel && Math.abs(c - gap / 2 - 9) < w * 2.2) { const q = Math.abs(c - gap / 2 - 9) / w; add([x, clear - 4 + q * 1.4, 0], [sx, 8 - q * 2.8, 9], '#8d8690', 3); }
    }
    // Tunnel mouth in the rock.
    const px = s * (end - 3);
    add([px, clear + 9, 0], [10, 20, 20], '#8d8690', 3, { anchor: true }); add([px - s * 5.1, clear + 9.5, 0], [0.6, 9, 9], '#2a2840', 3); add([px, clear + 19.6, 0], [11.5, 1.6, 21.5], SNOW, 1);
    add([px - s * 5.6, clear + 15.6, 0], [0.9, 1.2, 2], LAMP, 1, { glow: true });
  }
  if (train) for (let i = 0; i < 4; i++) {
    const x = gap / 2 + 2 + i * 13.4, c = ['#3f5d86', '#7a6a58', '#8c4a3a', '#7a6a58'][i];
    add([x, clear + 8.6, 0], [12, 4.8, 3.6], c, 1); add([x, clear + 11.3, 0], [12.2, 0.6, 3.8], SNOW, 1);
    if (!i) add([x - 6.1, clear + 9.4, 0], [0.4, 1.2, 2.6], LAMP, 1, { glow: true });
  }
  return def;
}

/** A bridge of ice that a warm winter left hanging over the river. Two half arches lean on each other: lose either foot and that half falls. */
export function iceArch(floor: Floor, gap: number, rise: number): StructureDef {
  const { def, add } = kit('ice-arch'), n = 22, colours = ['#bcd6ee', '#a9c8e8', '#d3e5f4', '#93b7de'];
  for (let i = 0; i < n; i++) for (const deep of [-1, 0, 1]) {
    // A rounded arch without trig: x across, y from a superellipse.
    const t = (i + 0.5) / n, u = t * 2 - 1, x = u * (gap / 2 + 13), k = Math.abs(u), up = Math.sqrt(1 - k * k * k), h1 = hash2(i, deep, 11), h2 = hash2(i, deep, 12);
    const inner = Math.sqrt(Math.max(0, 1 - Math.min(1, (Math.abs(x) + 6) / (gap / 2 + 6)) ** 3)) * rise, top = rise * up + 14 + h1 * 7, low = Math.abs(x) > gap / 2 ? floor(x, deep * 9) - 5 : inner;
    const w = (gap + 26) / n, joint = i === n / 2 - 1 ? 0.4 : 0;
    const parts = Math.max(1, Math.round((top - low) / 18));
    for (let j = 0; j < parts; j++) add([x - joint / 2, low + ((j + 0.5) * (top - low)) / parts, deep * 8.5 + (h2 - 0.5) * 2], [w - joint, (top - low) / parts, 8.8 + h1 * 2], colours[Math.floor(hash2(i * 5 + j, deep, 13) * 4)], 2, { anchor: j === 0 && Math.abs(x) > gap / 2 });
    if (!deep) add([x - joint / 2, top + 0.9, (h1 - 0.5) * 3], [w - joint, 2.2, 21], SNOW, 1);
    // Icicles.
    if (deep && low === inner && h2 > 0.35) add([x, low - 2 - h1 * 4, deep * 9], [1.6, 5 + h1 * 8, 1.6], '#e1eefa', 1);
  }
  return def;
}

const WALLS = ['#a8433a', '#c98a3c', '#4f6d92', '#d8cfc4', '#7d8a5c', '#93493c'];
/** One wooden house with a stepped snowy roof. */
function house(add: ReturnType<typeof kit>['add'], x: number, y: number, z: number, w: number, d: number, h: number, n: number) {
  const c = WALLS[n % WALLS.length], along = n % 2 === 0;
  add([x, y + h / 2 - 1, z], [w, h + 2, d], c, 1, { anchor: true });
  for (let i = 0; i < 3; i++) { const k = 1.12 - i * 0.36; add([x, y + h + 0.8 + i * 1.6, z], [along ? w + 1 : w * k, 1.7, along ? d * k : d + 1], i ? SNOW : '#dfe6f2', 1); }
  add([x + (along ? w * 0.28 : 0), y + h + 4.8, z], [1.3, 3.4, 1.3], '#6a4b4b', 1);
  for (const s of [-1, 1]) for (const k of [-1, 1]) add([x + (k * w) / 4, y + h * 0.55, z + s * (d / 2 + 0.1)], [1.7, 1.7, 0.4], LAMP, 1, { glow: true });
}
/** A handful of houses on real ground. `floor` is relative to the group's own place. */
export function hamlet(id: string, floor: Floor, count: number, seed: number): StructureDef {
  const { def, add } = kit(id);
  for (let i = 0; i < count; i++) {
    const h = (k: number) => hash2(i, k, seed), x = ((i % 3) - 1) * 27 + (h(1) - 0.5) * 9, z = (Math.floor(i / 3) - 0.5) * 27 + (h(2) - 0.5) * 9;
    house(add, x, floor(x, z), z, 10 + h(3) * 5, 8 + h(4) * 3, 5 + h(5) * 3.5, Math.floor(h(6) * 60));
  }
  return def;
}
export function church(): StructureDef {
  const { def, add } = kit('church');
  add([0, 5, 0], [12, 14, 24], '#e6e0da', 2, { anchor: true });
  for (let i = 0; i < 4; i++) add([0, 12.9 + i * 1.8, 0], [14 - i * 3.8, 1.9, 25.4], i ? SNOW : '#dfe6f2', 1);
  add([0, 11, 15], [8, 26, 8], '#e6e0da', 2, { anchor: true });
  for (let i = 0; i < 5; i++) add([0, 25.6 + i * 3.4, 15], [8.6 - i * 1.7, 3.5, 8.6 - i * 1.7], i % 2 ? '#3f5a6c' : '#4a6677', 1);
  add([0, 19, 19.1], [2.4, 3.6, 0.5], LAMP, 1, { glow: true });
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) add([s * 6.1, 7, (i - 1) * 7], [0.5, 4.6, 2], LAMP, 1, { glow: true });
  return def;
}
/** Wooden quay out to sea along +Z, with sheds and lamps. */
export function pier(length: number): StructureDef {
  const { def, add } = kit('pier'), n = Math.ceil(length / 12);
  for (let i = 0; i < n; i++) {
    const z = i * 12;
    add([0, 2.8, z], [9, 0.9, 12], i % 2 ? '#8a6f5e' : '#7d6456', 1);
    for (const s of [-1, 1]) add([s * 3.8, -1, z], [1, 7, 1], '#5a4850', 1, { anchor: true });
    if (i % 2) { add([4, 5.6, z], [0.4, 4.8, 0.4], '#4a4058', 1); add([4, 8.4, z], [1, 0.9, 1], LAMP, 1, { glow: true }); }
  }
  add([-9, 4, 6], [9, 14, 20], '#a8433a', 1, { anchor: true }); add([-9, 11.6, 6], [11, 1.4, 22], SNOW, 1);
  return def;
}
/** `lamp` is how high the lamp sits over the foot. */
export function lighthouse(lamp: number): StructureDef {
  const { def, add } = kit('lighthouse'), n = 6, h = (lamp - 2) / n;
  add([0, -2, 0], [18, 8, 18], '#7d7986', 3, { anchor: true });
  for (let i = 0; i < n; i++) add([0, 2 + (i + 0.5) * (h - 0.34), 0], [8.6 - i * 0.55, h - 0.3, 8.6 - i * 0.55], i % 2 ? '#c2452f' : '#efeae4', 2);
  add([0, lamp - 1.7, 0], [8, 0.7, 8], '#3d3c55', 1); add([0, lamp, 0], [4, 2.8, 4], '#fff0b8', 1, { glow: true }); add([0, lamp + 1.9, 0], [5.4, 1.2, 5.4], '#c2452f', 1); add([0, lamp + 3.1, 0], [2.6, 1.4, 2.6], SNOW, 1);
  return def;
}

/** Four fishing boats lying to in the swell, all lamps lit. y = 0 is the sea. */
export function boats(seed: number): StructureDef {
  const { def, add } = kit(`boats-${seed}`), hull = ['#a8433a', '#3f6d8c', '#e0d8cc', '#3d6b57', '#c98a3c'];
  for (let i = 0; i < 4; i++) {
    const h = (k: number) => hash2(i, k, seed), x = ((i % 2) - 0.5) * 90 + (h(1) - 0.5) * 50, z = (Math.floor(i / 2) - 0.5) * 90 + (h(2) - 0.5) * 50, L = 15 + h(3) * 9, s = h(4) > 0.5 ? 1 : -1, c = hull[Math.floor(h(5) * 5)];
    add([x, -0.5, z], [5.6, 5.4, L * 0.7], c, 1, { anchor: true }); add([x, -0.1, z - s * L * 0.42], [3.4, 5.8, L * 0.2], c, 1, { anchor: true }); add([x, 0.9, z - s * L * 0.55], [1.4, 4.4, L * 0.1], c, 1);
    add([x, 2.4, z], [5, 0.5, L * 0.66], '#b9a48c', 1);
    add([x, 4.4, z + s * L * 0.16], [3.8, 3.8, 5], '#efeae4', 1); add([x, 5, z + s * (L * 0.16 - 2.6)], [3, 1.3, 0.4], LAMP, 1, { glow: true }); add([x, 6.6, z + s * L * 0.16], [4.4, 0.6, 5.6], SNOW, 1);
    add([x, 6.4, z - s * L * 0.12], [0.5, 8, 0.5], '#4a4058', 1); add([x, 10.8, z - s * L * 0.12], [1.3, 1.3, 1.3], h(6) > 0.3 ? '#fff0b8' : '#ff7a5a', 1, { glow: true });
  }
  return def;
}

/** Search radar: hut, tower and a wide dish facing the river (local +Z). */
export function radar(id: string): StructureDef {
  const { def, add } = kit(id);
  add([0, 2, 0], [13, 10, 13], '#7f8494', 3, { anchor: true }); add([0, 7.5, 0], [14, 1.2, 14], SNOW, 1);
  for (let i = 0; i < 3; i++) add([0, 10.6 + i * 5, 0], [4.6 - i * 0.7, 5, 4.6 - i * 0.7], i % 2 ? '#c2452f' : '#e6e0da', 2);
  add([0, 24, 0], [5, 2, 5], '#4a4966', 2);
  for (let i = -3; i <= 3; i++) add([i * 3, 29 - Math.abs(i) * 0.3, 1.8 + i * i * 0.18], [3, 9.6 - Math.abs(i) * 1.5, 1.1], i % 2 ? '#c9cbd6' : '#b7bac8', 1);
  add([0, 29, 4.8], [0.8, 0.8, 5], '#4a4966', 1); add([0, 34.4, 1.8], [1.2, 1.4, 1.2], '#ff5a48', 1, { glow: true });
  add([13, 1.5, 3], [9, 7, 7], '#6b7080', 2, { anchor: true }); add([13, 5.5, 3], [10, 1, 8], SNOW, 1);
  return def;
}
/** A flat river barge caught in the ice, with a twin gun on its deck and the snow banked up against its sides. */
export function gunBarge(id: string): StructureDef {
  const { def, add } = kit(id);
  add([0, 0.6, 0], [11, 5, 30], '#7a4a42', 2, { anchor: true }); add([0, 3.4, 0], [10, 0.7, 29], '#8a6f5e', 2);
  for (const s of [-1, 1]) { add([s * 7, 0.2, 0], [3, 3.4, 33], '#dfe6f2', 1, { anchor: true }); add([0, 1.2, s * 16.6], [8, 4.6, 3.4], '#6a3f3a', 2, { anchor: true }); }
  add([0, 6, -9], [6, 5, 7], '#6b7080', 2); add([0, 9, -9], [6.8, 1, 7.8], SNOW, 1); add([0, 6.8, -5.3], [4.6, 1.3, 0.5], LAMP, 1, { glow: true });
  add([0, 5, 5], [6, 3, 6], '#565b52', 2);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) add([s * 1.2, 7.1 + i * 1.3, 7 + i * 2.2], [0.8, 1.5, 2.6], '#3d3c55', 1);
  return def;
}
/** Twin gun in a ring of concrete. */
export function gunPost(id: string): StructureDef {
  const { def, add } = kit(id);
  add([0, -9, 0], [16, 24, 16], '#8f8a94', 3, { anchor: true });
  for (const s of [-1, 1]) { add([s * 7, 4.2, 0], [2, 2.6, 16], '#a59fa6', 2); add([0, 4.2, s * 7], [12, 2.6, 2], '#a59fa6', 2); }
  add([0, 4.8, 0], [5, 3.6, 5], '#565b52', 2);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) add([s * 1.2, 6.6 + i * 1.3, 2 + i * 2.2], [0.8, 1.5, 2.6], '#3d3c55', 1);
  return def;
}
