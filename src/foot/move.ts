import type { SolidBox, World } from '@/contracts';
import { clamp, damp, Vector3 } from '@/core/math';
import { HEIGHT } from './arms';
/** Walking: an upright capsule against boxes and the ground. No physics engine, no clock, no chance. */
export const WALK = 4.5, SPRINT = 7, CROUCH = 2.4, AIM = 2.9, RADIUS = 0.35, STEP = 0.48, GRAVITY = 15, JUMP = 5.1;
export interface Body {
  pos: Vector3; vel: Vector3; yaw: number;
  /** 0 standing .. 1 crouched, eased. */
  low: number;
  grounded: boolean;
  /** Seconds since the ground was last underfoot, and since jump was pressed. */
  air: number; asked: number;
  /** Downward speed of the last landing, for one tick. */
  landed: number;
}
export const newBody = (): Body => ({ pos: new Vector3(), vel: new Vector3(), yaw: 0, low: 0, grounded: true, air: 0, asked: 9, landed: 0 });
/** Already worked out from the buttons: how fast, which way, and whether to stay low. */
export interface Steps { x: number; y: number; speed: number; crouch: boolean; jump: boolean }
const near: SolidBox[] = [], spare: SolidBox[] = [], n = new Vector3();
const keep = (b: SolidBox) => void near.push(Object.assign(spare[near.length] ??= {} as SolidBox, b));
/** How far a point is from a box, flat, in the box's own axes. */
function flat(s: SolidBox, x: number, z: number) {
  const dx = x - s.x, dz = z - s.z, lx = dx * s.cos - dz * s.sin, lz = dx * s.sin + dz * s.cos;
  return { lx, lz, gx: lx - clamp(lx, -s.hx, s.hx), gz: lz - clamp(lz, -s.hz, s.hz) };
}
const over = (s: SolidBox, x: number, z: number, r: number) => { const f = flat(s, x, z); return f.gx * f.gx + f.gz * f.gz < r * r; };
/** Is there room for a head this high above the feet? */
const room = (b: Body, height: number) => !near.some((s) => s.y - s.hy < b.pos.y + height && s.y + s.hy > b.pos.y + STEP && over(s, b.pos.x, b.pos.z, RADIUS * 0.8));

export function stepBody(b: Body, go: Steps, w: Pick<World, 'ground' | 'normal' | 'water' | 'near'>, dt: number) {
  near.length = 0; w.near(b.pos.x, b.pos.y + 0.9, b.pos.z, 1.9, keep);
  // Standing up waits until there is headroom.
  const low = go.crouch || (b.low > 0.1 && !room(b, HEIGHT.stand)) ? 1 : 0;
  b.low = Math.abs(b.low - low) < 0.01 ? low : damp(b.low, low, 13, dt);
  const height = HEIGHT.stand + (HEIGHT.crouch - HEIGHT.stand) * b.low;
  const len = Math.max(1, Math.hypot(go.x, go.y)), sx = (go.x / len) * go.speed, sy = (go.y / len) * go.speed * (go.y < 0 ? 0.82 : 1);
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw), wet = w.water !== null && w.ground(b.pos.x, b.pos.z) < w.water - 0.7;
  const wx = (sx * c - sy * s) * (wet ? 0.45 : 1), wz = (-sx * s - sy * c) * (wet ? 0.45 : 1), moving = sx || sy;
  // Quick to answer, never instant: about 0.15 s to full pace and a touch less to stop.
  const rate = b.grounded ? (moving ? (go.speed > WALK ? 9 : 13) : 15) : moving ? 2.2 : 0.3;
  b.vel.x = damp(b.vel.x, wx, rate, dt); b.vel.z = damp(b.vel.z, wz, rate, dt);
  if (!moving && b.grounded && Math.hypot(b.vel.x, b.vel.z) < 0.03) b.vel.x = b.vel.z = 0;

  b.asked = go.jump ? 0 : b.asked + dt; b.air = b.grounded ? 0 : b.air + dt; b.landed = 0;
  // A press just before landing or just after an edge still counts.
  if (b.asked < 0.13 && b.air < 0.1 && b.vel.y <= 0.01 && !wet) { b.vel.y = JUMP; b.grounded = false; b.asked = 9; b.air = 1; }
  if (!b.grounded) b.vel.y = Math.max(-40, b.vel.y - GRAVITY * dt);

  const parts = Math.max(1, Math.ceil((Math.hypot(b.vel.x, b.vel.y, b.vel.z) * dt) / 0.15)), h = dt / parts;
  for (let i = 0; i < parts; i++) {
    const ox = b.pos.x, oz = b.pos.z;
    b.pos.x += b.vel.x * h; b.pos.z += b.vel.z * h; b.pos.y += b.vel.y * h;
    // Too steep to walk up: slide along it instead.
    if (w.ground(b.pos.x, b.pos.z) > b.pos.y + 0.02 && w.normal(b.pos.x, b.pos.z, n).y < 0.66) {
      const k = Math.hypot(n.x, n.z) || 1, nx = n.x / k, nz = n.z / k, into = b.vel.x * nx + b.vel.z * nz;
      if (into < 0) { b.vel.x -= into * nx; b.vel.z -= into * nz; b.pos.x = ox + b.vel.x * h; b.pos.z = oz + b.vel.z * h; }
    }
    // A bumped head stops the jump. This comes before the walls, which would push sideways out from under a ceiling.
    if (b.vel.y > 0) for (const o of near) {
      const deep = b.pos.y + height - (o.y - o.hy);
      if (deep > 0 && deep <= b.vel.y * h + 0.03 && over(o, b.pos.x, b.pos.z, RADIUS)) { b.pos.y -= deep; b.vel.y = 0; break; }
    }
    // Twice, so a corner between two walls settles.
    for (let twice = 0; twice < 2; twice++) for (const o of near) {
      if (o.y + o.hy <= b.pos.y + (b.grounded ? STEP : 0.12) || o.y - o.hy >= b.pos.y + height) continue;
      const f = flat(o, b.pos.x, b.pos.z), d = Math.hypot(f.gx, f.gz);
      if (d >= RADIUS) continue;
      let px: number, pz: number;
      if (d > 1e-6) { const k = (RADIUS - d) / d; px = f.gx * k; pz = f.gz * k; }
      else { const ex = o.hx - Math.abs(f.lx), ez = o.hz - Math.abs(f.lz); px = pz = 0; if (ex < ez) px = (Math.sign(f.lx) || 1) * (ex + RADIUS); else pz = (Math.sign(f.lz) || 1) * (ez + RADIUS); }
      const X = px * o.cos + pz * o.sin, Z = -px * o.sin + pz * o.cos, m = Math.hypot(X, Z) || 1, into = (b.vel.x * X + b.vel.z * Z) / m;
      b.pos.x += X; b.pos.z += Z;
      if (into < 0) { b.vel.x -= (into * X) / m; b.vel.z -= (into * Z) / m; }
    }
    // The highest thing underfoot that can be stepped on.
    let floor = w.ground(b.pos.x, b.pos.z);
    if (w.water !== null) floor = Math.max(floor, w.water - 1.15);
    for (const o of near) {
      const top = o.y + o.hy;
      if (top > floor && top <= b.pos.y + STEP && over(o, b.pos.x, b.pos.z, RADIUS * 0.75)) floor = top;
    }
    if (b.grounded ? floor >= b.pos.y - STEP : b.pos.y <= floor && b.vel.y <= 0) {
      if (!b.grounded) b.landed = -b.vel.y;
      b.pos.y = floor; b.vel.y = 0; b.grounded = true;
    } else b.grounded = false;
  }
}
