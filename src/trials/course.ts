/** Turns a level into a real course: the line, the gates and what the map must build. Same level, same course, always. */
import { Vector3 } from 'three';
import type { LevelSpec, StructurePlacement, TrialLevel } from '@/contracts';
import { clamp, smoothstep } from '@/core/math';
import { hash2 } from '@/core/noise';
import { maps } from '@/world';
import { CANYON, canyonAt } from '@/world/kits/canyon';
import { dressing } from './dressing';
import type { Leg, Level } from './levels';
import { drawPath, Line, simplify } from './path';

export interface Gate {
  pos: Vector3; dir: Vector3; radius: number;
  /** Bank the jet needs, radians. Only on slots. */
  roll?: number;
  /** Metres along the line. */
  s: number;
  /** The same gate down the short cut. Either one counts. */
  alt?: Gate;
}
export interface Course {
  level: Level; leg: number; spec: LevelSpec;
  /** Middle of the course from the run-in to well past the last gate. */
  line: Line;
  /** Clear metres each side of the line at each of its points. */
  half: number[];
  /** Where on the line the clock starts, and where the last gate is. */
  start: number; end: number;
  gates: Gate[];
  /** The line down the short cut, for the test pilot. */
  cut?: { line: Line; half: number[] };
  gusts: Gust[];
}
/** Wind that always blows in the same place. `side` is metres a second, + pushes right. */
export interface Gust { from: number; to: number; side: number; up: number }

const RUN_IN = 1000, RUN_OUT = 1300, STEP = 20, UP = new Vector3(0, 1, 0);
const cache = new Map<string, Course>();

export function courseOf(level: Level, leg = 0): Course {
  const key = `${level.id}/${leg}`;
  let c = cache.get(key);
  if (!c) cache.set(key, (c = build(level, leg)));
  return c;
}

function build(level: Level, legIndex: number): Course {
  const leg = level.legs[legIndex], seed = 100 + level.n * 10 + legIndex;
  const centre = leg.map === 'canyon' ? canyonCentre(leg) : drawnCentre(leg);
  const spec: LevelSpec = { map: leg.map, seed: 7, night: level.rules.includes('night') };
  // The canyon is one fixed place that is already clear. The other maps make room along the route.
  if (leg.map !== 'canyon') { spec.route = simplify(centre.p, 1.5).map((q) => q.clone()); spec.routeWidth = leg.width; }
  const base = maps.get(leg.map).create(spec).base, floor = (x: number, z: number) => Math.max(0, base(x, z));
  if (leg.hover !== undefined) settle(centre.p, floor, leg.hover);
  else if (leg.lift) for (const q of centre.p) q.y += leg.lift;
  // Downhill all the way, or nearly: fly out over the hollows, not down into them and up again.
  if (level.rules.includes('chase')) for (let i = centre.p.length - 2; i >= 0; i--) centre.p[i].y = Math.max(centre.p[i].y, centre.p[i + 1].y - 0.06 * STEP);
  const line = new Line(centre.p), start = line.s[Math.round(RUN_IN / STEP)], end = start + leg.length;
  const first = Math.min(700, leg.length / leg.gates), gates: Gate[] = [];
  const place = (l: Line, half: number[], s: number, k: number, radius: number, sway = leg.sway): Gate => {
    const dir = l.dir(s), side = new Vector3().crossVectors(dir, UP).normalize(), pos = l.at(s);
    // Left, right, left, right, never twice the same amount. The last gate is dead centre.
    const last = k === leg.gates - 1, amount = last ? 0 : 0.45 + 0.55 * hash2(k, 1, seed), wide = half[l.index(s)];
    // Tunnel roofs curve down at the sides, so gates there stay near the middle.
    const tight = leg.map === 'canyon' && wide < 45, room = tight ? 4 : Math.max(0, wide - radius - 6);
    pos.addScaledVector(side, clamp((k % 2 ? 1 : -1) * sway * amount, -room, room));
    pos.y += last || tight ? 0 : leg.bob * (hash2(k, 2, seed) * 2 - 1);
    pos.y = Math.max(pos.y, floor(pos.x, pos.z) + Math.min(radius + 3, level.rules.includes('ceiling') ? 16 : 30));
    return { pos, dir: dir.clone(), radius, s };
  };
  for (let k = 0; k < leg.gates; k++) {
    const s = start + (leg.gates === 1 ? leg.length : first + ((leg.length - first) * k) / (leg.gates - 1));
    gates.push(place(line, centre.half, Math.min(s, end), k, leg.radius));
  }
  // Slots lean the way the course bends, so the pull that holds you in also turns you.
  if (level.id === 'knife-edge') gates.forEach((g, k) => { const a = line.dir(g.s - 60), b = line.dir(g.s + 60); g.roll = (a.x * b.z - a.z * b.x > 0 ? 1 : -1) * (Math.PI / 2) * (0.86 + 0.14 * hash2(k, 4, seed)); });
  let cut: Course['cut'];
  if (leg.shortCut) {
    const way = canyonCentre(leg, true);
    settle(way.p, floor, leg.hover!);
    const l = new Line(way.p), [a, b] = CANYON.split, from = start + a - leg.from!, to = start + b - leg.from!, inside = gates.filter((g) => g.s > from && g.s < to);
    inside.forEach((g, i) => { g.alt = place(l, way.half, from + (CANYON.cutLength * (i + 1)) / (inside.length + 1), i, leg.radius * 0.8, 5); });
    cut = { line: l, half: way.half };
  }
  const gusts: Gust[] = [];
  if (level.rules.includes('wind')) for (let k = 0; k < 11; k++) {
    const from = start + 900 + (k * (leg.length - 1500)) / 11 + 300 * hash2(k, 5, seed);
    gusts.push({ from, to: from + 420 + 260 * hash2(k, 6, seed), side: (hash2(k, 7, seed) < 0.5 ? -1 : 1) * (26 + 16 * hash2(k, 8, seed)), up: 10 * (hash2(k, 9, seed) - 0.6) });
  }
  const c: Course = { level, leg: legIndex, spec, line, half: centre.half, start, end, gates, cut, gusts };
  const extra: StructurePlacement[] = dressing(c);
  if (extra.length) spec.structures = extra;
  return c;
}

