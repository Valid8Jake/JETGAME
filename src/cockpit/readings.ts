import { Vector3, type Quaternion } from 'three';
import type { JetState } from '@/contracts';
import { clamp } from '@/core/math';
/** What the instruments show, worked out from the jet. No drawing here, so it can be tested. */

/** Dial needle: radians clockwise from straight up, sweeping 270 degrees from lower left to lower right. */
export const needle = (v: number, min: number, max: number) => (clamp((v - min) / (max - min), 0, 1) * 270 - 135) * (Math.PI / 180);

/** Engine speed 0..1 the bars ease toward. */
export const rpmFor = (s: Pick<JetState, 'input' | 'boost' | 'cobra'>) =>
  s.input.boost && s.boost > 0 && s.cobra === 0 ? 1 : s.input.throttle > 0 ? 0.6 + 0.3 * s.input.throttle : s.input.throttle < 0 ? 0.5 + 0.15 * s.input.throttle : 0.5;

const v = new Vector3();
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

/** The line of the horizon in a view: up direction on screen (x, y) and how far the horizon sits from the middle along it, in the same units as `spread`. */
export function horizon(quat: Quaternion, spread: number): { nx: number; ny: number; off: number } {
  const right = v.set(1, 0, 0).applyQuaternion(quat).y, up = v.set(0, 1, 0).applyQuaternion(quat).y, ahead = v.set(0, 0, -1).applyQuaternion(quat).y;
  const n = Math.max(1e-4, Math.hypot(right, up));
  return { nx: right / n, ny: up / n, off: -ahead / (n * spread) };
}
