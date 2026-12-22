import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
/** Building blocks for aircraft: x right, y up, nose toward -z, metres. Colours are masks, see PAINT and TIP, or real colours for fixed parts. */
export type V3 = [number, number, number];
export const PAINT: V3 = [1, 1, 1], TIP: V3 = [1, 0, 0];
/** Fixed colours go in the detail mesh. */
export const DARK: V3 = [0.15, 0.13, 0.24], GLASS: V3 = [0.17, 0.17, 0.36], GOLD: V3 = [1, 0.8, 0.35], GREY: V3 = [0.42, 0.4, 0.52], HOT: V3 = [1, 0.62, 0.2];
export class Mould {
  private p: number[] = []; private c: number[] = [];
  tri(a: V3, b: V3, d: V3, col: V3) { this.p.push(...a, ...b, ...d); this.c.push(...col, ...col, ...col); }
  quad(a: V3, b: V3, c: V3, d: V3, col: V3) { this.tri(a, b, c, col); this.tri(a, c, d, col); }
  /** Skin over cross-sections from nose to tail. Each is z, centre y, half-width, height above and below centre, and squareness 0 round..1 box. */
  loft(sections: { z: number; y: number; w: number; up: number; down: number; box?: number }[], col: V3 | ((z: number, a: number) => V3) = PAINT, x = 0, sides = 14) {
    const ring = (s: (typeof sections)[0]) => Array.from({ length: sides }, (_, i): V3 => {
      const a = (i / sides) * Math.PI * 2, k = 1 - 0.55 * (s.box ?? 0), c = Math.cos(a), n = Math.sin(a);
      return [x + Math.sign(c) * Math.abs(c) ** k * s.w, s.y + Math.sign(n) * Math.abs(n) ** k * (n > 0 ? s.up : s.down), s.z];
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
  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.c), 3));
    g.computeVertexNormals();
    return g;
  }
}
/** What a model file gives: paint holds masks, detail holds real colours. */
export interface Shape { paint: Mould; detail: Mould; nozzles: V3[]; wingtips: V3[]; /** Four on the right side: wingtip, outer, inner, belly. */ hardpoints: [V3, V3, V3, V3]; nozzleSize: number; wheels?: V3[] }
