/** Draws a course from a short recipe, so every bend is placed by hand and still easy to tune. */
import { Vector3 } from 'three';
import { DEG } from '@/core/units';

export interface PathPoint { x: number; z: number; y: number }
/**
 * Recipe words: `S600` flies straight for 600 m, `L90/400` turns left 90 degrees round a 400 m circle, `R` turns right.
 * `@80` after a word is the height to reach by its end. Everything but the heights is scaled so the total is exactly `length`.
 */
export function drawPath(recipe: string, start: { x: number; z: number; yaw: number; y: number }, length: number, step = 20): PathPoint[] {
  const parts = recipe.trim().split(/\s+/).map((w) => {
    const m = /^([SLR])([\d.]+)(?:\/([\d.]+))?(?:@(-?[\d.]+))?$/.exec(w);
    if (!m) throw new Error(`course recipe: cannot read "${w}"`);
    const a = Number(m[2]), y = m[4] === undefined ? null : Number(m[4]);
    if (m[1] === 'S') return { len: a, turn: 0, y };
    if (!m[3]) throw new Error(`course recipe: "${w}" needs a radius`);
    return { len: a * DEG * Number(m[3]), turn: (m[1] === 'L' ? 1 : -1) * a * DEG, y };
  });
  const k = length / parts.reduce((s, p) => s + p.len, 0), n = Math.round(length / step), d = length / n, out: PathPoint[] = [];
  let { x, z, yaw } = start, i = 0, from = 0, y0 = start.y;
  const yOf = () => parts[i].y ?? y0;
  for (let j = 0; j <= n; j++) {
    const s = Math.min(j * d, length);
    while (i < parts.length - 1 && s > from + parts[i].len * k) { from += parts[i].len * k; y0 = yOf(); i++; }
    const len = parts[i].len * k, t = Math.min(1, (s - from) / len);
    out.push({ x, z, y: y0 + (yOf() - y0) * t * t * (3 - 2 * t) });
    // Half a step of turn either side of the move keeps circles round.
    const turn = (parts[i].turn / len) * d;
    yaw += turn / 2; x -= Math.sin(yaw) * d; z -= Math.cos(yaw) * d; yaw += turn / 2;
  }
  return out;
}

/** A line measured in metres: where it is, which way it heads and how hard it bends at any distance along it. */
export class Line {
  readonly s: number[] = [0];
  constructor(readonly p: Vector3[]) { for (let i = 1; i < p.length; i++) this.s.push(this.s[i - 1] + p[i].distanceTo(p[i - 1])); }
  get length() { return this.s[this.s.length - 1]; }
  index(s: number): number {
    let a = 0, b = this.s.length - 2;
    while (a < b) { const m = (a + b + 1) >> 1; if (this.s[m] <= s) a = m; else b = m - 1; }
    return a;
  }
  at(s: number, out = new Vector3()): Vector3 {
    const i = this.index(s), t = (s - this.s[i]) / (this.s[i + 1] - this.s[i]);
    return out.lerpVectors(this.p[i], this.p[i + 1], t);
  }
  dir(s: number, out = new Vector3()): Vector3 { const e = 12; return out.copy(this.at(Math.min(this.length, s + e))).sub(this.at(Math.max(0, s - e))).normalize(); }
  /** Closest distance along the line to `q`, looking only between s0 and s1. */
  nearest(q: Vector3, s0: number, s1: number): number {
    let best = Infinity, at = s0;
    for (let i = this.index(Math.max(0, s0)); i < this.p.length - 1 && this.s[i] <= s1; i++) {
      const a = this.p[i], b = this.p[i + 1], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy + (q.z - a.z) * dz) / (dx * dx + dy * dy + dz * dz || 1)));
      const e = (a.x + dx * t - q.x) ** 2 + (a.y + dy * t - q.y) ** 2 + (a.z + dz * t - q.z) ** 2;
      if (e < best) { best = e; at = this.s[i] + (this.s[i + 1] - this.s[i]) * t; }
    }
    return at;
  }
}
/** Fewest points that stay within `tol` metres of the line. Maps look at every point for every piece of ground, so fewer is faster. */
export function simplify(p: Vector3[], tol: number): Vector3[] {
  const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1;
  const go = (a: number, b: number) => {
    let far = 0, at = -1;
    const dx = p[b].x - p[a].x, dy = p[b].y - p[a].y, dz = p[b].z - p[a].z, l = dx * dx + dy * dy + dz * dz || 1;
    for (let i = a + 1; i < b; i++) {
      const t = Math.max(0, Math.min(1, ((p[i].x - p[a].x) * dx + (p[i].y - p[a].y) * dy + (p[i].z - p[a].z) * dz) / l));
      const d = Math.hypot(p[i].x - p[a].x - dx * t, p[i].y - p[a].y - dy * t, p[i].z - p[a].z - dz * t);
      if (d > far) { far = d; at = i; }
    }
    if (far > tol) { keep[at] = 1; go(a, at); go(at, b); }
  };
  go(0, p.length - 1);
  return p.filter((_, i) => keep[i]);
}
