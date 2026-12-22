/**
 * The red canyon's fixed layout and the things built in it. The line never changes with the seed, so a
 * bend learnt in one time trial is the same bend in the next. `s` is metres flown from the south mouth.
 * No sines here: only sums, products and square roots, so every machine gets the same canyon.
 */
import { Vector3 } from 'three';
import type { BlockDef, StructurePlacement } from '@/contracts';
import { clamp, lerp, smoothstep } from '@/core/math';
import { hash2, noise2 } from '@/core/noise';

export type Lane = 'main' | 'cut';
type Ground = (x: number, z: number) => number;
/** Bends, south to north, x and z. */
const MAIN: [number, number][] = [
  [0, 9400], [40, 8700], [60, 8000], [-60, 7300], [-420, 6700], [-620, 6050], [-560, 5400], [-150, 4870], [500, 4720], [1020, 4400], [1080, 3800], [620, 3430], [-60, 3330],
  [-660, 3050], [-860, 2480], [-480, 2010], [120, 1760], [420, 1250], [330, 620], [100, 0],
  [-420, -420], [-1000, -700], [-1330, -1220], [-1200, -1850], [-750, -2250], [-330, -2650], [-150, -3250],
  [60, -3900], [110, -4550], [-190, -5130], [-790, -5420], [-1270, -5830], [-1270, -6450], [-800, -6880], [-130, -7010], [480, -7260], [830, -7790], [830, -8450], [700, -9100], [650, -9750],
];
const SPLIT_IN = 19, SPLIT_OUT = 26;
const CUT: [number, number][] = [[100, 0], [130, -600], [-30, -1200], [40, -1800], [-60, -2500], [-150, -3250]];
/** Drawn spacing of the line, metres. */
const STEP = 30;

interface Line { x: number[]; z: number[]; s: number[]; length: number; knots: number[] }
/** Smooth curve through the points, cut into even steps. `before` and `after` steer its ends. */
function curve(p: [number, number][], before: [number, number], after: [number, number]): Line {
  const x: number[] = [], z: number[] = [], raw: number[] = [], knots: number[] = [];
  let len = 0;
  const q = [before, ...p, after];
  for (let i = 1; i < q.length - 2; i++) for (let k = i === 1 ? 0 : 1; k <= 60; k++) {
    const t = k / 60, t2 = t * t, t3 = t2 * t;
    const at = (n: 0 | 1) => 0.5 * (2 * q[i][n] + (q[i + 1][n] - q[i - 1][n]) * t + (2 * q[i - 1][n] - 5 * q[i][n] + 4 * q[i + 1][n] - q[i + 2][n]) * t2 + (3 * q[i][n] - q[i - 1][n] - 3 * q[i + 1][n] + q[i + 2][n]) * t3);
    const px = at(0), pz = at(1);
    if (x.length) len += Math.sqrt((px - x[x.length - 1]) ** 2 + (pz - z[z.length - 1]) ** 2);
    x.push(px); z.push(pz); raw.push(len);
    if (k === 60 || !raw[raw.length - 2] && raw.length === 1) knots.push(len);
  }
  const n = Math.round(len / STEP), out: Line = { x: [], z: [], s: [], length: len, knots };
  for (let i = 0, j = 0; i <= n; i++) {
    const s = (len * i) / n;
    while (j < raw.length - 2 && raw[j + 1] < s) j++;
    const t = clamp((s - raw[j]) / (raw[j + 1] - raw[j]), 0, 1);
    out.x.push(lerp(x[j], x[j + 1], t)); out.z.push(lerp(z[j], z[j + 1], t)); out.s.push(s);
  }
  return out;
}
const main = curve(MAIN, [0, 10100], [650, -10400]), cut = curve(CUT, MAIN[SPLIT_IN - 1], MAIN[SPLIT_OUT + 1]);
const lines: Record<Lane, Line> = { main, cut };
const S1 = main.knots[SPLIT_IN], S2 = main.knots[SPLIT_OUT];

