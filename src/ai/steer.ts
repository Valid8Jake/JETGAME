/** Turns "point the nose there, at this speed" into the same stick and throttle a player has. */
import type { Game, Input, JetState } from '@/contracts';
import { clamp, forwardOf, rightOf, upOf, Vector3 } from '@/core/math';
import { DEG } from '@/core/units';
import { SPECS } from '@/flight';

const f = new Vector3(), r = new Vector3(), u = new Vector3(), side = new Vector3(), rise = new Vector3();
const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const best = { pull: 0, yaw: 0, cost: 0 };
/**
 * Best pull and rudder at a given bank to move the nose `h` right and `v` up. Pulling moves it along
 * the canopy, (sin, cos) of the bank; full rudder moves it (yh, yv). Both are limited to 1, so try
 * the inside of the box and then its edges.
 */
function solve(h: number, v: number, sin: number, cos: number, yh: number, yv: number) {
  best.cost = Infinity;
  const test = (pull: number, yaw: number) => {
    pull = clamp(pull, -1, 1); yaw = clamp(yaw, -1, 1);
    const cost = (h - pull * sin - yaw * yh) ** 2 + (v - pull * cos - yaw * yv) ** 2 + 0.004 * (pull * pull + yaw * yaw);
    if (cost < best.cost) { best.cost = cost; best.pull = pull; best.yaw = yaw; }
  };
  const det = sin * yv - cos * yh, yy = yh * yh + yv * yv || 1e-6;
  if (Math.abs(det) > 0.05) test((h * yv - v * yh) / det, (sin * v - cos * h) / det);
  for (const pull of [1, -1, 0]) test(pull, ((h - pull * sin) * yh + (v - pull * cos) * yv) / yy);
  for (const yaw of [-1, 1]) test((h - yaw * yh) * sin + (v - yaw * yv) * cos, yaw);
}
/** solve() at bank `b`, the way the flight model does it: rudder turns along the horizon, or along the wings when steep. */
function solveAt(h: number, v: number, b: number, level: number) {
  const sin = Math.sin(b), cos = Math.cos(b);
  if (level < 0.436) return solve(h, v, sin, cos, cos, -sin);
  // Inverted, the rudder is swapped over so that right stays right.
  solve(h, v, sin, cos, (level / Math.max(0.5, level)) * (cos * level < -0.2 ? -1 : 1), 0);
}

/**
 * Point the nose along `dir`. `bank` forces a bank angle (radians, + right), for gates on their side
 * and inverted flight; leave it out and the jet banks into its turns by itself.
 */
export function steer(me: JetState, dir: Vector3, out: Input, bank?: number, gain = 4.2): void {
  const T = SPECS[me.loadout.jet].turn * DEG;
  forwardOf(me.quat, f); rightOf(me.quat, r); upOf(me.quat, u);
  side.set(-f.z, 0, f.x);
  const level = side.length();
  if (level < 1e-3) side.copy(r); else side.divideScalar(level);
  rise.crossVectors(side, f);
  const angle = Math.acos(clamp(dir.dot(f), -1, 1));
  let h = dir.dot(side), v = dir.dot(rise);
  const len = Math.hypot(h, v);
  if (len < 1e-4 && angle > 1) { h = 1; v = 0; } else { h /= len || 1; v /= len || 1; }
  const want = Math.min(2, (angle * gain) / T);
  h *= want; v *= want;
  const now = Math.atan2(-r.dot(rise), u.dot(rise));
  let goal = bank;
  if (goal === undefined) {
    let low = Infinity;
    goal = 0;
    for (let k = -14; k <= 14; k++) {
      const b = (k * Math.PI) / 16;
      solveAt(h, v, b, level);
      // Prefer a bank that suits the turn, and one that is close to where the wings are.
      const cost = best.cost + 0.05 * Math.abs(b - clamp(h, -1, 1) * 1.1) + 0.02 * Math.abs(wrap(b - now));
      if (cost < low) { low = cost; goal = b; }
    }
  }
  solveAt(h, v, now, level);
  out.aimX = best.yaw; out.aimY = best.pull;
  const roll = clamp((wrap(goal - now) * 4.5) / (200 * DEG), -1, 1);
  // Under 0.05 the jet starts to level itself, so stay just above.
  out.roll = Math.abs(roll) < 0.055 ? (roll < 0 ? -0.055 : 0.055) : roll;
}

