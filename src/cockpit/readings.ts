import { Quaternion, Vector3 } from 'three';
import type { JetState } from '@/contracts';
import { clamp } from '@/core/math';
/** What the instruments show, worked out from the jet. No drawing here, so it can be tested. */

/** Dial needle: radians clockwise from straight up, sweeping 270 degrees from lower left to lower right. */
export const needle = (v: number, min: number, max: number) => (clamp((v - min) / (max - min), 0, 1) * 270 - 135) * (Math.PI / 180);

/** Engine speed 0..1 the bars ease toward. */
export const rpmFor = (s: Pick<JetState, 'input' | 'boost' | 'cobra'>) =>
  s.input.boost && s.boost > 0 && s.cobra === 0 ? 1 : s.input.throttle > 0 ? 0.6 + 0.3 * s.input.throttle : s.input.throttle < 0 ? 0.5 + 0.15 * s.input.throttle : 0.5;

const v = new Vector3(), q = new Quaternion();
/** Radar contact: bearing from the nose, + is right, and distance along the ground in metres. */
export function contact(pos: Vector3, quat: Quaternion, at: Vector3): { bearing: number; range: number } {
  v.set(0, 0, -1).applyQuaternion(quat);
  const nose = Math.atan2(v.x, -v.z), dx = at.x - pos.x, dz = at.z - pos.z;
  let b = Math.atan2(dx, -dz) - nose;
  b = Math.atan2(Math.sin(b), Math.cos(b));
  return { bearing: b, range: Math.hypot(dx, dz) };
}
/** Compass heading in radians, 0 = north (-Z), clockwise. */
export function heading(quat: Quaternion): number { v.set(0, 0, -1).applyQuaternion(quat); return Math.atan2(v.x, -v.z); }

/** Where something behind shows in a mirror, or null. x -1..1 with right on the right, y -1..1 up, before the mirror's own shape. `turn` swings the mirror outward. */
export function inMirror(pos: Vector3, quat: Quaternion, at: Vector3, turn: number, spread: number): { x: number; y: number; dist: number } | null {
  v.copy(at).sub(pos).applyQuaternion(q.copy(quat).invert());
  const c = Math.cos(turn), s = Math.sin(turn), x = v.x * c - v.z * s, z = v.x * s + v.z * c;
  if (z < 1) return null;
  return { x: x / (z * spread), y: v.y / (z * spread), dist: v.length() };
}
/** The line of the horizon in a view: up direction on screen (x, y) and how far the horizon sits from the middle along it, in the same units as `spread`. */
export function horizon(quat: Quaternion, back: boolean, turn: number, spread: number): { nx: number; ny: number; off: number } {
  const c = Math.cos(turn), s = Math.sin(turn), k = back ? 1 : -1;
  const right = v.set(c, 0, -s * k).applyQuaternion(quat).y, up = v.set(0, 1, 0).applyQuaternion(quat).y, ahead = v.set(s * k, 0, c).multiplyScalar(k).applyQuaternion(quat).y;
  const n = Math.max(1e-4, Math.hypot(right, up));
  return { nx: right / n, ny: up / n, off: -ahead / (n * spread) };
}
