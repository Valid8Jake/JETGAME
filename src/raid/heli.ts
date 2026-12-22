/** The Black Hawk. It hovers, sidesteps, climbs straight up and sets itself down gently. Arcade: let go of everything and it hangs still. */
import { Euler, Quaternion, Vector3 } from 'three';
import type { Game, Input, JetState } from '@/contracts';
import { clamp, damp, smoothstep } from '@/core/math';
import { standHeight } from '@/jets';

export const CRUISE = 62, FAST = 95, BACK = 8, SIDE = 14, CLIMB = 15;
const TURN = 1.25;
interface Air { ahead: number; side: number; up: number; turn: number; nose: number; lean: number; yaw: number; idle: number; hurt: number }
const airs = new WeakMap<JetState, Air>();
const e3 = new Euler(0, 0, 0, 'YXZ'), next = new Vector3(), push = new Vector3(), q = new Quaternion();

function airOf(s: JetState): Air {
  let a = airs.get(s);
  // Put somewhere else by a respawn or the other machine: carry on from there.
  if (a) { e3.setFromQuaternion(s.quat, 'YXZ'); if (Math.abs(Math.sin((e3.y - a.yaw) / 2)) > 0.2) a = undefined; }
  if (!a) {
    e3.setFromQuaternion(s.quat, 'YXZ');
    const sin = Math.sin(e3.y), cos = Math.cos(e3.y);
    airs.set(s, (a = { yaw: e3.y, ahead: -s.vel.x * sin - s.vel.z * cos, side: s.vel.x * cos - s.vel.z * sin, up: s.vel.y, turn: 0, nose: e3.x, lean: e3.z, idle: 0, hurt: 0 }));
  }
  return a;
}
/** Forget how it was moving, after it was put somewhere new. */
export const resetHeli = (s: JetState) => void airs.delete(s);
export const yawOf = (s: JetState) => airOf(s).yaw;

/** What the keys read when nothing is held: a cruise for a jet, a hover here. Sticks at rest read 0. */
const REST = 0.5;
/** Speed the throttle asks for. */
const wanted = (i: Input) => (i.throttle === REST || i.throttle === 0 ? (i.boost ? FAST * 0.6 : 0) : i.throttle > 0 ? i.throttle * (i.boost ? FAST : CRUISE) : i.throttle * BACK);

export function flyHeli(g: Game, s: JetState, i: Input, dt: number): void {
  const a = airOf(s), stand = standHeight('uh60');
  // On a controller flown by stick, the steering stick comes in as roll and the other one as aim.
  const turn = clamp(i.stick ? i.roll : i.aimX, -1, 1), slide = clamp(i.stick ? i.aimX : i.roll, -1, 1);
  const floor = g.world.height(s.pos.x, s.pos.z), high = s.pos.y - stand - floor;
  a.hurt = Math.max(0, a.hurt - dt);

  if (s.onDeck) {
    a.ahead = a.side = a.up = a.turn = 0; a.nose = damp(a.nose, 0, 6, dt); a.lean = damp(a.lean, 0, 6, dt);
    s.pos.y = damp(s.pos.y, floor + stand, 10, dt); s.vel.set(0, 0, 0); s.speed = 0;
    if (i.aimY > 0.3) { s.onDeck = false; a.up = 2.5; }
    s.quat.setFromEuler(e3.set(a.nose, a.yaw, a.lean, 'YXZ'));
    s.boost = Math.min(100, s.boost + 14 * dt); s.g = 1;
    return;
  }

  let want = wanted(i);
  const boosting = i.boost && want > CRUISE * 0.5 && s.boost > 0;
  if (i.boost && !boosting) want = Math.min(want, CRUISE);
  if (boosting) { s.boost = Math.max(0, s.boost - 12 * dt); a.idle = 0; } else if ((a.idle += dt) > 0.8) s.boost = Math.min(100, s.boost + 14 * dt);
  const was = a.ahead;
  a.ahead = damp(a.ahead, want, want > a.ahead ? 0.75 : i.throttle < 0 ? 1.7 : 1, dt);
  a.side = damp(a.side, slide * SIDE, 1.8, dt);
  a.turn = damp(a.turn, turn * TURN * (1 - 0.35 * smoothstep(20, FAST, a.ahead)), 6, dt);
  a.yaw -= a.turn * dt;

  // Straight up and down. Near the ground it sinks slower and slower, so any landing is a soft one.
  let climb = i.aimY * CLIMB;
  if (climb < 0) climb = Math.max(climb, -Math.max(1.5, high * 0.8));
  const sin = Math.sin(a.yaw), cos = Math.cos(a.yaw);
  if (g.rules.groundAssist && a.ahead > 12) for (const t of [0.8, 1.7]) {
    const rise = g.world.height(s.pos.x - sin * a.ahead * t, s.pos.z - cos * a.ahead * t) + stand + 7 - (s.pos.y + a.up * t * 0.5);
    if (rise > 0) climb = Math.max(climb, Math.min(26, rise / t * 1.3));
  }
  a.up = damp(a.up, climb, climb > a.up ? 2.6 : 2, dt);

  s.vel.set(-sin * a.ahead + cos * a.side, a.up, -cos * a.ahead - sin * a.side);
  next.copy(s.pos).addScaledVector(s.vel, dt).addScaledVector(g.rules.wind, dt);
  const under = g.world.height(next.x, next.z) + stand;
  if (next.y <= under) {
    const hard = Math.max(Math.hypot(a.ahead, a.side) - 26, -a.up * 1.5 - 14);
    if (hard > 0) bump(g, s, a, 20 + hard * 2.2);
    if (!s.alive) return;
    next.y = under; a.up = Math.max(0, a.up); a.ahead = damp(a.ahead, 0, 3.5, dt); a.side = damp(a.side, 0, 3.5, dt);
    if (Math.abs(a.ahead) < 2.5 && Math.abs(a.side) < 2.5 && climb <= 0.5) { s.onDeck = true; a.up = 0; if (s === g.me) { g.fx.shake(0.25); g.sound.play('jet.gear'); } }
  }
  const hit = g.world.sweep(s.pos, next, 3);
  if (hit && hit.what !== 'ground' && hit.what !== 'water') {
    const speed = Math.max(0, -push.copy(s.vel).dot(hit.normal));
    if (hit.what === 'tree') g.boom({ kind: 'clip', x: hit.pos.x, y: hit.pos.y, z: hit.pos.z, radius: 5, dig: 0, power: 1, by: s.id });
    if (hit.normal.y > 0.7 && speed < 8) { a.up = Math.max(0, a.up); next.y = Math.max(next.y, s.pos.y); }
    else if (hit.what !== 'tree') {
      // Leaning on a wall is a bump, flying into one is not.
      if (speed > 7) bump(g, s, a, (speed - 5) * 3.2);
      if (!s.alive) return;
      next.copy(s.pos).addScaledVector(hit.normal, 0.25);
      a.ahead *= -0.15; a.side *= -0.15; a.up = Math.max(a.up, 1);
    } else bump(g, s, a, 6);
    if (!s.alive) return;
  }
  s.pos.copy(next);
  const flat = Math.hypot(a.ahead, a.side);
  s.speed = Math.max(flat, 0.01);
  a.nose = damp(a.nose, clamp(-(a.ahead / FAST) * 0.2 - ((a.ahead - was) / dt) * 0.011, -0.42, 0.34), 3.2, dt);
  a.lean = damp(a.lean, clamp(-a.turn * (0.1 + a.ahead / 170) - (a.side / SIDE) * 0.24, -0.7, 0.7), 4, dt);
  s.quat.copy(q.setFromEuler(e3.set(a.nose, a.yaw, a.lean, 'YXZ')));
  s.g = damp(s.g, 1 + Math.abs(a.turn * a.ahead) / 40, 5, dt);
}

