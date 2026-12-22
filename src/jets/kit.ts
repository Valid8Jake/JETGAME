import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
/** Building blocks for aircraft: x right, y up, nose toward -z, metres. Colours are masks, see PAINT and TIP, or real colours for fixed parts. */
export type V3 = [number, number, number];
export const PAINT: V3 = [1, 1, 1], TIP: V3 = [1, 0, 0], /** Radome: always the skin's second colour. */ NOSE: V3 = [1, 1, 0];
/** Fixed colours go in the detail mesh. */
export const DARK: V3 = [0.15, 0.13, 0.24], GLASS: V3 = [0.17, 0.17, 0.36], GOLD: V3 = [1, 0.8, 0.35], GREY: V3 = [0.42, 0.4, 0.52], HOT: V3 = [1, 0.62, 0.2], STEEL: V3 = [0.32, 0.3, 0.42];
export interface Section { z: number; y: number; w: number; up: number; down: number; box?: number; /** Slants the section: metres back per metre up. */ rake?: number }
export class Mould {
  /** Folds sharper than this, in radians, keep a hard edge. Lower it for flat-panelled jets. */
  crease = 0.7;
  private p: number[] = []; private c: number[] = [];
  tri(a: V3, b: V3, d: V3, col: V3) { this.p.push(...a, ...b, ...d); this.c.push(...col, ...col, ...col); }
  quad(a: V3, b: V3, c: V3, d: V3, col: V3) { this.tri(a, b, c, col); this.tri(a, c, d, col); }
  /** Skin over cross-sections from nose to tail. Each is z, centre y, half-width, height above and below centre, and squareness 0 round..1 box. */
  loft(sections: Section[], col: V3 | ((z: number, a: number) => V3) = PAINT, x = 0, sides = 14) {
    const ring = (s: (typeof sections)[0]) => Array.from({ length: sides }, (_, i): V3 => {
      const a = (i / sides) * Math.PI * 2, k = 1 - 0.55 * (s.box ?? 0), c = Math.cos(a), n = Math.sin(a);
      const h = Math.sign(n) * Math.abs(n) ** k * (n > 0 ? s.up : s.down);
      return [x + Math.sign(c) * Math.abs(c) ** k * s.w, s.y + h, s.z + h * (s.rake ?? 0)];
    });
    const rings = sections.map(ring), pick = typeof col === 'function' ? col : () => col;
    for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < sides; i++) {
      const k = (i + 1) % sides, z = (sections[j].z + sections[j + 1].z) / 2;
      this.quad(rings[j][i], rings[j][k], rings[j + 1][k], rings[j + 1][i], pick(z, (i + 0.5) / sides));
    }
    const cap = (r: V3[], s: (typeof sections)[0], back: boolean) => { for (let i = 0; i < sides; i++) { const k = (i + 1) % sides, m: V3 = [x, s.y, s.z]; back ? this.tri(r[i], r[k], m, pick(s.z, 0)) : this.tri(r[k], r[i], m, pick(s.z, 0)); } };
    cap(rings[0], sections[0], false); cap(rings[rings.length - 1], sections[sections.length - 1], true);
    return this;
  }
  /** Flat surface through root and tip edges: leading and trailing points, with thickness. `tip` is the painted share at the end. Both sides unless mirror is false. */
  wing(rootLead: V3, rootTrail: V3, tipLead: V3, tipTrail: V3, thick: number, tip = 0.14, mirror = true) {
    const n = new Vector3().subVectors(new Vector3(...tipLead), new Vector3(...rootLead)).cross(new Vector3().subVectors(new Vector3(...rootTrail), new Vector3(...rootLead))).normalize();
    const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const off = (a: V3, k: number): V3 => [a[0] + n.x * k, a[1] + n.y * k, a[2] + n.z * k];
    for (const s of mirror ? [1, -1] : [1]) {
      const f = (a: V3): V3 => [a[0] * s, a[1], a[2]];
      const q = (a: V3, b: V3, c: V3, d: V3, col: V3) => (s > 0 ? this.quad(f(a), f(b), f(c), f(d), col) : this.quad(f(d), f(c), f(b), f(a), col));
      const part = (t0: number, t1: number, col: V3) => {
        const L0 = mix(rootLead, tipLead, t0), T0 = mix(rootTrail, tipTrail, t0), L1 = mix(rootLead, tipLead, t1), T1 = mix(rootTrail, tipTrail, t1);
        const h0 = (thick * (1 - t0 * 0.7)) / 2, h1 = (thick * (1 - t1 * 0.7)) / 2;
        // A diamond section: thick a third of the way back, sharp at both edges.
        const M0 = mix(L0, T0, 0.35), M1 = mix(L1, T1, 0.35);
        q(L0, L1, off(M1, -h1), off(M0, -h0), col); q(off(M0, -h0), off(M1, -h1), T1, T0, col);
        q(L1, L0, off(M0, h0), off(M1, h1), col); q(off(M1, h1), off(M0, h0), T0, T1, col);
        if (t1 === 1) { q(L1, off(M1, h1), T1, off(M1, -h1), col); }
      };
      if (tip > 0) { part(0, 1 - tip, PAINT); part(1 - tip, 1, TIP); } else part(0, 1, PAINT);
    }
    return this;
  }
  /** Cuts a box-shaped opening through everything added so far. */
  hole(min: V3, max: V3) {
    const P = this.p, C = this.c; this.p = []; this.c = [];
    for (let i = 0; i < P.length; i += 9) {
      const col = [C[i], C[i + 1], C[i + 2]] as V3;
      const fan = (q: V3[]) => { for (let k = 1; k + 1 < q.length; k++) this.tri(q[0], q[k], q[k + 1], col); };
      const whole: V3[] = [0, 3, 6].map((k) => [P[i + k], P[i + k + 1], P[i + k + 2]]);
      let inside = whole; const kept: V3[][] = [];
      // Shave off what lies outside each face of the box; what is left at the end is the opening.
      for (let f = 0; f < 6 && inside.length; f++) {
        const axis = f >> 1, sign = f & 1 ? 1 : -1, d = (v: V3) => sign * (v[axis] - (f & 1 ? max : min)[axis]), out: V3[] = [], next: V3[] = [];
        inside.forEach((a, k) => {
          const b = inside[(k + 1) % inside.length], da = d(a), db = d(b);
          if (da >= 0) out.push(a); if (da <= 0) next.push(a);
          if (da * db < 0) { const t = da / (da - db), m = a.map((v, j) => v + (b[j] - v) * t) as V3; out.push(m); next.push(m); }
        });
        if (out.length > 2) kept.push(out);
        inside = next.length > 2 ? next : [];
      }
      if (inside.length) kept.forEach(fan); else fan(whole);
    }
    return this;
  }
  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.c), 3));
    // Round bodies shade smoothly, folds and edges stay sharp.
    return toCreasedNormals(g, this.crease);
  }
}
/** Both sides at once: the callback gets +1 then -1. */
export const sides = (f: (s: number) => void) => { f(1); f(-1); };
/** Air intake: painted trunk with a dark mouth. Sections run front to back, on the right side at x and mirrored; x = 0 makes one. */
export function intake(paint: Mould, detail: Mould, sections: Section[], x: number) {
  const m = sections[0], lip = { ...m, w: m.w * 0.84, up: m.up * 0.82, down: m.down * 0.82 };
  const one = (s: number) => { paint.loft(sections, PAINT, s * x); detail.loft([{ ...lip, z: m.z - 0.05 }, { ...lip, z: m.z + 0.1 }], DARK, s * x); };
  if (x) sides(one); else one(1);
}
/** Round burner: metal petals, then a dark mouth. Ends at z1, where the flame starts. */
export function nozzle(detail: Mould, x: number, y: number, z0: number, z1: number, r0: number, r1: number) {
  const at = (t: number) => z0 + (z1 - z0) * t, ring = (z: number, r: number) => ({ z, y, w: r, up: r, down: r });
  detail.loft([ring(z0, r0), ring(at(0.42), r0 * 1.02)], GREY, x);
  detail.loft([ring(at(0.42), r0 * 0.97), ring(z1, r1)], (_z, a) => (Math.floor(a * 14) % 2 ? DARK : STEEL), x);
  detail.loft([ring(z1 - 0.02, r1 * 0.86), ring(z1 + 0.015, r1 * 0.86)], DARK, x);
}
/** Glass bubble with the gold glint on top and a dark hoop behind the windscreen. `peak` is where along it the top is. */
export function canopy(detail: Mould, o: { z0: number; z1: number; y0: number; y1: number; w: number; h: number; peak?: number }) {
  const { z0, z1, y0, y1, w, h } = o, peak = o.peak ?? 0.42, N = 8;
  const at = (t: number, grow = 1): Section => {
    const u = t < peak ? t / peak : (1 - t) / (1 - peak), k = Math.sqrt(Math.max(0, 1 - (1 - u) ** 2)) ** (t < peak ? 1.25 : 1.1);
    return { z: z0 + (z1 - z0) * t, y: y0 + (y1 - y0) * t, w: Math.max(0.03, w * k ** 0.8) * grow, up: Math.max(0.03, h * k) * grow, down: 0.25 };
  };
  detail.loft(Array.from({ length: N + 1 }, (_, i) => at(i / N)), (_z, a) => (a > 0.14 && a < 0.36 ? GOLD : GLASS), 0, 16);
  const hoop = peak * 0.62, dz = 0.05 / (z1 - z0);
  detail.loft([at(hoop - dz, 1.04), at(hoop + dz, 1.04)], DARK, 0, 16);
}
/** Slim launch rail or pod along a wingtip, both sides. */
export function rail(m: Mould, x: number, y: number, z0: number, z1: number, r: number, col: V3 = PAINT) {
  sides((s) => m.loft([{ z: z0, y, w: 0.02, up: 0.02, down: 0.02 }, { z: z0 + r * 4, y, w: r, up: r, down: r }, { z: z1 - r * 2, y, w: r, up: r, down: r }, { z: z1, y, w: r * 0.4, up: r * 0.4, down: r * 0.4 }], col, s * x, 8));
}
/** What a model file gives: paint holds masks, detail holds real colours. */
export interface Shape {
  paint: Mould; detail: Mould; nozzles: V3[]; wingtips: V3[]; nozzleSize: number;
  /** Four on the right side: wingtip, outer, inner, belly. Wing ones are the foot of the pylon. */
  hardpoints: [V3, V3, V3, V3];
  /** Top of each leg: nose, right, left. */
  wheels?: V3[];
  /** Height of the origin above the ground, standing on its wheels. */
  stand?: number;
  /** Where the airframe tears: nose and tail across the body, root beside it, fin above it from finZ back. */
  cuts?: Cuts;
  /** Spinning blades, modelled round their own hub. */
  rotors?: { at: V3; axis: 'x' | 'y'; blades: Mould; speed: number }[];
  /** Wheels that never fold away. */
  fixedGear?: boolean;
}
export interface Cuts { nose: number; tail: number; root: number; fin: number; finZ: number;
  /** Stops the cut above `fin` here, for a jet whose engines sit on its back and whose fins stand on the tailplane. */
  finEnd?: number }
