import type { BlockDef, StructureDef } from '@/contracts';
import { hash2 } from '@/core/noise';
const COLOURS = ['#8a6a6a', '#97766c', '#7d5f69', '#a3816f'];
const made = new Map<string, StructureDef>();
/** Rock arch to fly through: `gap` clear width, `rise` clear height, `deep` thickness. Knock out a leg and it falls. */
export function arch(gap: number, rise: number, deep: number): StructureDef {
  const id = `arch-${gap}-${rise}-${deep}`;
  const old = made.get(id);
  if (old) return old;
  const blocks: BlockDef[] = [], n = 15, thick = 17;
  for (let i = 0; i <= n; i++) for (let layer = 0; layer < 2; layer++) {
    const a = (i / n) * Math.PI, r = layer * thick * 0.5 + thick * 0.25, h1 = hash2(i, layer, 7), h2 = hash2(i, layer, 9);
    const x = -Math.cos(a) * (gap / 2 + r + 4), y = Math.sin(a) * (rise + r) - 2, step = (Math.PI * (gap / 2 + thick)) / n;
    blocks.push({ pos: [x, y, (h1 - 0.5) * 4], size: [step * 1.15 + h2 * 3, Math.max(step, 10) * 1.1 + h1 * 3, deep * (0.8 + 0.35 * h2)], color: COLOURS[Math.floor(h1 * 4)], strength: 3, anchor: y < 8 });
  }
  const d = { id, blocks };
  made.set(id, d);
  return d;
}
