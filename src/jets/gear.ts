import { Group, Mesh } from 'three';
import type { BufferGeometry, Material } from 'three';
import { DARK, GREY, Mould, STEEL, type Shape, type V3 } from './kit';
const FOLD = 700;
interface Leg { geo: BufferGeometry; at: V3; nose: boolean }
const cube = (m: Mould, x: number, y0: number, y1: number, z: number, w: number, d: number, col: V3, lean = 0) =>
  m.loft([{ z: z - d, y: (y0 + y1) / 2, w, up: (y1 - y0) / 2, down: (y1 - y0) / 2, box: 1, rake: lean }, { z: z + d, y: (y0 + y1) / 2, w, up: (y1 - y0) / 2, down: (y1 - y0) / 2, box: 1, rake: lean }], col, x, 8);
/** A round tyre lying across x. */
function tyre(m: Mould, x: number, y: number, r: number, w: number) {
  const N = 12, p = (i: number, k: number, s: number): V3 => [x + s * w, y + Math.sin((i / N) * Math.PI * 2) * k, Math.cos((i / N) * Math.PI * 2) * k];
  for (let i = 0; i < N; i++) {
    m.quad(p(i, r, -1), p(i, r, 1), p(i + 1, r, 1), p(i + 1, r, -1), DARK);
    for (const s of [1, -1]) { m.quad(p(i, r, s), p(i, r * 0.5, s), p(i + 1, r * 0.5, s), p(i + 1, r, s), DARK); m.tri(p(i, r * 0.5, s), [x + s * w, y, 0], p(i + 1, r * 0.5, s), GREY); }
  }
}
/** Three legs, modelled round their own hinge so they can fold. */
export function gearOf(shape: Shape): Leg[] {
  const stand = shape.stand ?? 2.3;
  return (shape.wheels ?? []).map((at) => {
    const nose = at[0] === 0, m = new Mould(), out = Math.sign(at[0]) * 0.34, r = nose ? 0.34 : 0.46, foot = -(stand + at[1]) + r;
    cube(m, out * 0.5, foot, 0.1, 0, 0.09, 0.09, STEEL); cube(m, out * 0.5, foot * 0.55, 0.1, 0.1, 0.13, 0.14, GREY, nose ? 0.5 : -0.4);
    if (nose) { tyre(m, 0.17, foot, r, 0.09); tyre(m, -0.17, foot, r, 0.09); } else tyre(m, out, foot, r, 0.14);
    return { geo: m.build(), at, nose };
  });
}
/** Nose leg folds back, main legs forward. The first call snaps; later ones swing. */
export function createGear(root: Group, legs: Leg[], mat: Material) {
  const hinges = legs.map((l) => { const g = new Group(); g.add(new Mesh(l.geo, mat)); g.position.set(...l.at); g.visible = false; root.add(g); return g; });
  let want = 0, now = 0, at = 0, seen = false;
  const pose = () => hinges.forEach((h, i) => { h.visible = now > 0.02; h.rotation.x = (legs[i].nose ? -1 : 1) * (1 - now) * 1.5; });
  return {
    set(down: boolean) { want = down ? 1 : 0; if (!seen) { now = want; seen = true; } at = performance.now(); pose(); },
    /** Looks only, so the clock is fine here. */
    step() {
      if (now === want) return;
      const t = performance.now(), d = Math.min(100, t - at) / FOLD; at = t;
      now = want > now ? Math.min(want, now + d) : Math.max(want, now - d); pose();
    },
  };
}