/** Where everything is, in metres along the main line. Lengths of the short cut are along itself. */
export const CANYON = {
  length: main.length,
  bridges: [3300, 17950] as const,
  /** Start and end of each roof. The second one bends. */
  tunnels: [[10900, 11120], [19500, 19900], [22150, 22400]] as const,
  /** The short cut leaves at the first and is back at the second. */
  split: [S1, S2] as const,
  cutLength: cut.length,
  /** Rock arches: over the main line, and over the short cut. */
  arches: { main: [7600], cut: [700, 1500, 2350] },
  /** Good flying height above the river. */
  height: 42,
  /** Tunnel roof at its middle. */
  roof: 62,
};

/** Value of a table of [s, value] at s, eased between rows. */
function table(rows: [number, number][], s: number): number {
  let i = 0;
  while (i < rows.length - 1 && rows[i + 1][0] < s) i++;
  if (i >= rows.length - 1 || s <= rows[0][0]) return rows[s <= rows[0][0] ? 0 : rows.length - 1][1];
  return lerp(rows[i][1], rows[i + 1][1], smoothstep(rows[i][0], rows[i + 1][0], s));
}
const L = main.length;
const HALF: [number, number][] = [[0, 130], [1400, 110], [2600, 62], [4400, 60], [5600, 50], [7300, 46], [8800, 50], [10500, 50], [10850, 40], [11200, 40], [11900, 60], [S1, 75], [S1 + 700, 56], [S2 - 700, 56], [S2, 70], [17300, 58], [19100, 52], [19450, 40], [19950, 40], [20500, 48], [21700, 50], [22100, 40], [22450, 40], [23200, 80], [L, 130]];
const CUT_HALF: [number, number][] = [[0, 60], [450, 32], [cut.length - 450, 32], [cut.length, 60]];
/** 0..1: how much of a tunnel is here. Its walls are steep and its rim is low, so blocks can roof it. */
const inTunnel = (lane: Lane, s: number) => {
  let t = 0;
  const near = (a: number, b: number) => { t = Math.max(t, Math.min(smoothstep(a - 190, a - 20, s), 1 - smoothstep(b + 20, b + 190, s))); };
  if (lane === 'main') { for (const [a, b] of CANYON.tunnels) near(a, b); for (const a of CANYON.arches.main) near(a - 15, a + 15); } else for (const a of CANYON.arches.cut) near(a - 15, a + 15);
  return t;
};
/** Clear half-width of the river bed. */
const halfAt = (lane: Lane, s: number) => (lane === 'main' ? table(HALF, s) : table(CUT_HALF, s));

export interface CanyonPoint { pos: Vector3; /** Unit, level, the way north. */ dir: Vector3; /** Clear on each side of the line, metres. */ half: number }
/** A point on the line. Put gates at `pos` plus a sideways shift smaller than `half`. */
export function canyonAt(s: number, lane: Lane = 'main', height = CANYON.height): CanyonPoint {
  const l = lines[lane], n = l.x.length - 1, f = clamp(s / l.length, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)), t = f - i;
  // Direction eased over two steps so gates and tunnel rings turn smoothly.
  const a = Math.max(0, i - 1), b = Math.min(n, i + 2), dx = lerp(l.x[i] - l.x[a], l.x[b] - l.x[i + 1], t) + l.x[i + 1] - l.x[i], dz = lerp(l.z[i] - l.z[a], l.z[b] - l.z[i + 1], t) + l.z[i + 1] - l.z[i];
  return { pos: new Vector3(lerp(l.x[i], l.x[i + 1], t), height, lerp(l.z[i], l.z[i + 1], t)), dir: new Vector3(dx, 0, dz).normalize(), half: halfAt(lane, s) };
}
/** Points along a stretch, for LevelSpec.route. `cut` flies the short cut instead of the long way round. */
export function canyonStretch(from = 0, to = CANYON.length, o: { cut?: boolean; step?: number; height?: number } = {}): Vector3[] {
  const step = o.step ?? 40, out: Vector3[] = [];
  const run = (a: number, b: number, lane: Lane) => { const n = Math.max(1, Math.round((b - a) / step)); for (let i = out.length ? 1 : 0; i <= n; i++) out.push(canyonAt(a + ((b - a) * i) / n, lane, o.height).pos); };
  if (o.cut && from < S1 && to > S2) { run(from, S1, 'main'); run(0, cut.length, 'cut'); run(S2, to, 'main'); } else run(from, to, 'main');
  return out;
}

