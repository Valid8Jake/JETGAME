/** A flown line, kept small: five times a second, x y z in tenths of a metre and bank in hundredths of a radian. */
import { Matrix4, Quaternion, Vector3 } from 'three';
import type { JetState } from '@/contracts';
import { rightOf, upOf } from '@/core/math';

export const GHOST_STEP = 0.2;
export const bankOf = (q: Quaternion) => Math.atan2(-rightOf(q, r).y, upOf(q, u).y);

export class Recorder {
  readonly data: number[] = [];
  /** `t` is the clock without penalties. */
  add(t: number, me: Pick<JetState, 'pos' | 'quat'>) {
    while (this.data.length / 4 <= t / GHOST_STEP + 1e-6) this.data.push(Math.round(me.pos.x * 10), Math.round(me.pos.y * 10), Math.round(me.pos.z * 10), Math.round(bankOf(me.quat) * 100));
  }
}

const get = (d: number[], i: number, out: Vector3) => { const k = Math.max(0, Math.min(d.length / 4 - 1, i)) * 4; return out.set(d[k] / 10, d[k + 1] / 10, d[k + 2] / 10); };
/** Where the ghost is at `t`, on a smooth curve through its points. False once it has finished. */
export function ghostAt(data: number[], t: number, pos: Vector3, quat: Quaternion): boolean {
  const n = data.length / 4, f = t / GHOST_STEP, i = Math.floor(f), k = f - i;
  if (n < 4 || i < 0 || i >= n - 1) return false;
  get(data, i - 1, a); get(data, i, b); get(data, i + 1, c); get(data, i + 2, d);
  const k2 = k * k, k3 = k2 * k;
  const mix = (o: Vector3, w: [number, number, number, number]) => o.set(0, 0, 0).addScaledVector(a, w[0]).addScaledVector(b, w[1]).addScaledVector(c, w[2]).addScaledVector(d, w[3]);
  mix(pos, [(-k + 2 * k2 - k3) / 2, (2 - 5 * k2 + 3 * k3) / 2, (k + 4 * k2 - 3 * k3) / 2, (k3 - k2) / 2]);
  mix(way, [(-1 + 4 * k - 3 * k2) / 2, (-10 * k + 9 * k2) / 2, (1 + 8 * k - 9 * k2) / 2, (3 * k2 - 2 * k) / 2]);
  if (way.lengthSq() < 1e-6) way.set(0, 0, -1);
  const b0 = data[i * 4 + 3] / 100, b1 = data[Math.min(n - 1, i + 1) * 4 + 3] / 100, turn = Math.atan2(Math.sin(b1 - b0), Math.cos(b1 - b0));
  quat.setFromRotationMatrix(m.lookAt(ZERO, way, UP)).multiply(roll.setFromAxisAngle(Z, -(b0 + turn * k)));
  return true;
}
const a = new Vector3(), b = new Vector3(), c = new Vector3(), d = new Vector3(), way = new Vector3(), r = new Vector3(), u = new Vector3(), m = new Matrix4(), roll = new Quaternion();
const ZERO = new Vector3(), UP = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
