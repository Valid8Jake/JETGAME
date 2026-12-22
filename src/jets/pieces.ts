import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { DARK, HOT, Mould, type Cuts, type Shape, type V3 } from './kit';
/** Tears an airframe into closed lumps with flat cuts, for the kill. */
type Corner = [...V3, ...V3, ...V3]; // place, normal, colour
interface Lump { paint: Corner[]; detail: Corner[] }
export interface Piece { name: string; paint: BufferGeometry; detail: BufferGeometry; centre: Vector3 }
const read = (g: BufferGeometry): Corner[] => {
  const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color;
  return Array.from({ length: p.count }, (_, i): Corner => [p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), c.getX(i), c.getY(i), c.getZ(i)]);
};
/** Splits triangles at `at` on one axis into below and above. Edge points of the cut go to `seam`. */
function slice(tris: Corner[], axis: 0 | 1 | 2, at: number, seam: [V3, V3][]): [Corner[], Corner[]] {
  const lo: Corner[] = [], hi: Corner[] = [];
  for (let i = 0; i < tris.length; i += 3) {
    const t = [tris[i], tris[i + 1], tris[i + 2]], over = t.map((v) => v[axis] > at), n = +over[0] + +over[1] + +over[2];
    if (n === 0) { lo.push(...t); continue; }
    if (n === 3) { hi.push(...t); continue; }
    const k = over.findIndex((o) => o === (n === 1)), a = t[k], b = t[(k + 1) % 3], c = t[(k + 2) % 3];
    const mix = (to: Corner) => { const f = (at - a[axis]) / (to[axis] - a[axis]); return a.map((v, j) => (j > 5 ? v : v + (to[j] - v) * f)) as Corner; };
    const ab = mix(b), ac = mix(c), [alone, pair] = n === 1 ? [hi, lo] : [lo, hi];
    alone.push(a, ab, ac); pair.push(ab, b, c, ab, c, ac);
    seam.push([[ab[0], ab[1], ab[2]], [ac[0], ac[1], ac[2]]]);
  }
  return [lo, hi];
}
function cut(l: Lump, axis: 0 | 1 | 2, at: number): [Lump, Lump] {
  const seam: [V3, V3][] = [], p = slice(l.paint, axis, at, seam), d = slice(l.detail, axis, at, []);
  const out: [Lump, Lump] = [{ paint: p[0], detail: d[0] }, { paint: p[1], detail: d[1] }];
  if (!seam.length) return out;
  // Close the wound: dark metal with a glowing heart, fanned from the middle.
  const mid = [0, 1, 2].map((j) => seam.reduce((s, e) => s + e[0][j] + e[1][j], 0) / (seam.length * 2)) as V3;
  out.forEach((o, side) => {
    const n: V3 = [0, 0, 0]; n[axis] = side ? -1 : 1;
    const v = (q: V3, col: V3): Corner => [...q, ...n, ...col], half = (q: V3) => q.map((x, j) => mid[j] + (x - mid[j]) * 0.45) as V3;
    for (const [a, b] of seam) {
      const ha = half(a), hb = half(b);
      o.detail.push(v(a, DARK), v(b, DARK), v(hb, DARK), v(a, DARK), v(hb, DARK), v(ha, DARK), v(ha, HOT), v(hb, HOT), v(mid, HOT));
    }
  });
  return out;
}
const pack = (c: Corner[], o: Vector3) => {
  const g = new BufferGeometry(), part = (from: number, shift: V3) => new BufferAttribute(new Float32Array(c.flatMap((v) => [v[from] - shift[0], v[from + 1] - shift[1], v[from + 2] - shift[2]])), 3);
  g.setAttribute('position', part(0, [o.x, o.y, o.z])); g.setAttribute('normal', part(3, [0, 0, 0])); g.setAttribute('color', part(6, [0, 0, 0]));
  return g;
};
/** Good guesses for a shape that names no cuts. */
export const cutsOf = (s: Shape): Cuts => s.cuts ?? { nose: s.nozzles[0][2] * -0.36, tail: s.nozzles[0][2] * 0.55, root: Math.max(1.2, Math.abs(s.nozzles[0][0]) + 1), fin: 0.95, finZ: s.nozzles[0][2] * 0.2 };
export function breakUp(shape: Shape, paint: BufferGeometry, detail: BufferGeometry): Piece[] {
  const c = cutsOf(shape), out: Piece[] = [];
  const keep = (name: string, l: Lump) => {
    const all = [...l.paint, ...l.detail];
    if (all.length < 6) return;
    const centre = all.reduce((v, k) => { v.x += k[0]; v.y += k[1]; v.z += k[2]; return v; }, new Vector3()).divideScalar(all.length);
    out.push({ name, centre, paint: pack(l.paint, centre), detail: pack(l.detail, centre) });
  };
  let rest: Lump = { paint: read(paint), detail: read(detail) }, nose: Lump, fins: Lump, top: Lump, side: Lump;
  [nose, rest] = cut(rest, 2, c.nose); keep('nose', nose);
  // Fins: everything high up behind the cockpit.
  let back: Lump, after: Lump = { paint: [], detail: [] }; [rest, back] = cut(rest, 2, c.finZ);
  if (c.finEnd !== undefined) [back, after] = cut(back, 2, c.finEnd);
  [back, top] = cut(back, 1, c.fin); fins = top;
  const what = c.finEnd === undefined ? 'fin' : 'engine';
  // Two fins if most of the skin up there is away from the middle.
  if (area(fins.paint, 0.6) > area(fins.paint) * 0.6) { const [l, r] = cut(fins, 0, 0); keep(`${what}-left`, l); keep(`${what}-right`, r); } else keep(what, fins);
  rest = { paint: [...rest.paint, ...back.paint, ...after.paint], detail: [...rest.detail, ...back.detail, ...after.detail] };
  // Each side: wing, then tailplane if there is one worth throwing on its own.
  for (const s of [1, -1] as const) {
    if (s > 0) [rest, side] = cut(rest, 0, c.root); else [side, rest] = cut(rest, 0, -c.root);
    const [wing, stab] = cut(side, 2, c.tail), hand = s > 0 ? 'right' : 'left';
    if (area(stab.paint) > 3) { keep(`wing-${hand}`, wing); keep(`tail-${hand}`, stab); } else keep(`wing-${hand}`, side);
  }
  const [mid, tail] = cut(rest, 2, c.tail); keep('middle', mid); keep('engines', tail);
  for (const r of shape.rotors ?? []) if (r.axis === 'y') out.push({ name: 'rotor', centre: new Vector3(...r.at), paint: new Mould().build(), detail: r.blades.build() });
  return out;
}
/** Square metres of skin, counting only triangles further than `off` from the centre line. */
const area = (c: Corner[], off = -1) => {
  const a = new Vector3(), b = new Vector3(), o = new Vector3(); let sum = 0;
  for (let i = 0; i < c.length; i += 3) { if (Math.abs(c[i][0] + c[i + 1][0] + c[i + 2][0]) / 3 <= off) continue; o.fromArray(c[i]); a.fromArray(c[i + 1]).sub(o); b.fromArray(c[i + 2]).sub(o); sum += a.cross(b).length() / 2; }
  return sum;
};
