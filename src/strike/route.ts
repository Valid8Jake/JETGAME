/** The river as one measured line: `s` is metres from the sea (0) to the dam bowl (RIVER_LENGTH). And the way home. */
import { Vector3 } from 'three';
import { clamp } from '@/core/math';
import { CARRIER, LANDING, RIVER_LENGTH, RIVER_PATH } from './site';
export { RIVER_LENGTH };

const N = RIVER_PATH.length, marks = [0];
for (let i = 1; i < N; i++) marks.push(marks[i - 1] + RIVER_PATH[i].distanceTo(RIVER_PATH[i - 1]));

/** Nearest place on the river to a point: how far up it, and how far off to the side. */
export function alongRiver(p: { x: number; z: number }): { s: number; off: number } {
  let s = 0, best = Infinity;
  for (let i = 0; i < N - 1; i++) {
    const a = RIVER_PATH[i], b = RIVER_PATH[i + 1], dx = b.x - a.x, dz = b.z - a.z;
    const t = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz), 0, 1), ex = p.x - a.x - dx * t, ez = p.z - a.z - dz * t, d = ex * ex + ez * ez;
    if (d < best) { best = d; s = marks[i] + (marks[i + 1] - marks[i]) * t; }
  }
  return { s, off: Math.sqrt(best) };
}
/** Flying height point on the river, `side` metres to the right when heading up it. Runs on straight past both ends. */
export function riverAt(s: number, out = new Vector3(), side = 0): Vector3 {
  let i = 0;
  while (i < N - 2 && s > marks[i + 1]) i++;
  const a = RIVER_PATH[i], b = RIVER_PATH[i + 1], t = (s - marks[i]) / (marks[i + 1] - marks[i]), len = Math.hypot(b.x - a.x, b.z - a.z), nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len;
  return out.set(a.x + (b.x - a.x) * t + nx * side, a.y + (b.y - a.y) * clamp(t, 0, 1), a.z + (b.z - a.z) * t + nz * side);
}

/** The angled strip's own axes: `on` metres past the third wire along the way you land, `side` metres right of its middle. */
const fx = -Math.sin(LANDING.yaw), fz = -Math.cos(LANDING.yaw);
export const stripAt = (on: number, side: number, y: number) => new Vector3(LANDING.x + fx * on - fz * side, y, LANDING.z + fz * on + fx * side);
export function onStrip(p: { x: number; z: number }): { on: number; side: number } {
  const x = p.x - LANDING.x, z = p.z - LANDING.z;
  return { on: x * fx + z * fz, side: -x * fz + z * fx };
}
/** 1 when pointing exactly down the strip. */
export const lined = (dir: Vector3) => dir.x * fx + dir.z * fz;
export const TOUCH = stripAt(0, 0, CARRIER.deck + 3);
/** Height to be at, `on` metres past the third wire (before it is negative). */
export const glideY = (on: number) => TOUCH.y + Math.max(0, -on) * LANDING.glide;
const w = (x: number, z: number, y: number) => new Vector3(CARRIER.x + x, y, z), FINAL = 1950;
/** Past the ship on its right, round behind it, then straight in over the stern. */
export const PATTERN = [w(1150, CARRIER.z - 900, 170), w(1330, CARRIER.z + 900, 170), w(1150, CARRIER.z + 2250, 175), stripAt(-FINAL, 0, glideY(-FINAL))];
/** Index into PATTERN, or PATTERN.length for "on final, head for the deck". */
export function patternStep(p: Vector3, dir: Vector3, now: number): number {
  const { on, side } = onStrip(p), toward = lined(dir);
  if (on < -200 && on > -2300 && Math.abs(side) < 50 - on * 0.16 && toward > 0.75) return PATTERN.length;
  if (now === PATTERN.length) return on < 420 && on > -2300 && toward > 0 ? now : 0;
  const q = PATTERN[now];
  return Math.hypot(p.x - q.x, p.z - q.z) < 330 ? Math.min(now + 1, PATTERN.length) : now;
}
