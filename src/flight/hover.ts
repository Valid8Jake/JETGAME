import { Quaternion, Vector3 } from 'three';
import type { Game, Input, JetState } from '@/contracts';
import { clamp, damp, forwardOf } from '@/core/math';
import { DEG } from '@/core/units';
/**
 * How a helicopter behaves off the gas and nearly stopped: it levels, up and down on the stick climb and sink, and it sits down on
 * any flat ground or roof. Give it gas or pull up to leave. Touching things this slowly never hurts.
 */
const SLOW = 15, CLIMB = 9, SINK = 6, /** Seconds straight up on take-off, and the most it will add while something stands in the way ahead. */ LIFT = 1.4, WAIT = 5;
/** Origin above the wheels. The same as standHeight('uh60'), checked by a test. */
export const HELI_STAND = 1.85;
interface Memory { landed: boolean; lift: number; waited: number; vy: number; yaw: number }
const memory = new WeakMap<JetState, Memory>();
const a = new Vector3(), b = new Vector3(), flat = new Vector3(), want = new Quaternion(), turn = new Quaternion(), UP = new Vector3(0, 1, 0), AHEAD = new Vector3(0, 0, -1);
export const isLanded = (s: JetState) => !!memory.get(s)?.landed;
/** A new life starts in the air. */
export const forgetHover = (s: JetState) => { memory.delete(s); };
/** Moves the helicopter for one tick and returns true, or returns false when it is flying normally. */
export function hover(g: Game, s: JetState, i: Input, rate: number, dt: number): boolean {
  let m = memory.get(s);
  const gas = i.throttle > 0.05 || i.boost, lifting = !!m && m.lift > 0;
  if (!m?.landed && !lifting && (gas || s.speed > SLOW)) { if (m) memory.delete(s); return false; }
  if (!m) memory.set(s, (m = { landed: false, lift: 0, waited: 0, vy: s.vel.y, yaw: 0 }));

  forwardOf(s.quat, flat).setY(0);
  if (flat.lengthSq() < 1e-6) flat.copy(AHEAD); flat.normalize();
  if (m.landed) {
    // The floor can be blown away from under it.
    const floor = g.world.sweep(a.copy(s.pos), b.copy(s.pos).addScaledVector(UP, -HELI_STAND - 0.6), 0.2);
    if (!floor) m.landed = false;
    else if (gas || i.aimY > 0.3) { m.landed = false; m.lift = LIFT; m.waited = 0; }
    else { s.speed = 0; s.vel.set(0, 0, 0); s.g = 1; s.quat.slerp(want.setFromUnitVectors(AHEAD, flat), 1 - Math.exp(-6 * dt)).normalize(); return true; }
  }
  if (m.lift > 0) {
    m.lift = Math.max(0, m.lift - dt);
    if (m.lift === 0 && m.waited < WAIT && g.world.sweep(s.pos, b.copy(s.pos).addScaledVector(flat, 60), 3.5)) { m.lift = 0.2; m.waited += 0.2; }
  }
  const up = m.lift > 0 ? CLIMB * 0.8 : i.aimY > 0 ? i.aimY * CLIMB : i.aimY * SINK;
  m.vy = damp(m.vy, Math.abs(up) < 0.3 ? 0 : up, 3, dt);
  m.yaw = damp(m.yaw, -clamp(i.aimX + (i.stick ? i.roll : 0), -1, 1) * rate * DEG * 0.6, 6, dt);
  // Turn the whole aircraft, then level it, so levelling never eats the turn.
  turn.setFromAxisAngle(UP, m.yaw * dt); flat.applyQuaternion(turn); s.quat.premultiply(turn);
  s.quat.slerp(want.setFromUnitVectors(AHEAD, flat), 1 - Math.exp(-3 * dt)).normalize();
  if (m.lift > 0) s.speed = damp(s.speed, 0, 2, dt);
  s.vel.copy(flat).multiplyScalar(s.speed).setY(m.vy);
  s.g = damp(s.g, 1, 6, dt);

  b.copy(s.pos).addScaledVector(s.vel, dt).addScaledVector(g.rules.wind, dt);
  const hit = g.world.sweep(s.pos, b, HELI_STAND);
  if (!hit) { s.pos.copy(b); return true; }
  if (m.vy <= 0 && hit.normal.y > 0.85 && (hit.what === 'ground' || hit.what === 'block')) {
    s.pos.y = Math.max(s.pos.y - 0.05, hit.pos.y + HELI_STAND); m.landed = true; m.vy = 0; s.speed = 0; s.vel.set(0, 0, 0);
    return true;
  }
  // Anything else at walking pace: stop, and drift clear.
  s.pos.addScaledVector(hit.normal, 2 * dt); s.speed *= 0.8; m.vy = Math.max(0, m.vy);
  return true;
}
