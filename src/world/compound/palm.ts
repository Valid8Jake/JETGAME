import { BufferAttribute, BufferGeometry, ConeGeometry, CylinderGeometry } from 'three';
import type { TreeKind } from '@/contracts';
import { merge } from '../kits/trees';
const paint = (g: BufferGeometry, r: number, gr: number, b: number) => { const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set([r, gr, b], i * 3); g.setAttribute('color', new BufferAttribute(c, 3)); return g; };
/** Date palm, 1 m tall: a leaning ringed trunk and a crown of drooping fronds, each a folded strip. */
function shape(fronds: number, joints: number): BufferGeometry {
  const parts: BufferGeometry[] = [], n = joints;
  for (let i = 0; i < n; i++) parts.push(paint(new CylinderGeometry(0.021, 0.028, 0.84 / n, 5, 1, true).translate(0.05 * ((i + 0.5) / n) ** 2, (0.84 * (i + 0.5)) / n, 0), i % 2 ? 1 : 0.86, i % 2 ? 0.62 : 0.52, i % 2 ? 0.7 : 0.6));
  if (joints > 1) parts.push(paint(new ConeGeometry(0.06, 0.1, 5).rotateX(Math.PI).translate(0.05, 0.8, 0), 1.3, 0.75, 0.4));
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * 6.283 + (f % 2) * 0.2, up = f % 2 ? 0.17 : 0.07, len = f % 2 ? 0.3 : 0.36, c = Math.cos(a), s = Math.sin(a), steps = joints > 1 ? 4 : 2;
    const at = (t: number, w: number): number[] => { const r = len * t, y = 0.84 + up * Math.sin(t * 2.2) - 0.22 * t * t; return [0.05 + c * r - s * w, y - Math.abs(w) * 0.5, s * r + c * w]; };
    const wide = (t: number) => 0.055 * Math.sin(0.35 + t * 2.75);
    for (let i = 0; i < steps; i++) for (const k of [-1, 1]) {
      const t0 = i / steps, t1 = (i + 1) / steps, p = [at(t0, 0), at(t1, 0), at(t0, k * wide(t0)), at(t1, k * wide(t1))];
      // Both faces, so it is never see-through from below.
      for (const tri of [[0, 1, 2], [1, 3, 2], [0, 2, 1], [1, 2, 3]]) for (const v of tri) { pos.push(...p[v]); nor.push(c * 0.35, 0.93, s * 0.35); const l = 0.78 + 0.35 * t0 + (k > 0 ? 0.08 : 0); col.push(l, l, l); }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  return merge([...parts, g]);
}
export const palm = (id: string, colors: string[], height: [number, number]): TreeKind => ({ id, colors, height, crown: 0.24, geometry: () => { const g = shape(11, 6); g.userData.far = shape(6, 1); return g; } });