/** Throttle, brake and boost for a speed. */
export function holdSpeed(g: Game, me: JetState, want: number, out: Input, mayBoost = true): void {
  const c = SPECS[me.loadout.jet].cruise, off = want - me.speed;
  out.boost = mayBoost && me.boost > 0 && want > c * 1.04 && off > 4;
  if (off > 6) out.throttle = 1;
  // Full brake with full pull is the cobra, so stop just short: nobody should do one by accident.
  else if (off < -6 && g.rules.brake) out.throttle = -clamp(0.15 - off / 40, 0, 0.89);
  else {
    const s = want / c;
    out.throttle = s > 0.6 ? clamp((s - 0.6) / 0.4, 0.01, 1) : s > 0.55 || !g.rules.brake ? 0 : -clamp((0.55 - s) / 0.2, 0, 0.89);
  }
}

const p = new Vector3(), q = new Vector3(), way = new Vector3(), nose = new Vector3(), aim = new Vector3();
/** Turn unit vector `a` toward unit vector `b` by at most `most` radians. */
export function turnTo(a: Vector3, b: Vector3, most: number): void {
  const d = clamp(a.dot(b), -1, 1), angle = Math.acos(d);
  if (angle <= most) { a.copy(b); return; }
  side.copy(b).addScaledVector(a, -d);
  if (side.lengthSq() < 1e-8) side.set(-a.z, 0.01, a.x);
  side.normalize();
  a.multiplyScalar(Math.cos(most)).addScaledVector(side, Math.sin(most)).normalize();
}
/**
 * Fly on in the head for `seconds` and say how long it goes well. `pick` gives the wanted nose
 * direction at each point. Looks only at what is in front of the jet, as a player does.
 */
export function foresee(g: Game, me: JetState, seconds: number, pick: (at: Vector3, out: Vector3) => void, room = 6): number {
  const spec = SPECS[me.loadout.jet], dt = 0.1;
  p.copy(me.pos); forwardOf(me.quat, nose); way.copy(me.vel).normalize();
  if (way.lengthSq() < 0.5) way.copy(nose);
  for (let t = 0; t < seconds; t += dt) {
    pick(p, aim);
    // The first moment goes on rolling the wings over.
    turnTo(nose, aim, spec.turn * DEG * dt * (t < 0.15 ? 0.5 : 1.25));
    way.lerp(nose, 1 - Math.exp(-spec.grip * dt)).normalize();
    q.copy(p).addScaledVector(way, Math.max(40, me.speed) * dt).addScaledVector(g.rules.wind, dt);
    const hit = g.world.sweep(p, q, t < 0.2 ? 3 : room);
    if (hit) return t + (hit.dist / Math.max(1, p.distanceTo(q))) * dt;
    p.copy(q);
  }
  return seconds;
}

/** Ways round something: how far right and up to swing, radians. Up first, it nearly always works. */
const WAYS: [number, number][] = [[0, 0.2], [0, 0.45], [-0.35, 0.1], [0.35, 0.1], [0, 0.8], [-0.7, 0.3], [0.7, 0.3], [0, 1.25], [-1.2, 0.35], [1.2, 0.35], [-0.35, -0.12], [0.35, -0.12], [-1.7, 0.7], [1.7, 0.7]];
export interface Dodge { until: number; h: number; v: number; next: number; danger: boolean }
export const newDodge = (): Dodge => ({ until: 0, h: 0, v: 0, next: 0, danger: false });
export function swing(d: Vector3, h: number, v: number): void {
  const yaw = Math.atan2(d.x, -d.z) + h, pitch = clamp(Math.asin(clamp(d.y, -1, 1)) + v, -1.45, 1.45), c = Math.cos(pitch);
  d.set(Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c);
}
/**
 * The "avoid ground" state, shared by everything a bot does. Looks along the way it means to go 15
 * times a second and, if that ends badly, takes the smallest swing that does not.
 */
export function avoid(g: Game, me: JetState, d: Dodge, pick: (at: Vector3, out: Vector3) => void, ahead = 1.5): boolean {
  if (g.time >= d.next) {
    d.next = g.time + 1 / 15;
    const free = foresee(g, me, ahead, pick);
    if (free >= ahead) { if (g.time >= d.until) d.danger = false; }
    else {
      let top = free + 0.12, h = 0, v = 0;
      for (const [a, b] of WAYS) {
        const t = foresee(g, me, ahead, (at, out) => { pick(at, out); swing(out, a, b); });
        if (t > top + 0.05) { top = t; h = a; v = b; if (t >= ahead) break; }
      }
      d.h = h; d.v = v; d.danger = true; d.until = g.time + 0.12;
    }
  }
  return d.danger;
}
