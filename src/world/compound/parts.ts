import type { BlockDef } from '@/contracts';
import { hash2 } from '@/core/noise';
type Opt = Partial<Pick<BlockDef, 'anchor' | 'glow'>>;
/** Block from its bottom centre. Strength: 1 wood, glass. 2 brick, steel. 3 concrete. */
export const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: string, strength = 1, o: Opt = {}): BlockDef => ({ pos: [x, y + h / 2, z], size: [w, h, d], color, strength, ...o });
export const pick = <T,>(a: T[], h: number) => a[Math.min(a.length - 1, Math.floor(h * a.length))];
export const LAMP = '#ffe08a', DARK = '#3a3044', WOOD = '#8a5a40', PLASTER = ['#d99a80', '#d2917a', '#dda188', '#cb8a76'], STONE = ['#8f7484', '#876d80', '#977b88'];
/** A hole in a wall: its middle and width along the wall, bottom and top above the wall's foot. */
export interface Hole { at: number; w: number; sill: number; head: number; pane?: boolean; bars?: boolean }
interface WallSpec { /** Runs along X or Z. */ along: 'x' | 'z'; from: number; to: number; /** The other coordinate. */ line: number; y: number; h: number; thick: number; colors: string[]; holes?: Hole[]; anchor?: boolean; strength?: number; seed: number; /** Side the sills stick out: 1 or -1. */ out?: number }
/** A wall of brick panels about 2 m wide in two rows, so a charge knocks out a man-sized hole. */
export function wall(b: BlockDef[], o: WallSpec) {
  const holes = [...(o.holes ?? [])].sort((p, q) => p.at - q.at), strength = o.strength ?? 2;
  const put = (a: number, w: number, y: number, h: number, c: string, thick = o.thick, off = 0, s = strength, opt: Opt = {}) => b.push(o.along === 'x' ? box(a, o.y + y, o.line + off, w, h, thick, c, s, opt) : box(o.line + off, o.y + y, a, thick, h, w, c, s, opt));
  const tone = (a: number, r: number) => pick(o.colors, hash2(Math.round(a * 10), r, o.seed));
  const solid = (a: number, e: number) => {
    const n = Math.max(1, Math.round((e - a) / 2.1)), s = (e - a) / n;
    if (s < 0.02) return;
    for (let i = 0; i < n; i++) { const m = a + (i + 0.5) * s; put(m, s, 0, o.h / 2, tone(m, 1), o.thick, 0, strength, { anchor: o.anchor }); put(m, s, o.h / 2, o.h / 2, tone(m, 2)); }
  };
  let a = o.from;
  for (const h of holes) {
    const l = h.at - h.w / 2, r = h.at + h.w / 2;
    solid(a, l);
    if (h.sill > 0) put(h.at, h.w, 0, h.sill, tone(h.at, 1), o.thick, 0, strength, { anchor: o.anchor });
    if (h.head < o.h) put(h.at, h.w, h.head, o.h - h.head, tone(h.at, 2));
    if (h.pane) {
      put(h.at, h.w, h.sill, h.head - h.sill, LAMP, 0.12, 0, 1, { glow: true });
      if (o.out) put(h.at, h.w + 0.35, h.sill - 0.18, 0.18, '#9c6460', 0.35, o.out * (o.thick / 2 + 0.17), 1);
      if (h.bars) put(h.at, 0.1, h.sill, h.head - h.sill, DARK, 0.2, 0, 1);
    }
    a = r;
  }
  solid(a, o.to);
}
/** Slabs over a rectangle, about `s` metres each. */
export function deck(b: BlockDef[], x0: number, x1: number, z0: number, z1: number, y: number, h: number, s: number, colors: string[], strength: number, seed: number, o: Opt = {}) {
  const n = Math.max(1, Math.round((x1 - x0) / s)), m = Math.max(1, Math.round((z1 - z0) / s)), w = (x1 - x0) / n, d = (z1 - z0) / m;
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) b.push(box(x0 + (i + 0.5) * w, y, z0 + (j + 0.5) * d, w, h, d, pick(colors, hash2(i, j, seed)), strength, o));
}
