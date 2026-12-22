import type { BlockDef, StructureDef } from '@/contracts';
import { hash2 } from '@/core/noise';
type V3 = [number, number, number];
/** Ground height in the structure's own space. */
type Floor = (x: number, z: number) => number;
const CONCRETE = ['#b9b3b0', '#aea8aa', '#c4bdb6', '#a59fa6'], ICE = ['#c3d9ec', '#b4cfe8', '#cfe2f0'];
const pick = (list: string[], a: number, b: number) => list[Math.floor(hash2(a, b, 77) * list.length)];

/**
 * Kessa Dam, a curved wall of separate columns, as real ones are poured. Nothing ties a column to the next,
 * so breaking one near its foot brings that whole column down. The lake's ice rests on the middle column only.
 */
export function dam(floor: Floor, half: number, pitch: number, lakeY: number): StructureDef {
  const blocks: BlockDef[] = [], ROW = 15, rows = 8, w = pitch - 0.4, back = -17;
  const add = (pos: V3, size: V3, color: string, strength = 3, o: Partial<BlockDef> = {}) => blocks.push({ pos, size, color, strength, ...o });
  for (let i = -half; i <= half; i++) {
    const x = i * pitch, bend = (i * i * 26) / (half * half), gate = Math.abs(i) <= 2 && i !== 0 ? 1 : 0;
    for (const side of [-1, 1]) {
      let first = true;
      const cx = x + (side * w) / 4;
      for (let r = 0; r < rows; r++) {
        const deep = 34 - r * 3, z = bend + back + deep / 2, top = (r + 1) * ROW, low = Math.min(floor(cx, z - deep / 2), floor(cx, z + deep / 2), floor(cx, z));
        if (top < low - 1) continue;
        const foot = first ? Math.min(12, Math.max(3, r * ROW - low + 4)) : 0;
        add([cx, top - (ROW + foot) / 2, z], [w / 2, ROW + foot, deep], pick(CONCRETE, i * 2 + side, r), 3, { anchor: first });
        first = false;
      }
    }
    const face = (r: number) => bend + back + 34 - r * 3;
    // Overflow gates, with a frozen fall under each.
    if (gate) {
      add([x, 109, face(7) + 0.6], [w - 5, 17, 1.4], '#a4472f', 2);
      add([x, 118.6, face(7) + 1.4], [w - 3, 2.6, 3], '#51506a', 2);
      for (let r = 0; r < 7; r++) for (let k = 0; k < 3; k++) {
        const a = hash2(i * 9 + k, r, 5);
        add([x + (k - 1) * 4.6 + a - 0.5, r * ROW + 7.5, face(r) + 1 + a], [4.4, ROW + 1.5, 2.6 + a * 2], ICE[k], 1);
      }
    } else add([x, 98, face(6) + 0.3], [w, 2.4, 1.4], '#7f7b8c', 2);
    // Crest road, walls and lamps.
    const z = bend + back + 7.5;
    add([x, 121.5, z], [w, 3, 17], '#8f8a94');
    add([x, 123.7, z + 7.9], [w, 1.5, 1.1], '#d6d2ce', 2); add([x, 123.7, z - 7.9], [w, 1.5, 1.1], '#d6d2ce', 2);
    add([x, 123.1, z], [w, 0.4, 9], '#e4e9f4', 2);
    if (i % 2) { add([x, 126.4, z + 7.9], [0.5, 4.2, 0.5], '#3d3c55', 1); add([x, 128.8, z + 7.4], [1.5, 0.9, 1.9], '#ffd98a', 1, { glow: true }); }
    if (Math.abs(i) === 3) {
      add([x, 129, z], [11, 12, 12], '#9c96a2'); add([x, 130.5, z + 6.1], [8, 2.6, 0.5], '#ffd98a', 1, { glow: true }); add([x, 135.7, z], [13, 1.6, 14], '#eef2fa', 2);
    }
  }
  // The lake. One slab touches the middle column; the rest hang on to each other.
  const top = lakeY, mid = top - 3, edge = back - 14, seen = (x: number, z: number, sx: number, sz: number) => [-1, 0, 1].some((a) => [-1, 0, 1].some((b) => floor(x + (a * sx) / 2, z + (b * sz) / 2) < top));
  const slab = (x: number, z: number, sx: number, sz: number, n: number) => { if (seen(x, z, sx, sz)) add([x, mid, z], [sx, 6, sz], pick(['#c9d8ee', '#d5e1f2', '#dfe8f5', '#bfd2ea'], n, 3), 2); };
  slab(0, (back + edge) / 2, w, back - edge, 0);
  for (let i = -half - 3; i <= half + 3; i++) if (i) { const z1 = back + (i * i * 26) / (half * half) - 0.6; slab(i * pitch, (z1 + edge) / 2, pitch, z1 - edge, i); }
  const S = 76;
  for (let k = 0; k < 20; k++) for (let j = -7; j <= 5; j++) slab(j * S, edge - S / 2 - k * S, S, S, k * 31 + j);
  return { id: 'dam', blocks };
}

