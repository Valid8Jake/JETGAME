/** How a bot's body moves: a capsule against world.sweep, so whatever is broken is simply not there any more. pos is the feet. */
import type { Soldier, World } from '@/contracts';
import { Vector3 } from '@/core/math';

export const RADIUS = 0.35, STEP = 0.5, TALL = 1.8, LOW = 1.2;
const a = new Vector3(), b = new Vector3(), d = new Vector3();
export const eyeOf = (s: Soldier, out = new Vector3(), low = s.crouch) => out.set(s.pos.x, s.pos.y + (low ? 1.0 : 1.6), s.pos.z);
export const chestOf = (s: Soldier, out = new Vector3()) => out.set(s.pos.x, s.pos.y + (s.crouch ? 0.8 : 1.25), s.pos.z);
export const facing = (yaw: number, pitch = 0, out = new Vector3()) => out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
export const yawTo = (dx: number, dz: number) => Math.atan2(-dx, -dz);
/** Shortest turn from one heading to another. */
export const turnBy = (from: number, to: number) => { const t = (to - from) % (Math.PI * 2); return t > Math.PI ? t - Math.PI * 2 : t < -Math.PI ? t + Math.PI * 2 : t; };

/** Highest thing to stand on at (x, z), from a step above y down to `drop` below it. Null if there is nothing. */
export function floorAt(w: World, x: number, y: number, z: number, drop: number): number | null {
  const r = 0.05;
  a.set(x, y + STEP + 0.05, z); b.set(x, y - drop, z);
  const g = w.ground(x, z), hit = w.sweep(a, b, r);
  let f = g <= a.y && g >= b.y ? g : null;
  if (hit?.what === 'block' && hit.dist > 0) { const top = hit.pos.y - r * 0.7; if (f === null || top > f) f = top; }
  return f;
}
/** Nothing in the way of a body going from one spot to another on the same level. */
export function wayClear(w: World, from: Vector3, x: number, y: number, z: number, tall = TALL): boolean {
  const lift = Math.max(0, y - from.y);
  for (const h of [0.82, tall - 0.3]) {
    a.set(from.x, from.y + h + lift, from.z); b.set(x, y + h, z);
    // Going down, keep the ray level so the edge just left does not count.
    if (y < from.y) b.y = a.y;
    const hit = w.sweep(a, b, RADIUS);
    if (hit) return false;
  }
  return true;
}
export interface Body { fall: number; ground: boolean }
/** Walk by (dx, dz), slide along walls, step up, fall. Returns the landing speed, 0 if it did not land. */
export function moveBody(w: World, s: Soldier, body: Body, dx: number, dz: number, dt: number): number {
  const was = d.copy(s.pos).clone();
  for (let go = 0; go < 2 && dx * dx + dz * dz > 1e-9; go++) {
    let n: Vector3 | null = null;
    for (const h of [0.82, s.crouch ? LOW - 0.25 : TALL - 0.3]) {
      a.set(s.pos.x, s.pos.y + h, s.pos.z); b.set(s.pos.x + dx, a.y, s.pos.z + dz);
      const hit = w.sweep(a, b, RADIUS);
      // Already inside something, say a wall that moved: let it walk out.
      if (hit && hit.dist > 0) { n = hit.normal; break; }
    }
    if (!n) { s.pos.x += dx; s.pos.z += dz; break; }
    const l = Math.hypot(n.x, n.z);
    if (l < 1e-3) break;
    const k = (dx * n.x + dz * n.z) / (l * l);
    dx -= n.x * k; dz -= n.z * k;
  }
  let hard = 0;
  const f = floorAt(w, s.pos.x, s.pos.y, s.pos.z, body.ground ? STEP + 0.1 : Math.max(0.1, body.fall * dt + 0.05));
  if (f !== null) {
    if (!body.ground) hard = body.fall;
    body.ground = true; body.fall = 0;
    // Climb steps smoothly.
    s.pos.y = f > s.pos.y ? Math.min(f, s.pos.y + 4 * dt) : Math.max(f, s.pos.y - 6 * dt);
  } else { body.ground = false; body.fall = Math.min(40, body.fall + 20 * dt); s.pos.y -= body.fall * dt; }
  s.vel.subVectors(s.pos, was).divideScalar(dt);
  return hard;
}
