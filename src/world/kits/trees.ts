import { BufferAttribute, BufferGeometry, ConeGeometry, CylinderGeometry, IcosahedronGeometry } from 'three';
import type { TreeKind } from '@/contracts';
import { hash2 } from '@/core/noise';
/** Paints a geometry's vertices, so instance colour can tint leaves and leave the trunk dark. */
function paint(g: BufferGeometry, f: (y: number) => number, trunk = false) {
  const p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const v = f(p.getY(i)); c.set(trunk ? [v * 0.45, v * 0.34, v * 0.42] : [v, v, v], i * 3); }
  g.setAttribute('color', new BufferAttribute(c, 3));
  return g;
}
export function merge(list: BufferGeometry[]): BufferGeometry {
  const parts = list.map((g) => (g.index ? g.toNonIndexed() : g)), out = new BufferGeometry();
  for (const k of ['position', 'normal', 'color']) {
    const n = parts.reduce((s, g) => s + g.attributes[k].array.length, 0), a = new Float32Array(n);
    let o = 0;
    for (const g of parts) { a.set(g.attributes[k].array as Float32Array, o); o += g.attributes[k].array.length; }
    out.setAttribute(k, new BufferAttribute(a, 3));
  }
  return out;
}
/** Round crown made of a few lumps, 1 m tall. Scaled by the tree's height. */
function round(detail: number, lumps: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  if (detail) parts.push(paint(new CylinderGeometry(0.03, 0.05, 0.4, 5).translate(0, 0.2, 0), () => 1, true));
  for (let i = 0; i < lumps; i++) {
    const a = (i / Math.max(1, lumps - 1)) * 6.283, r = i ? 0.2 : 0, s = i ? 0.24 + 0.05 * hash2(i, 1) : 0.36;
    const g = new IcosahedronGeometry(s, detail), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) p.setY(k, p.getY(k) * 0.92);
    // Smooth round normals: the light then falls in clean toon steps.
    const n = new Float32Array(p.count * 3);
    for (let k = 0; k < p.count; k++) { const l = Math.hypot(p.getX(k), p.getY(k), p.getZ(k)); n.set([p.getX(k) / l, p.getY(k) / l, p.getZ(k) / l], k * 3); }
    g.setAttribute('normal', new BufferAttribute(n, 3));
    g.translate(Math.cos(a) * r, i ? 0.5 + 0.12 * hash2(i, 2) : 0.62, Math.sin(a) * r);
    parts.push(paint(g, (y) => 0.86 + 0.2 * y));
  }
  return merge(parts);
}
function pine(sides: number, tiers: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  if (tiers > 1) parts.push(paint(new CylinderGeometry(0.02, 0.035, 0.24, 5).translate(0, 0.12, 0), () => 1, true));
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers, w = 0.24 * (1 - t * 0.62), ht = tiers === 1 ? 0.9 : 0.42;
    parts.push(paint(new ConeGeometry(w, ht, sides).translate(0, 0.12 + t * 0.62 + ht / 2, 0), (y) => 0.75 + 0.35 * y));
  }
  return merge(parts);
}
const withFar = (g: BufferGeometry, far: BufferGeometry) => { g.userData.far = far; return g; };
export const roundTree = (id: string, colors: string[], height: [number, number]): TreeKind => ({ id, colors, height, crown: 0.44, geometry: () => withFar(round(1, 4), round(0, 1)) });
export const pineTree = (id: string, colors: string[], height: [number, number]): TreeKind => ({ id, colors, height, crown: 0.25, geometry: () => withFar(pine(7, 3), pine(5, 1)) });
/** Low scrub or cactus-sized bush. */
export const bush = (id: string, colors: string[], height: [number, number]): TreeKind => ({ id, colors, height, crown: 0.5, geometry: () => { const g = round(0, 3).translate(0, -0.3, 0); return withFar(g, round(0, 1).translate(0, -0.3, 0)); } });
