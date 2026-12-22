/** Turns 20 position updates a second, arriving unevenly, into smooth flight. */
import { Quaternion, Vector3 } from 'three';
import { clamp } from '@/core/math';

/** How far in the past the other jet is shown, seconds. */
export const BEHIND = 0.1;
/** How long to follow a curve past the last update. After that the jet coasts straight. */
export const AHEAD = 0.25;

/** Follows the other machine's clock from the updates that arrive soonest, so late ones do not shake it. */
export class Clock {
  private seen: number[] = [];
  private play = NaN;
  arrive(theirs: number, mine: number) {
    this.seen.push(theirs - mine);
    if (this.seen.length > 40) this.seen.shift();
  }
  /** How far their clock is ahead of ours, or 0 before the first update. */
  get lead(): number { return this.seen.length ? Math.max(...this.seen) : 0; }
  /** Our own clock was moved by `d`. */
  shift(d: number) { this.seen = this.seen.map((x) => x - d); }
  /** Their time to show now. Runs up to 10% fast or slow to catch up, and jumps only after a long gap. */
  advance(mine: number, dt: number): number {
    if (!this.seen.length) return NaN;
    const want = Math.max(...this.seen) + mine - BEHIND, off = want - (this.play + dt);
    if (!(Math.abs(off) < 0.5)) { this.play = want; if (this.seen.length > 1) this.seen = this.seen.slice(-1); }
    else this.play += dt * (1 + clamp(off * 2, -0.1, 0.1));
    return this.play;
  }
}

export interface Sample { t: number; life: number; pos: Vector3; quat: Quaternion; vel: Vector3 }
const v = new Vector3(), p0 = new Vector3(), q0 = new Quaternion(), p1 = new Vector3(), q1 = new Quaternion(), IDENTITY = new Quaternion();

/** One remote jet's recent updates. */
export class Track<S extends Sample = Sample> {
  private list: S[] = [];
  private at = NaN;
  private slip = new Vector3();
  private twist = new Quaternion();
  get newest(): S | undefined { return this.list[this.list.length - 1]; }
  clear() { this.list.length = 0; this.slip.set(0, 0, 0); this.twist.identity(); this.at = NaN; }
  push(s: S) {
    const last = this.newest;
    if (last && s.t <= last.t && s.life === last.life) return;
    if (last && s.life < last.life) return;
    // A new life starts somewhere else: never glide there.
    if (last && s.life !== last.life) this.clear();
    // If we had guessed past the last update, ease from the guess to the truth.
    const guessed = last && s.life === last.life && this.at > last.t;
    if (guessed) this.path(this.at, p0, q0);
    this.list.push(s);
    if (this.list.length > 40) this.list.shift();
    if (guessed) {
      this.path(this.at, p1, q1);
      this.slip.add(p0.sub(p1));
      this.twist.multiply(q0.multiply(q1.invert())).normalize();
      if (this.slip.length() > 80) { this.slip.set(0, 0, 0); this.twist.identity(); }
    }
  }
  /** Writes the pose at `t` and returns the update it came from, for hull, ammo and so on. */
  read(t: number, dt: number, pos: Vector3, quat: Quaternion, vel: Vector3): S | null {
    if (!this.list.length) return null;
    this.at = t;
    const s = this.path(t, pos, quat, vel), k = 1 - Math.exp(-9 * dt);
    this.slip.multiplyScalar(1 - k); this.twist.slerp(IDENTITY, k);
    pos.add(this.slip); quat.premultiply(this.twist).normalize();
    return s;
  }
  private path(t: number, pos: Vector3, quat: Quaternion, vel?: Vector3): S {
    const l = this.list;
    let i = l.length - 1;
    while (i > 0 && l[i].t > t) i--;
    const a = l[i], b = l[i + 1];
    if (b && t >= a.t) {
      // Curve through both points that also matches both velocities.
      const T = b.t - a.t, k = (t - a.t) / T, k2 = k * k, k3 = k2 * k;
      pos.copy(a.pos).multiplyScalar(2 * k3 - 3 * k2 + 1).addScaledVector(a.vel, (k3 - 2 * k2 + k) * T).addScaledVector(b.pos, 3 * k2 - 2 * k3).addScaledVector(b.vel, (k3 - k2) * T);
      quat.slerpQuaternions(a.quat, b.quat, k);
      vel?.lerpVectors(a.vel, b.vel, k);
      return a;
    }
    const over = Math.max(0, t - a.t), c = l[i - 1], curve = Math.min(over, AHEAD);
    pos.copy(a.pos).addScaledVector(a.vel, over); quat.copy(a.quat); vel?.copy(a.vel);
    if (c && over > 0) {
      const T = a.t - c.t;
      v.copy(a.vel).sub(c.vel).divideScalar(T);
      pos.addScaledVector(v, curve * (over - curve / 2));
      vel?.addScaledVector(v, curve);
      const turn = q1.copy(a.quat).multiply(q0.copy(c.quat).invert());
      if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
      const half = Math.acos(Math.min(1, turn.w)), sin = Math.sin(half);
      if (sin > 1e-5) { const g = half * (curve / T), m = Math.sin(g) / sin; quat.premultiply(turn.set(turn.x * m, turn.y * m, turn.z * m, Math.cos(g))); }
    }
    return a;
  }
}
