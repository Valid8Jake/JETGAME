/** Where jets start and come back in the 1v1. Every place is worked out from the map, so both machines agree. */
import type { World } from '@/contracts';
import { forwardOf, lerp, lookQuat, type Quaternion, Vector3 } from '@/core/math';
import { hash2 } from '@/core/noise';
import { CANYON, canyonAt, canyonStretch } from '@/world/kits/canyon';

export type Place = { pos: Vector3; quat: Quaternion };
/** Highest ground on the way from (x, z) for `far` metres along (dx, dz), looking a wing to each side. */
function ridge(w: World, x: number, z: number, dx: number, dz: number, far: number): number {
  let top = -Infinity;
  for (let d = 0; d <= far; d += 90) for (const side of [-45, 45]) top = Math.max(top, w.height(x + dx * d - dz * side, z + dz * d + dx * side));
  return top;
}
/** Nose to nose across the middle of the map, `gap` metres apart, at the same height, above anything in the first 2.5 km. */
export function headOn(w: World, gap = 7200): [Place, Place] {
  const half = gap / 2, look = Math.min(2500, half);
  const alt = Math.max(260, 90 + Math.max(ridge(w, 0, half, 0, -1, look), ridge(w, 0, -half, 0, 1, look)));
  return [half, -half].map((z) => ({ pos: new Vector3(0, alt, z), quat: lookQuat(new Vector3(0, 0, -Math.sign(z))) })) as [Place, Place];
}
/** The one who runs, low, and the one who hunts 900 m behind. In the canyon both start at its south end. */
export function tailChase(w: World): [Place, Place] {
  if (w.map === 'canyon') return [1500, 750].map((s) => { const p = canyonAt(s); return { pos: p.pos.clone().setY(p.pos.y + (s === 750 ? 20 : 0)), quat: lookQuat(p.dir) }; }) as [Place, Place];
  const at = w.spawn('blue', 0), dir = forwardOf(at.quat).setY(0).normalize(), quat = lookQuat(dir);
  at.pos.y = ridge(w, at.pos.x, at.pos.z, dir.x, dir.z, 700) + 70;
  const back = at.pos.clone().addScaledVector(dir, -900);
  back.y = ridge(w, back.x, back.z, dir.x, dir.z, 900) + 110;
  return [{ pos: at.pos, quat }, { pos: back, quat }];
}
/** Back on the trail of someone who is still running. */
export function behind(w: World, prey: { pos: Vector3; vel: Vector3 }): Place {
  const dir = prey.vel.clone().setY(0);
  if (dir.lengthSq() < 1) dir.set(0, 0, -1);
  dir.normalize();
  const pos = prey.pos.clone().addScaledVector(dir, -1100);
  pos.y = Math.max(ridge(w, pos.x, pos.z, dir.x, dir.z, 900) + 60, prey.pos.y + 40);
  return { pos, quat: lookQuat(dir) };
}
/** Points for a bot that has to run: up the canyon, or a low loop round the middle of any other map. */
export function escape(w: World): { points: { pos: Vector3; radius: number }[]; loop: boolean } {
  if (w.map === 'canyon') return { points: canyonStretch(1500, CANYON.length - 300, { step: 120 }).map((pos) => ({ pos, radius: 30 })), loop: false };
  const from = tailChase(w)[0].pos, r = Math.max(1800, Math.hypot(from.x, from.z) * 0.8), points = [];
  for (let i = 0; i < 24; i++) {
    const a = Math.atan2(from.x, from.z) + ((i + 1) / 24) * Math.PI * 2, x = Math.sin(a) * r, z = Math.cos(a) * r;
    points.push({ pos: new Vector3(x, w.height(x, z) + 75, z), radius: 40 });
  }
  return { points, loop: true };
}
/**
 * A fair place to come back: pointed at the fight, nothing in the way, and out of the enemy's sight.
 * Behind a hill is best, behind their back is next, far away is the least.
 */
export function fairSpawn(w: World, enemy: { pos: Vector3; quat: Quaternion } | null, seed: number): Place {
  const c = enemy ? enemy.pos : new Vector3(), nose = enemy ? forwardOf(enemy.quat) : new Vector3(0, 0, 1);
  const turn = hash2(seed, 17, 5) * Math.PI * 2, eye = new Vector3(), dir = new Vector3();
  let best: Place | null = null, bestScore = -Infinity;
  for (let i = 0; i < 24; i++) {
    const a = turn + (i / 12) * Math.PI * 2 + (i >= 12 ? 0.26 : 0), far = i < 12 ? 2600 : 3500;
    const x = c.x + Math.cos(a) * far, z = c.z + Math.sin(a) * far, off = Math.hypot(x, z);
    dir.set(c.x - x, 0, c.z - z).normalize();
    const here = w.height(x, z), top = ridge(w, x, z, dir.x, dir.z, 1500), alt = Math.max(here + 110, top + 70);
    // A line of sight that the ground cuts means they cannot see you arrive.
    let hidden = false;
    for (let t = 0.04; t < 0.96 && !hidden; t += 0.03) hidden = w.height(lerp(x, c.x, t), lerp(z, c.z, t)) > lerp(alt, c.y, t);
    const seen = nose.dot(eye.set(x - c.x, alt - c.y, z - c.z).normalize());
    const score = (hidden ? 3 : 0) - seen * 1.5 - Math.max(0, alt - here - 300) / 150 - Math.max(0, alt - 700) / 200 - Math.max(0, off - 5200) / 500 + hash2(seed, i, 6) * 0.2;
    if (score > bestScore) { bestScore = score; best = { pos: new Vector3(x, alt, z), quat: lookQuat(dir) }; }
  }
  return best!;
}
