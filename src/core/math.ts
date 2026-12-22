import { Quaternion, Vector3 } from 'three';
export { Quaternion, Vector3 };
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent approach: moves `a` toward `b` with time constant 1/rate. */
export const damp = (a: number, b: number, rate: number, dt: number) => lerp(a, b, 1 - Math.exp(-rate * dt));
export const forwardOf = (q: Quaternion, out = new Vector3()) => out.set(0, 0, -1).applyQuaternion(q);
export const upOf = (q: Quaternion, out = new Vector3()) => out.set(0, 1, 0).applyQuaternion(q);
export const rightOf = (q: Quaternion, out = new Vector3()) => out.set(1, 0, 0).applyQuaternion(q);
/** Orientation whose nose (-Z) points along `dir` with wings level. */
export function lookQuat(dir: Vector3, up = new Vector3(0, 1, 0)): Quaternion {
  const z = dir.clone().normalize().negate();
  let x = up.clone().cross(z);
  if (x.lengthSq() < 1e-8) x = new Vector3(1, 0, 0).cross(z);
  x.normalize();
  const y = z.clone().cross(x);
  const m = [x, y, z];
  const tr = m[0].x + m[1].y + m[2].z;
  const q = new Quaternion();
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    q.set((y.z - z.y) * s, (z.x - x.z) * s, (x.y - y.x) * s, 0.25 / s);
  } else if (x.x > y.y && x.x > z.z) {
    const s = 2 * Math.sqrt(1 + x.x - y.y - z.z);
    q.set(0.25 * s, (y.x + x.y) / s, (z.x + x.z) / s, (y.z - z.y) / s);
  } else if (y.y > z.z) {
    const s = 2 * Math.sqrt(1 + y.y - x.x - z.z);
    q.set((y.x + x.y) / s, 0.25 * s, (z.y + y.z) / s, (z.x - x.z) / s);
  } else {
    const s = 2 * Math.sqrt(1 + z.z - x.x - y.y);
    q.set((z.x + x.z) / s, (z.y + y.z) / s, 0.25 * s, (x.y - y.x) / s);
  }
  return q.normalize();
}
/** Distance from point p to segment ab. */
export function segDist(p: Vector3, a: Vector3, b: Vector3): number {
  const ab = b.clone().sub(a);
  const t = clamp(p.clone().sub(a).dot(ab) / Math.max(1e-9, ab.lengthSq()), 0, 1);
  return a.clone().addScaledVector(ab, t).distanceTo(p);
}