/** What `carve` needs to know about each step of a line. */
export interface Strand { x: number[]; z: number[]; y: number[]; half: number[]; wall: number[]; /** 0..1 */ tunnel: number[]; skip?: boolean[]; reach: number }
export function laneStrand(lane: Lane): Strand {
  const l = lines[lane], tunnel = l.s.map((s) => inTunnel(lane, s));
  return {
    x: l.x, z: l.z, y: l.s.map(() => 0), tunnel,
    // Floor a little wider than promised, so the noise in the rock never eats into it.
    half: l.s.map((s) => halfAt(lane, s) + 4), wall: l.s.map((s, i) => lerp(lane === 'main' ? 125 : 95, 40, tunnel[i])), reach: 330,
  };
}
export interface Near { d: number; side: number; half: number; wall: number; tunnel: number; y: number; along: number }
/** Nearest point of a strand, found through a grid so a lookup touches only a few steps. */
export function finder(st: Strand): (x: number, z: number, out: Near) => boolean {
  const C = 64, R = C * 0.7072, grid = new Map<number, { i: number; d: number }[]>(), key = (a: number, b: number) => (a + 32768) * 65536 + b + 32768;
  const to = (i: number, x: number, z: number) => { const ax = st.x[i], az = st.z[i], dx = st.x[i + 1] - ax, dz = st.z[i + 1] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.sqrt((x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2); };
  for (let i = 0; i < st.x.length - 1; i++) {
    if (st.skip?.[i]) continue;
    const r = st.reach;
    for (let a = Math.floor((Math.min(st.x[i], st.x[i + 1]) - r) / C); a <= Math.floor((Math.max(st.x[i], st.x[i + 1]) + r) / C); a++)
      for (let b = Math.floor((Math.min(st.z[i], st.z[i + 1]) - r) / C); b <= Math.floor((Math.max(st.z[i], st.z[i + 1]) + r) / C); b++) {
        const d = to(i, (a + 0.5) * C, (b + 0.5) * C);
        if (d > r + R) continue;
        const k = key(a, b), l = grid.get(k);
        if (l) l.push({ i, d }); else grid.set(k, [{ i, d }]);
      }
  }
  // Only steps that can be the nearest somewhere in the cell stay in its list.
  const cells = new Map<number, number[]>();
  for (const [k, l] of grid) { let best = Infinity; for (const c of l) best = Math.min(best, c.d); cells.set(k, l.filter((c) => c.d <= best + 2 * R).map((c) => c.i)); }
  return (x, z, out) => {
    const l = cells.get(key(Math.floor(x / C), Math.floor(z / C)));
    if (!l) return false;
    let best = Infinity, at = 0, u = 0;
    for (const i of l) {
      const ax = st.x[i], az = st.z[i], dx = st.x[i + 1] - ax, dz = st.z[i + 1] - az;
      let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1);
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x - ax - dx * t, ez = z - az - dz * t, d = ex * ex + ez * ez;
      if (d < best) { best = d; at = i; u = t; }
    }
    out.d = Math.sqrt(best);
    out.side = (x - st.x[at]) * -(st.z[at + 1] - st.z[at]) + (z - st.z[at]) * (st.x[at + 1] - st.x[at]) > 0 ? 1 : -1;
    out.half = lerp(st.half[at], st.half[at + 1], u); out.wall = lerp(st.wall[at], st.wall[at + 1], u); out.tunnel = lerp(st.tunnel[at], st.tunnel[at + 1], u); out.y = lerp(st.y[at], st.y[at + 1], u);
    out.along = (at + u) * STEP;
    return true;
  };
}
/** 0..1: is this spot under a roof or arch, whose walls must stay where the blocks expect them? */
export function roofed(x: number, z: number): boolean {
  for (const f of roofFinders) if (f(x, z, probe) && probe.tunnel > 0.05 && probe.d < 60) return true;
  return false;
}
const probe: Near = { d: 0, side: 1, half: 0, wall: 0, tunnel: 0, y: 0, along: 0 };
const roofFinders = (['main', 'cut'] as Lane[]).map((l) => finder({ ...laneStrand(l), reach: 60 }));
/** Distance to the short cut's own walls: a wide route must not widen it. */
export function inShortCut(x: number, z: number): boolean { return roofFinders[1](x, z, probe) && probe.d < 40 && probe.along > 400 && probe.along < cut.length - 400; }