/** Turbine hall: tall windows, a flat snowy roof 34 m up, and four pipes from the dam. */
export function hall(): StructureDef {
  const blocks: BlockDef[] = [], W = 92, D = 44, n = 8, pw = W / n;
  const add = (pos: V3, size: V3, color: string, strength = 2, o: Partial<BlockDef> = {}) => blocks.push({ pos, size, color, strength, ...o });
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * pw - W / 2;
    for (const s of [-1, 1]) {
      const z = s * (D / 2 - 1.5);
      add([x, 2, z], [pw, 12, 3], '#8d7f86', 3, { anchor: true });
      add([x - pw / 2 + 2, 18, z], [4, 20, 3], '#b5a49b'); add([x + pw / 2 - 1.5, 18, z], [3, 20, 3], '#a8978f');
      add([x + 0.25, 18, z], [pw - 7.5, 20, 1.4], i % 3 === 1 ? '#ffb765' : '#ffd98a', 1, { glow: true });
      add([x, 30, z], [pw, 4, 3.4], '#7a6f80');
    }
    for (let k = 0; k < 4; k++) { const z = ((k - 1.5) * D) / 4; add([x, 33, z], [pw, 2, D / 4], i % 2 ? '#6f6a80' : '#787289'); add([x, 34.4, z], [pw - 0.6, 0.8, D / 4 - 0.6], '#eaf0fa', 1); }
    if (i % 2) { add([x, 37, 0], [6, 4.6, 6], '#54536c'); add([x, 39.7, 0], [6.6, 0.8, 6.6], '#eaf0fa', 1); }
  }
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
    const z = ((k - 1) * (D - 6)) / 3, x = s * (W / 2 - 1.5);
    add([x, 14, z], [3, 36, (D - 6) / 3], k === 1 ? '#a8978f' : '#b5a49b', 2, { anchor: true });
    if (k === 1) add([x + s * 1.7, 6, z], [0.6, 14, 8], '#4a4a66', 1);
  }
  for (let i = 0; i < 4; i++) { const x = (i - 1.5) * 22; add([x, 5, -D / 2 - 14], [7, 9, 28], '#8b4a3c', 2, { anchor: true }); }
  // The generators. All below 8 m, out of reach of a laser bomb that goes off on the roof.
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 22;
    for (const a of [-1, 1]) add([x + a * 4.5, 1, 0], [9, 6, 17], '#4d5f86', 3, { anchor: true });
    add([x, 5, 0], [12, 2.2, 12], '#ff9b45', 3, { glow: true }); add([x, 7, 0], [8, 1.8, 8], '#d9b04a', 3);
  }
  return { id: 'hall', blocks };
}
/** The jammer's mast: a lattice of rings with red lamps. */
export function jammer(): StructureDef {
  const blocks: BlockDef[] = [{ pos: [0, 0, 0], size: [12, 8, 12], color: '#8d8791', strength: 3, anchor: true }];
  for (let i = 0; i < 6; i++) {
    const s = 6 - i * 0.8, y = 8 + i * 9;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) blocks.push({ pos: [(a * s) / 2, y, (b * s) / 2], size: [0.9, 9, 0.9], color: i % 2 ? '#e8e4e0' : '#c2452f', strength: 2 });
    blocks.push({ pos: [0, y + 4.5, 0], size: [s + 1, 0.8, s + 1], color: '#4a4966', strength: 2 });
    if (i > 1) blocks.push({ pos: [0, y + 1, s / 2 + 0.8], size: [s * 1.6, 5, 0.7], color: '#d5d3dc', strength: 1 });
  }
  blocks.push({ pos: [0, 59.5, 0], size: [1.8, 3, 1.8], color: '#ff5a48', strength: 1, glow: true });
  return { id: 'jammer', blocks };
}
