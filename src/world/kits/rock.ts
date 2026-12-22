import type { BlockDef, StructureDef } from '@/contracts';
import { hash2 } from '@/core/noise';
const ROCK = ['#8f6d68', '#9d7a6a', '#83636a', '#aa8570', '#96716e'], TURF = ['#a8934a', '#978a45', '#b59a4c'];
const made = new Map<string, StructureDef>();
export interface ArchLook { rock?: string[]; /** Cap on top: grass, snow, ice. */ turf?: string[] }
/**
 * Rock arch to fly through: `gap` clear width, `rise` clear height above y 0, `deep` thickness along local Z.
 * Stand it with y at the water line: the feet go 18 m down. Knock out both feet and the span falls.
 */
export function arch(gap: number, rise: number, deep: number, look: ArchLook = {}): StructureDef {
  const rock = look.rock ?? ROCK, turf = look.turf ?? TURF, id = `arch-${gap}-${rise}-${deep}-${rock[0]}-${turf[0]}`;
  const old = made.get(id);
  if (old) return old;
  const c = 8, g = gap / 2, foot = 26, layers = Math.max(2, Math.round(deep / 7)), dz = deep / layers, blocks: BlockDef[] = [];
  const cols = Math.ceil((g + foot) / c), rows = Math.ceil((rise + 22) / c) + 2, y0 = -14;
  const solid = (i: number, j: number) => {
    const x = Math.abs((i + 0.5) * c), y = y0 + j * c;
    // The opening is half an ellipse, tested at the corner nearest the middle.
    const ix = Math.max(0, x - c / 2) / g, iy = Math.max(0, y - c / 2) / rise;
    if (ix * ix + iy * iy < 1 && ix < 1) return false;
    const n = hash2(i, j, 5) - 0.5, u = x / (g + foot);
    return x < g + foot - 9 * Math.min(1, Math.max(0, y / rise)) + n * 5 && y < rise + 21 - 34 * u ** 4 + n * 5;
  };
  for (let i = -cols; i < cols; i++) for (let j = 0; j < rows; j++) {
    if (!solid(i, j)) continue;
    const open = !solid(i, j + 1), edge = open || !solid(i - 1, j) || !solid(i + 1, j);
    for (let k = 0; k < layers; k++) {
      const side = k === 0 || k === layers - 1, h = hash2(i * 31 + k, j, 7), h2 = hash2(i, j * 17 + k, 9);
      if (side && layers > 2 && edge && j > 1 && h < 0.24) continue;
      const w = c * (1.04 + 0.16 * h2), t = c * (1.04 + 0.12 * h), d = dz * (1.06 + (side ? 0.45 : 0) * h2);
      const x = (i + 0.5) * c, y = y0 + j * c, z = (k - (layers - 1) / 2) * dz + (h - 0.5) * (side ? 2 : 0);
      blocks.push({ pos: [x, y, z], size: [w, t, d], color: rock[Math.floor(h2 * rock.length)], strength: 3, anchor: j < 2 });
      if (open && y > 4) blocks.push({ pos: [x, y + t / 2 + 0.5, z], size: [w * 0.96, 1.4, d * 0.96], color: turf[Math.floor(h * turf.length)], strength: 3 });
    }
  }
  const d = { id, blocks };
  made.set(id, d);
  return d;
}
/** Sea bed must be this shallow under an arch's feet: [distance of a foot from the middle, how far its rocks spread]. */
export const archFeet = (gap: number): [number, number] => [gap / 2 + 16, 46];