/* ------------------------------------------------------- things to break */
/** Thickness of one stripe of rock. The ground shader paints the same stripes. */
export const BAND = 27;
/** Thin dark seam at the foot of each stripe. */
const SEAM = 3.6;
/** Rock by height, so blocks carry on the stripes of the cliffs. */
const rock = (y: number, h: number) => {
  const i = Math.floor(y / BAND), f = y - i * BAND;
  return f < SEAM ? '#7a2f1d' : hash2(i, Math.floor((f - SEAM) / 11.7), 5) > 0.45 ? (h > 0.7 ? '#e2702c' : '#dd6829') : h > 0.7 ? '#cf5826' : '#c85223';
};
/** Next level where the rock changes colour. */
const nextSeam = (y: number) => { const i = Math.floor(y / BAND), f = y - i * BAND; return i * BAND + (f < SEAM - 0.01 ? SEAM : f < SEAM + 11.69 ? SEAM + 11.7 : BAND); };
const yawOf = (d: Vector3) => Math.atan2(-d.x, -d.z);
interface Frame { x: number; z: number; yaw: number; at(x: number, z: number): [number, number] }
function frame(s: number, lane: Lane): Frame {
  const p = canyonAt(s, lane), rx = -p.dir.z, rz = p.dir.x;
  return { x: p.pos.x, z: p.pos.z, yaw: yawOf(p.dir), at: (x, z) => [p.pos.x + rx * x - p.dir.x * z, p.pos.z + rz * x - p.dir.z * z] };
}

/** Roof of rock over the canyon from `from` to `to`, built in short rings that fall one by one. */
export function tunnel(id: string, lane: Lane, from: number, to: number, ground: Ground, lamps = true): StructurePlacement[] {
  const out: StructurePlacement[] = [], DEEP = 15, RING = 2, n = Math.max(1, Math.round((to - from) / (DEEP * RING))), len = (to - from) / n, wide = halfAt(lane, (from + to) / 2) + 5;
  for (let r = 0; r < n; r++) {
    const f = frame(from + (r + 0.5) * len, lane), blocks: BlockDef[] = [], salt = Math.round(from) + r * 7;
    for (let k = 0; k < RING; k++) {
      const z = (k - (RING - 1) / 2) * (len / RING);
      const W = 12;
      for (let c = -9; c <= 9; c++) {
        const x = c * W, h0 = hash2(c, k, salt), inner = Math.max(0, Math.abs(x) - W / 2) / wide;
        const under = inner >= 1 ? -1e9 : Math.sqrt(1 - inner * inner) * CANYON.roof + h0 * 3;
        const g = ground(...f.at(x, z)), top = 80 + 26 * noise2(x * 0.022 + from, (r * RING + k) * 0.4, 11) + 5 * h0;
        let y = Math.max(under, g - 7);
        if (y > top - 3) continue;
        while (y < top - 1) {
          const h = Math.min(nextSeam(y + 0.02) - y, top - y);
          const j = hash2(c * 31 + k, Math.round(y), salt + 2), mid = y + h / 2;
          blocks.push({ pos: [x, mid, z + (j - 0.5) * 3], size: [W + 0.4 + j * 1.6, h + 0.1, len / RING + 4 + j * 5], color: rock(mid, j), strength: 2, anchor: g > y + 1 });
          y += h;
        }
      }
    }
    if (lamps) for (const sx of [-1, 1]) {
      const x = sx * 15, roofAt = Math.sqrt(1 - (12 * 1.5 / wide) ** 2 * 0.25) * CANYON.roof;
      blocks.push({ pos: [x, roofAt - 1.2, 0], size: [2.2, 3.4, 2.2], color: '#ffc864', strength: 1, glow: true });
    }
    out.push({ id: n === 1 ? id : `${id}-${String(r + 1).padStart(2, '0')}`, def: { id: `${id}-${r}`, blocks }, x: f.x, y: 0, z: f.z, yaw: f.yaw });
  }
  return out;
}

