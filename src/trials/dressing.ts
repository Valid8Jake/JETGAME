/** Things built along a course: arches to thread and ships to dodge. */
import type { StructureDef, StructurePlacement } from '@/contracts';
import { hash2 } from '@/core/noise';
import { coaster, fishingBoat, sailBoat } from '@/world/kits/harbour';
import { arch } from '@/world/kits/rock';
import type { Course } from './course';

const ARCHES: Record<string, number[]> = { 'rock-arch': [3, 8, 13], 'pole-position': [6, 13] };
export function dressing(c: Course): StructurePlacement[] {
  const out: StructurePlacement[] = [], id = c.level.id;
  if (c.spec.map !== 'islands') return out;
  for (const k of ARCHES[id] ?? []) {
    // The gate hangs inside the opening.
    const g = c.gates[k];
    g.pos.copy(c.line.at(g.s)); g.pos.y = 27; g.radius = Math.min(g.radius, 24);
    out.push({ id: `trial-arch-${k}`, def: arch(64, 58, 20), x: g.pos.x, y: 0, z: g.pos.z, yaw: Math.atan2(g.dir.x, g.dir.z) });
  }
  if (id === 'boat-race') c.gates.forEach((g, k) => {
    // Two boats at every gate, all sailing the course, so each gate is a gap in the traffic.
    for (const side of [-1, 1]) {
      const pick = hash2(k, side, 4), def: StructureDef = pick < 0.5 ? coaster(k) : pick < 0.75 ? fishingBoat(k) : sailBoat(k), off = side * (g.radius + 12 + 22 * hash2(k, side, 5)), along = 60 * (hash2(k, side, 6) - 0.5);
      out.push({ id: `trial-boat-${k}${side < 0 ? 'a' : 'b'}`, def, x: g.pos.x - g.dir.z * off + g.dir.x * along, y: 0, z: g.pos.z + g.dir.x * off + g.dir.z * along, yaw: Math.atan2(-g.dir.x, -g.dir.z) + 0.5 * (hash2(k, side, 7) - 0.5) });
    }
  });
  return out;
}