/** Islands and snow: the recipe, with a straight run-in before the start line and a run-out after the last gate. */
function drawnCentre(leg: Leg): { p: Vector3[]; half: number[] } {
  const p = drawPath(leg.recipe!, leg.start!, leg.length, STEP), n = p.length - 1, out: Vector3[] = [];
  const more = (a: { x: number; z: number; y: number }, b: { x: number; z: number }, i: number, y: number) => new Vector3(a.x + (a.x - b.x) * i, y, a.z + (a.z - b.z) * i);
  for (let i = Math.round(RUN_IN / STEP); i > 0; i--) out.push(more(p[0], p[1], i, p[0].y));
  for (const q of p) out.push(new Vector3(q.x, q.y, q.z));
  for (let i = 1; i <= RUN_OUT / STEP; i++) out.push(more(p[n], p[n - 1], i, p[n].y));
  return { p: out, half: out.map(() => leg.width) };
}

function canyonCentre(leg: Leg, cut = false): { p: Vector3[]; half: number[] } {
  const p: Vector3[] = [], half: number[] = [], sign = leg.back ? -1 : 1, L = CANYON.length, [a, b] = CANYON.split;
  const total = RUN_IN + leg.length + RUN_OUT - (cut ? b - a - CANYON.cutLength : 0);
  for (let d = 0; d <= total; d += STEP) {
    let s = leg.from! + sign * (d - RUN_IN), lane: 'main' | 'cut' = 'main';
    if (cut && s > a) { if (s < a + CANYON.cutLength) { s -= a; lane = 'cut'; } else s += b - a - CANYON.cutLength; }
    const q = canyonAt(clamp(s, 0, L), lane);
    // Past either mouth of the canyon, carry straight on.
    if (s < 0) q.pos.addScaledVector(q.dir, s); else if (lane === 'main' && s > L) q.pos.addScaledVector(q.dir, s - L);
    p.push(q.pos); half.push(q.half);
  }
  return { p, half };
}

/** Lift the line to `hover` metres over the highest ground near it, smoothly enough to fly. */
function settle(p: Vector3[], floor: (x: number, z: number) => number, hover: number) {
  const top = p.map((q, i) => {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
    let h = -1e9;
    for (const o of [-16, 0, 16]) h = Math.max(h, floor(q.x + nx * o, q.z + nz * o));
    return h;
  });
  const wide = top.map((_, i) => { let h = -1e9; for (let j = Math.max(0, i - 3); j <= Math.min(top.length - 1, i + 3); j++) h = Math.max(h, top[j]); return h; });
  let y = wide;
  for (let pass = 0; pass < 3; pass++) y = y.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - 4); j <= Math.min(y.length - 1, i + 4); j++) { s += y[j]; n++; } return s / n; });
  p.forEach((q, i) => { q.y = Math.max(y[i], top[i]) + hover; });
}

/** Wind at a distance along the line. */
export function windAt(c: Course, s: number, out: Vector3): Vector3 {
  out.set(0, 0, 0);
  for (const g of c.gusts) {
    if (s < g.from || s > g.to) continue;
    const k = smoothstep(g.from, g.from + 90, s) * (1 - smoothstep(g.to - 90, g.to, s)), d = c.line.dir(s);
    out.set(-d.z, 0, d.x).multiplyScalar(g.side * k); out.y = g.up * k;
  }
  return out;
}

/** The shape the shared contracts describe, for anyone outside this folder. */
export const asTrial = (c: Course): TrialLevel => ({
  n: c.level.n, name: c.level.name, tier: c.level.tier, map: c.spec.map, seed: c.spec.seed, laps: 1, rules: c.level.rules, medals: c.level.medals,
  gates: c.gates.map((g) => ({ pos: g.pos, dir: g.dir, radius: g.radius, roll: g.roll })),
});

/** Course map for the menu: the real line seen from above, turned to run left to right in a 400 x 200 box. */
export function courseMap(level: Level): string {
  const strokes = level.legs.map((_, i) => { const c = courseOf(level, i); return c.line.p.filter((_, k) => c.line.s[k] >= c.start && c.line.s[k] <= c.end && k % 4 === 0); });
  const w = 340 / strokes.length;
  return strokes.map((p, i) => {
    const a = p[0], b = p[p.length - 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, cx = (b.x - a.x) / l, cz = (b.z - a.z) / l;
    const q = p.map((v) => [(v.x - a.x) * cx + (v.z - a.z) * cz, -(v.x - a.x) * cz + (v.z - a.z) * cx]);
    const x0 = Math.min(...q.map((v) => v[0])), x1 = Math.max(...q.map((v) => v[0])), y0 = Math.min(...q.map((v) => v[1])), y1 = Math.max(...q.map((v) => v[1]));
    const k = Math.min((w - (strokes.length > 1 ? 24 : 0)) / (x1 - x0), 156 / (y1 - y0));
    const ox = 30 + w * (i + 0.5) - (k * (x0 + x1)) / 2, oy = 100 - (k * (y0 + y1)) / 2;
    return 'M' + q.map((v) => `${(ox + v[0] * k).toFixed(1)} ${(oy + v[1] * k).toFixed(1)}`).join('L');
  }).join('');
}