/** How far each way from the middle until the cliff is higher than `y`. */
function banks(f: Frame, y: number, ground: Ground): [number, number] {
  const go = (d: number) => { let x = 30; while (x < 260 && ground(...f.at(d * x, 0)) < y + 3) x += 4; return x + 8; };
  return [-go(-1), go(1)];
}
/** Splits a deck so each piece hangs on one support only. Take out a pier and its piece of deck goes too. */
function deck(blocks: BlockDef[], ends: [number, number], piers: number[], y: number, make: (x: number, w: number, end: boolean) => void) {
  const stops = [ends[0], ...piers, ends[1]], cuts = [ends[0]];
  // The end pieces are held by the cliff up to a joint a third of the way to the first pier.
  for (let i = 0; i < stops.length - 1; i++) cuts.push(i === 0 ? lerp(stops[0], stops[1], 0.4) : i === stops.length - 2 ? lerp(stops[i], stops[i + 1], 0.6) : (stops[i] + stops[i + 1]) / 2);
  cuts.push(ends[1]);
  for (let i = 0; i < cuts.length - 1; i++) {
    const a = cuts[i] + 0.25, b = cuts[i + 1] - 0.25, n = Math.max(1, Math.round((b - a) / 11));
    for (let k = 0; k < n; k++) make(a + ((b - a) * (k + 0.5)) / n, (b - a) / n, (i === 0 && k === 0) || (i === cuts.length - 2 && k === n - 1));
  }
}
/** Railway on steel trestles. Light stuff: a missile takes a tower, a gun the bracing. */
export function railBridge(id: string, s: number, ground: Ground): StructurePlacement {
  const f = frame(s, 'main'), Y = 78, blocks: BlockDef[] = [], half = halfAt('main', s), steel = '#5b7f86', dark = '#3d5a66', ends = banks(f, Y, ground);
  const piers = [-half - 4, half + 4];
  for (let x = half + 50; x < ends[1] - 16; x += 46) piers.push(x);
  for (let x = -half - 50; x > ends[0] + 16; x -= 46) piers.unshift(x);
  deck(blocks, ends, piers, Y, (x, w, end) => {
    blocks.push({ pos: [x, Y, 0], size: [w, 3, 10], color: steel, strength: 2, anchor: end });
    blocks.push({ pos: [x, Y - 3.4, 0], size: [w, 4, 6.5], color: dark, strength: 2 });
    blocks.push({ pos: [x, Y + 1.9, 0], size: [w, 0.8, 5], color: '#6b4636', strength: 1 });
    for (const e of [-1, 1]) blocks.push({ pos: [x, Y + 2.9, e * 4.7], size: [w, 2.8, 0.5], color: '#e9d7ae', strength: 1 });
  });
  for (const x of piers) {
    const [gx, gz] = f.at(x, 0), foot = ground(gx, gz) - 9, top = Y - 5.4, tiers = Math.max(1, Math.round((top - foot) / 15)), h = (top - foot) / tiers;
    for (let i = 0; i < tiers; i++) {
      const y = foot + (i + 0.5) * h, spread = lerp(8.5, 3.6, (i + 0.5) / tiers), flat = lerp(4.6, 3, (i + 0.5) / tiers);
      for (const e of [-1, 1]) for (const w of [-1, 1]) blocks.push({ pos: [x + w * flat, y, e * spread], size: [2, h, 2.2], color: steel, strength: 2, anchor: i === 0 });
      blocks.push({ pos: [x, y + h / 2 - 0.6, 0], size: [flat * 2 + 2.4, 1.6, spread * 2 + 3], color: i % 2 ? dark : '#e9d7ae', strength: 1 });
      // Bracing also ties the four legs together, so one leg gone still stands, two gone falls.
      blocks.push({ pos: [x, y, 0], size: [1.2, h * 0.98, spread * 2 - 2], color: dark, strength: 2 });
    }
  }
  return { id, def: { id, blocks }, x: f.x, y: 0, z: f.z, yaw: f.yaw };
}
/** Pale stone viaduct with a wide middle arch. */
export function stoneBridge(id: string, s: number, ground: Ground): StructurePlacement {
  const f = frame(s, 'main'), Y = 84, blocks: BlockDef[] = [], half = halfAt('main', s), stone = ['#e2bd8c', '#d5ab7c', '#c99a70', '#ecca9c'], ends = banks(f, Y, ground), DEEP = 13, PW = 13;
  const c = (a: number, b: number) => stone[Math.floor(hash2(a, b, 41) * 4)];
  const piers = [-half - 8, half + 8];
  for (let x = half + 60; x < ends[1] - 18; x += 52) piers.push(x);
  for (let x = -half - 60; x > ends[0] + 18; x -= 52) piers.unshift(x);
  const stops = [ends[0], ...piers, ends[1]];
  /** Underside of the arches: high between piers, springing from their shoulders. */
  const under = (x: number, w: number) => {
    for (let i = 0; i < stops.length - 1; i++) if (x >= stops[i] && x <= stops[i + 1]) {
      const a = stops[i] + (i ? PW / 2 : 0), b = stops[i + 1] - (i < stops.length - 2 ? PW / 2 : 0), m = (a + b) / 2, r = (b - a) / 2, u = Math.max(0, Math.abs(x - m) - w / 2) / r;
      return Y - 7 - 26 * (1 - Math.sqrt(Math.max(0, 1 - u * u)));
    }
    return Y - 7;
  };
  let k = 0;
  deck(blocks, ends, piers, Y, (x, w, end) => {
    k++;
    // Thin slices under the deck follow the curve.
    for (let i = 0; i < 2; i++) {
      const xx = x + (i - 0.5) * (w / 2), lo = under(xx, w / 2), top = Y + 2, h = (top - lo) / 2;
      if (h > 9) { blocks.push({ pos: [xx, lo + h / 2, 0], size: [w / 2, h, DEEP], color: c(k, i), strength: 2 }); blocks.push({ pos: [xx, lo + h * 1.5, 0], size: [w / 2, h, DEEP], color: c(k, i + 5), strength: 2, anchor: end }); }
      else blocks.push({ pos: [xx, (lo + top) / 2, 0], size: [w / 2, top - lo, DEEP], color: c(k, i), strength: 2, anchor: end });
    }
    blocks.push({ pos: [x, Y + 2.7, 0], size: [w, 1.4, DEEP + 2.4], color: '#8d5a4c', strength: 2 });
    for (const e of [-1, 1]) blocks.push({ pos: [x, Y + 4.4, e * 6.8], size: [w, 2, 1.4], color: '#f3dcb4', strength: 1 });
  });
  piers.forEach((x, p) => {
    const foot = ground(...f.at(x, 0)) - 9, top = Y - 8, n = Math.max(1, Math.round((top - foot) / 13)), h = (top - foot) / n;
    for (let i = 0; i < n; i++) for (const e of [-1, 1]) blocks.push({ pos: [x, foot + (i + 0.5) * h, e * 3.6], size: [PW + (i ? 0 : 5), h, 7.2 + (i ? 0 : 3)], color: c(p * 9 + i, e + 3), strength: 2, anchor: i === 0 });
  });
  return { id, def: { id, blocks }, x: f.x, y: 0, z: f.z, yaw: f.yaw };
}
/** Wind-worn pillar with a hard cap, on the rims. */
export function spire(id: string, x: number, z: number, y: number, height: number, salt: number): StructurePlacement {
  const blocks: BlockDef[] = [], n = Math.max(3, Math.round(height / 9)), h = height / n, w = height * 0.24 + 4;
  for (let i = 0; i < n; i++) {
    const a = hash2(i, salt, 1), b = hash2(i, salt, 2), t = i / (n - 1), r = w * (i === n - 1 ? 1.25 : lerp(1.15, 0.62, t) + 0.2 * a);
    blocks.push({ pos: [(a - 0.5) * 2.5, -5 + (i + 0.5) * h, (b - 0.5) * 2.5], size: [r, h + 0.1, r * (0.8 + 0.35 * b)], color: i === n - 1 ? '#7d3024' : rock(y + i * h, a), strength: 2, anchor: i === 0 });
  }
  return { id, def: { id, blocks }, x, y, z, yaw: hash2(salt, 4) * 3 };
}
/** Timber hut on short posts, with a lit window. */
export function hut(id: string, x: number, z: number, y: number, yaw: number, salt: number): StructurePlacement {
  const w = 11 + 5 * hash2(salt, 1), d = 8, h = 6, wall = ['#b98552', '#9b6a45', '#cfa368'][Math.floor(hash2(salt, 2) * 3)], roof = hash2(salt, 3) > 0.5 ? '#4f7f86' : '#8e3b2f', blocks: BlockDef[] = [{ pos: [0, -1.5, 0], size: [w + 1, 5, d + 1], color: '#6d4436', strength: 2, anchor: true }];
  for (const e of [-1, 1]) blocks.push({ pos: [(e * w) / 4, 1 + h / 2, 0], size: [w / 2, h, d], color: wall, strength: 1 }, { pos: [(e * w) / 4, 1 + h * 0.55, d / 2 + 0.1], size: [2, 2.2, 0.4], color: '#ffd27a', strength: 1, glow: true });
  blocks.push({ pos: [0, h + 1.8, 0], size: [w + 2.4, 1.6, d + 2.4], color: roof, strength: 1 }, { pos: [0, h + 3.2, 0], size: [w + 1, 1.4, d * 0.5], color: roof, strength: 1 });
  return { id, def: { id, blocks }, x, y, z, yaw };
}
export function waterTower(id: string, x: number, z: number, y: number): StructurePlacement {
  const blocks: BlockDef[] = [];
  for (const a of [-1, 1]) for (const b of [-1, 1]) blocks.push({ pos: [a * 3, 5, b * 3], size: [1.2, 17, 1.2], color: '#6d4436', strength: 1, anchor: true });
  blocks.push({ pos: [0, 14.2, 0], size: [10, 1.6, 10], color: '#6d4436', strength: 1 }, { pos: [0, 19, 0], size: [8.6, 8, 8.6], color: '#4f7f86', strength: 1 }, { pos: [0, 23.8, 0], size: [9.6, 1.6, 9.6], color: '#e9d7ae', strength: 1 }, { pos: [0, 25.4, 0], size: [5, 1.6, 5], color: '#e9d7ae', strength: 1 });
  return { id, def: { id, blocks }, x, y, z, yaw: 0.3 };
}
/** Sideways spot beside the line: x is right of travel. */
export const beside = (s: number, x: number, lane: Lane = 'main') => { const f = frame(s, lane), [px, pz] = f.at(x, 0); return { x: px, z: pz, yaw: f.yaw }; };