function bump(g: Game, s: JetState, a: Air, dmg: number) {
  if (a.hurt > 0 || s.safe > 0) return;
  a.hurt = 0.6;
  if (s === g.me) { g.fx.shake(Math.min(1, dmg / 40)); g.sound.play('hit.me'); }
  s.hull = Math.max(0, s.hull - dmg);
  if (s.hull > 0) return;
  s.alive = false;
  const pos = s.pos.toArray();
  g.boom({ kind: 'blast', x: s.pos.x, y: s.pos.y, z: s.pos.z, radius: 9, dig: 0.5, power: 2, by: s.id });
  g.bus.emit({ t: 'hit', target: s.id, by: s.id, dmg: 999, pos, weapon: 'crash' });
  g.bus.emit({ t: 'down', target: s.id, by: s.id, weapon: 'crash', dist: 0, pos, streak: 0 });
}

/** Stick input that takes it to a point. `land` sets it down there. Returns metres left to go, on the flat. */
export function steerHeli(g: Game, s: JetState, to: { x: number; y: number; z: number }, out: Input, top = CRUISE, land = false): number {
  const a = airOf(s), dx = to.x - s.pos.x, dz = to.z - s.pos.z, far = Math.hypot(dx, dz);
  const sin = Math.sin(a.yaw), cos = Math.cos(a.yaw), ahead = -dx * sin - dz * cos, right = dx * cos - dz * sin;
  out.stick = false; out.fire = out.gun = out.use = out.swap = out.flare = false; out.boost = false;
  let fwd = 0;
  if (far > 14) {
    out.aimX = clamp(Math.atan2(right, ahead) * 1.8, -1, 1); out.roll = 0;
    fwd = Math.min(top, far * 0.42) * clamp(ahead / far, 0, 1) ** 2;
  } else { out.aimX = 0; out.roll = clamp((right * 0.9) / SIDE - (a.side / SIDE) * 0.25, -1, 1); fwd = clamp(ahead * 0.8, -BACK, 12); }
  out.throttle = fwd >= 0 ? Math.min(1, fwd / CRUISE) : fwd / BACK;
  if (out.throttle === REST) out.throttle = 0.51;
  if (fwd < a.ahead - 9) out.throttle = -0.4;
  let up = to.y;
  if (land && far < 2.5) up = -1e3;
  else for (const t of [1, 2.5, 4]) up = Math.max(up, g.world.height(s.pos.x + s.vel.x * t, s.pos.z + s.vel.z * t) + (far < 60 ? 9 : 18));
  out.aimY = clamp((up - s.pos.y) * 0.16 - a.up * 0.03, -1, 1);
  return far;
}
