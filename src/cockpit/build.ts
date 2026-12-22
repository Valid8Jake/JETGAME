import { BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, Curve, CylinderGeometry, Matrix4, Quaternion, SphereGeometry, TorusGeometry, TubeGeometry, Vector3 } from 'three';
/**
 * The cockpit is placed from the design picture: P(x, y, d) is the point d metres ahead of the eye that
 * lands on pixel (x, y) of the 1440 x 810 screen. FRAME is the tangent of half the fixed view height.
 */
export const FRAME = 0.7, PX = FRAME / 405;
export const P = (x: number, y: number, d: number) => new Vector3((x - 720) * PX * d, (405 - y) * PX * d, -d);
export type Paint = string | ((p: Vector3, n: Vector3) => string);
const rgb = new Map<string, [number, number, number]>();
const hex = (h: string) => { let c = rgb.get(h); if (!c) { const n = parseInt(h.slice(1), 16); rgb.set(h, (c = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255])); } return c; };
const Y = new Vector3(0, 1, 0);

/** Collects painted shapes into one mesh's worth of triangles. */
export class Pile {
  private p: number[] = []; private n: number[] = []; private c: number[] = [];
  add(g: BufferGeometry, paint: Paint, m?: Matrix4) {
    const f = g.index ? g.toNonIndexed() : g;
    if (m) f.applyMatrix4(m);
    const pos = f.getAttribute('position'), nor = f.getAttribute('normal'), a = new Vector3(), b = new Vector3();
    for (let i = 0; i < pos.count; i++) {
      a.fromBufferAttribute(pos, i); b.fromBufferAttribute(nor, i);
      this.p.push(a.x, a.y, a.z); this.n.push(b.x, b.y, b.z); this.c.push(...hex(typeof paint === 'string' ? paint : paint(a, b)));
    }
    return this;
  }
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, paint: Paint) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([a, b, c, a, c, d].flatMap((v) => v.toArray())), 3));
    g.computeVertexNormals();
    return this.add(g, paint);
  }
  /** A flat screen. `uv` says where on the sheet each corner looks; it travels in the colour. */
  face(a: Vector3, b: Vector3, c: Vector3, d: Vector3, uv: (p: Vector3) => { u: number; v: number }) {
    for (const p of [a, d, c, a, c, b]) { const t = uv(p); this.p.push(p.x, p.y, p.z); this.n.push(0, 0, 1); this.c.push(t.u, t.v, 0); }
    return this;
  }
  /** A run of quads between two rows of points. */
  strip(a: Vector3[], b: Vector3[], paint: Paint) { for (let i = 0; i + 1 < a.length; i++) this.quad(a[i], b[i], b[i + 1], a[i + 1], paint); return this; }
  box(at: Vector3, size: [number, number, number], paint: Paint, turn = new Quaternion()) { return this.add(new BoxGeometry(...size), paint, new Matrix4().compose(at, turn, new Vector3(1, 1, 1))); }
  /** Screen rectangle at depth d, going straight back by `deep` metres. */
  slab(x0: number, y0: number, x1: number, y1: number, d: number, deep: number, paint: Paint) {
    const a = P(x0, y0, d), b = P(x1, y1, d);
    return this.box(new Vector3((a.x + b.x) / 2, (a.y + b.y) / 2, -d - deep / 2), [b.x - a.x, a.y - b.y, deep], paint);
  }
  rod(a: Vector3, b: Vector3, r0: number, r1: number, paint: Paint, sides = 10) {
    const v = b.clone().sub(a), l = v.length();
    return this.add(new CylinderGeometry(r1, r0, l, sides), paint, new Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(Y, v.normalize()), new Vector3(1, 1, 1)));
  }
  /** Rounded at both ends: fingers and arms. */
  limb(a: Vector3, b: Vector3, r: number, paint: Paint) {
    const v = b.clone().sub(a), l = v.length();
    return this.add(new CapsuleGeometry(r, l, 4, 10), paint, new Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(Y, v.normalize()), new Vector3(1, 1, 1)));
  }
  ball(at: Vector3, r: [number, number, number], paint: Paint, turn = new Quaternion()) { return this.add(new SphereGeometry(1, 14, 10), paint, new Matrix4().compose(at, turn, new Vector3(...r))); }
  ring(at: Vector3, r: number, thick: number, paint: Paint, turn = new Quaternion()) { return this.add(new TorusGeometry(r, thick, 8, 18), paint, new Matrix4().compose(at, turn, new Vector3(1, 1, 1))); }
  tube(path: Curve<Vector3>, r: number, steps: number, paint: Paint) { return this.add(new TubeGeometry(path, steps, r, 10), paint); }
  build(at?: Vector3) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(this.n), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(this.c), 3));
    if (at) g.translate(-at.x, -at.y, -at.z);
    return g;
  }
}