/** True when a line of flight passes closer than `gap` to any block. Such a structure is left out. */
export function blocksRoute(p: StructurePlacement, route: Vector3[], gap: number): boolean {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  let r = 0;
  for (const b of p.def.blocks) r = Math.max(r, Math.abs(b.pos[0]) + Math.abs(b.pos[2]) + b.size[0] + b.size[2]);
  for (let i = 0; i < route.length - 1; i++) {
    const a = route[i], e = route[i + 1], len = a.distanceTo(e), n = Math.max(1, Math.ceil(len / 6));
    if (Math.sqrt((a.x - p.x) ** 2 + (a.z - p.z) ** 2) > r + gap + len) continue;
    for (let k = 0; k <= n; k++) {
      const wx = lerp(a.x, e.x, k / n) - p.x, y = lerp(a.y, e.y, k / n) - p.y, wz = lerp(a.z, e.z, k / n) - p.z, x = wx * c - wz * s, z = wx * s + wz * c;
      for (const b of p.def.blocks) if (Math.abs(x - b.pos[0]) < b.size[0] / 2 + gap && Math.abs(y - b.pos[1]) < b.size[1] / 2 + gap && Math.abs(z - b.pos[2]) < b.size[2] / 2 + gap) return true;
    }
  }
  return false;
}
