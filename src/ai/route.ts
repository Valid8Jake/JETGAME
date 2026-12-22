/** The racing line: a smooth path through gates or route points, how fast each bit can be flown, and a pilot for it. */
import type { Game, Input, JetState, World } from '@/contracts';
import { clamp, Vector3 } from '@/core/math';
import { DEG } from '@/core/units';
import { SPECS } from '@/flight';
import { avoid, holdSpeed, newDodge, steer, swing } from './steer';

export interface RoutePoint {
  pos: Vector3;
  /** Way through it. Left out: toward the next point. */
  dir?: Vector3;
  /** Metres. The line may cut the point by a little over half this. */
  radius?: number;
  /** Bank to hold through it, radians, + right. Math.PI = inverted. */
  roll?: number;
}
export interface RouteOptions {
  /** Joins the last point back to the first. */
  loop?: boolean;
  /** How far the line may stray from the middle between points. Default 25 m. */
  width?: number;
  /** Lowest height over the ground, metres. Default 12. */
  floor?: number;
  /** Highest height over the ground, for flying under radars. */
  ceiling?: number;
}
export interface Line { at: Vector3[]; bend: Float64Array; roll: (number | undefined)[]; loop: boolean; length: number; step: number }

const STEP = 12;
export function buildLine(world: World, pts: RoutePoint[], o: RouteOptions = {}): Line {
  const loop = !!o.loop && pts.length > 2, n = pts.length, width = o.width ?? 25, floor = o.floor ?? 12;
  const get = (i: number) => pts[loop ? (i + n) % n : clamp(i, 0, n - 1)];
  const at: Vector3[] = [], roll: Line['roll'] = [], pins = new Map<number, number>();
  if (n === 1) at.push(pts[0].pos.clone());
  const tangent = (i: number, len: number) => {
    const p = get(i);
    return p.dir ? p.dir.clone().normalize().multiplyScalar(len) : get(i + 1).pos.clone().sub(get(i - 1).pos).normalize().multiplyScalar(len);
  };
  for (let i = 0; i < (loop ? n : n - 1); i++) {
    const a = get(i), b = get(i + 1), len = a.pos.distanceTo(b.pos), k = Math.max(2, Math.round(len / STEP)), ta = tangent(i, len), tb = tangent(i + 1, len);
    pins.set(at.length, i);
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      at.push(new Vector3().addScaledVector(a.pos, 2 * t3 - 3 * t2 + 1).addScaledVector(ta, t3 - 2 * t2 + t).addScaledVector(b.pos, 3 * t2 - 2 * t3).addScaledVector(tb, t3 - t2));
    }
  }
  if (!loop && n > 1) { pins.set(at.length, n - 1); at.push(pts[n - 1].pos.clone()); }
  const N = at.length, mid = at.map((p) => p.clone()), idx = (i: number) => (loop ? (i + N) % N : clamp(i, 0, N - 1));
  const stiff = new Uint8Array(N), off = new Vector3();
  const lift = () => {
    for (let i = 0; i < N; i++) {
      const p = at[i], h = Math.max(world.height(p.x, p.z), world.height(p.x + 10, p.z), world.height(p.x - 10, p.z), world.height(p.x, p.z + 10), world.height(p.x, p.z - 10));
      if (p.y < h + floor) p.y = h + floor;
      if (o.ceiling !== undefined) p.y = Math.min(p.y, Math.max(world.height(p.x, p.z) + o.ceiling, h + 6));
    }
  };
  const hold = () => {
    for (let i = 0; i < N; i++) {
      const pin = pins.get(i), r = pin !== undefined ? Math.max(0, Math.min((get(pin).radius ?? width) * 0.55, (get(pin).radius ?? width) - 8)) : stiff[i] ? 0 : width;
      off.copy(at[i]).sub(mid[i]);
      const d = off.length();
      if (d > r) at[i].copy(mid[i]).addScaledVector(off, r / d);
    }
  };
  // Straighten: take the bend out at large scale first, then finer, always inside the gates.
  const next = at.map((p) => p.clone());
  const smooth = (rounds: number) => {
    for (const k of [16, 8, 4, 2, 1]) {
      for (let it = 0; it < rounds; it++) {
        for (let i = 0; i < N; i++) {
          if (!loop && (i < k * 2 || i >= N - k * 2)) { next[i].copy(at[i]); continue; }
          next[i].copy(at[i]).multiplyScalar(1 - 6 * 0.1)
            .addScaledVector(at[idx(i - k)], 0.4).addScaledVector(at[idx(i + k)], 0.4).addScaledVector(at[idx(i - 2 * k)], -0.1).addScaledVector(at[idx(i + 2 * k)], -0.1);
        }
        for (let i = 0; i < N; i++) at[i].copy(next[i]);
        hold();
      }
      lift(); hold();
    }
  };
  if (N > 4) {
    smooth(30);
    // Where cutting the corner runs into something, go back to the middle there.
    for (let go = 0; go < 4; go++) {
      let bad = false;
      for (let i = 0; i + 1 < N + (loop ? 1 : 0); i++) {
        if (!world.sweep(at[i], at[idx(i + 1)], 7)) continue;
        bad = true;
        for (let k = -5; k <= 6; k++) { const j = idx(i + k); if (stiff[j] || go > 2) { if (!pins.has(j)) mid[j].y += 5; } stiff[j] = 1; }
      }
      if (!bad) break;
      hold(); smooth(8);
    }
  }
  // A sudden hill in the way: start climbing well before it and round off the top.
  const raised = new Float64Array(N), turns = loop ? 2 : 1;
  const ease = (i: number, j: number) => { const y = at[j].y - 0.38 * Math.hypot(at[i].x - at[j].x, at[i].z - at[j].z); if (at[i].y < y) { raised[i] += y - at[i].y; at[i].y = y; } };
  for (let k = turns * N - 2; k >= 0; k--) if (loop || k + 1 < N) ease(idx(k), idx(k + 1));
  for (let k = 1; k < turns * N; k++) ease(idx(k), idx(k - 1));
  for (let it = 0; it < 12; it++) for (let i = 0; i < N; i++) {
    let near = 0;
    for (let k = -4; k <= 4; k++) near = Math.max(near, raised[idx(i + k)]);
    if (near > 1) at[i].y = Math.max(at[i].y, (at[idx(i - 2)].y + at[idx(i + 2)].y + at[i].y) / 3);
  }
  // How sharply it turns, radians a metre.
  const bend = new Float64Array(N), a = new Vector3(), b = new Vector3();
  let length = 0;
  for (let i = 0; i < N; i++) {
    a.copy(at[i]).sub(at[idx(i - 3)]); b.copy(at[idx(i + 3)]).sub(at[i]);
    const la = a.length(), lb = b.length();
    bend[i] = la > 1 && lb > 1 ? Math.acos(clamp(a.dot(b) / (la * lb), -1, 1)) / ((la + lb) / 2) : 0;
    if (i || loop) length += at[i].distanceTo(at[idx(i - 1)]);
    roll.push(undefined);
  }
  // Roll for a gate before it and hold until just past it.
  for (const [i, pin] of pins) { const want = get(pin).roll; if (want !== undefined) for (let k = -16; k <= 3; k++) if (loop || (i + k >= 0 && i + k < N)) roll[idx(i + k)] = want; }
  return { at, bend, roll, loop, length, step: length / Math.max(1, N) };
}

export interface Pace {
  /** Share of the jet's turn rate to plan corners with, 0.4 careful .. 1.2 on the limit. */
  nerve: number;
  /** How far ahead to aim, seconds. */
  look: number;
  /** Boost to have in hand before lighting it again, 0..100. */
  save: number;
  /** Fastest it will go, m/s. */
  top?: number;
}
export interface Follower {
  /** Metres along the line, and laps done. */
  along(): number; laps: number; done: boolean;
  think(g: Game, me: JetState, out: Input, wobble?: { h: number; v: number }): void;
}
export function createFollower(line: Line, pace: Pace): Follower {
  const { at, bend, loop } = line, N = at.length, idx = (i: number) => (loop ? ((i % N) + N) % N : clamp(i, 0, N - 1));
  const last = new Vector3(1e9, 0, 0), to = new Vector3(), d = new Vector3(), dodge = newDodge();
  let i = -1, limit: Float64Array | null = null, limitKey = '', burning = false;
  const advance = (from: number, p: Vector3, most: number) => {
    let best = from, low = Infinity;
    for (let k = 0; k <= most; k++) { const q = at[idx(from + k)].distanceToSquared(p); if (q < low) { low = q; best = from + k; } }
    return best;
  };
  /** Fastest safe speed everywhere, given that slowing down takes room. */
  const plan = (g: Game, me: JetState) => {
    const spec = SPECS[me.loadout.jet], key = `${me.loadout.jet}${g.rules.brake}`;
    if (limit && key === limitKey) return limit;
    limitKey = key; limit = new Float64Array(N);
    const rate = spec.turn * DEG * 1.4 * pace.nerve, slowest = spec.cruise * (g.rules.brake ? 0.42 : 0.56), top = Math.min(pace.top ?? 1e9, spec.boost);
    for (let k = 0; k < N; k++) limit[k] = clamp(rate / Math.max(1e-6, bend[k]), slowest, top);
    for (let k = (loop ? 2 : 1) * N - 2; k >= 0; k--) {
      const n = limit[idx(k + 1)], slow = g.rules.brake ? 0.85 * (n - spec.cruise * 0.35) : 0.3 * (n - spec.cruise * 0.55);
      limit[idx(k)] = Math.min(limit[idx(k)], Math.sqrt(n * n + 2 * Math.max(4, slow) * line.step));
    }
    return limit;
  };
  /**
   * Point the nose the way the line will be going by the time the jet has slid round to it, and lean
   * back toward the line by how far off it is. Holds a tight gate better than chasing a point does.
   */
  const lead = (p: Vector3, speed: number, from: number, out: Vector3) => {
    const k = advance(from, p, 40), a = idx(k), near = at[a], fore = at[idx(k + 1)];
    if (N < 2) { out.copy(near).sub(p).normalize(); return; }
    const j = k + (speed * pace.look) / line.step, j0 = Math.floor(j), t = j - j0;
    way(j0, out).multiplyScalar(1 - t).addScaledVector(way(j0 + 1, to), t).normalize();
    // Nearest place on the line, between samples.
    const seg = to.copy(fore).sub(near), len = seg.lengthSq(), u = len > 0 ? clamp(((p.x - near.x) * seg.x + (p.y - near.y) * seg.y + (p.z - near.z) * seg.z) / len, 0, 1) : 0;
    to.multiplyScalar(u).add(near).sub(p);
    const off = to.length();
    if (off > 1e-3) out.addScaledVector(to, Math.min(off / (speed * 0.33 + 8), 2.5) / off).normalize();
  };
  const way = (k: number, out: Vector3) => {
    const a = loop ? idx(k) : clamp(k, 0, N - 2);
    return out.copy(at[idx(a + 1)]).sub(at[a]).normalize();
  };
  const self: Follower = {
    laps: 0, done: false,
    along: () => (i < 0 ? 0 : idx(i) * line.step),
    think(g, me, out, wobble) {
      if (i < 0 || last.distanceTo(me.pos) > 200) {
        // First look, or put back somewhere else: join at the nearest place.
        const was = i;
        i = 0;
        at.forEach((p, k) => { if (p.distanceToSquared(me.pos) < at[i].distanceToSquared(me.pos)) i = k; });
        if (was < 0) self.laps = 0;
        self.done = false; burning = false;
      }
      last.copy(me.pos);
      const spec = SPECS[me.loadout.jet], was = i, max = plan(g, me);
      i = advance(i, me.pos, 30);
      if (loop && i >= N) { i -= N; self.laps++; }
      if (!loop && i >= N - 1 && was < N) self.done = true;
      const line0 = i, off = at[idx(i)].distanceTo(me.pos);
      const pick = (p: Vector3, o: Vector3) => { lead(p, me.speed, line0, o); if (wobble) swing(o, wobble.h, wobble.v); };
      pick(me.pos, d);
      // What lies past the end of the course is not this pilot's business yet.
      const left = loop ? Infinity : ((N - 1 - i) * line.step) / Math.max(60, me.speed);
      const danger = avoid(g, me, dodge, pick, clamp(left - 0.05, 0.3, 1.3));
      if (danger) swing(d, dodge.h, dodge.v);
      let want = max[idx(i + 1)];
      if (off > 40) want = Math.min(want, spec.cruise * 1.1);
      if (danger) want = Math.min(want, spec.cruise * 0.7);
      // Boost in long burns: refilling only starts 0.8 s after letting go.
      const open = want > spec.cruise * 1.12 && max[idx(i + Math.round((me.speed * 0.8) / line.step))] > spec.cruise * 1.08;
      if (burning ? me.boost <= 1 || want < me.speed - 2 : open && me.boost >= pace.save) burning = !burning;
      holdSpeed(g, me, want, out, burning);
      if (burning && want > me.speed) { out.boost = true; out.throttle = 1; }
      steer(me, d, out, danger ? undefined : line.roll[idx(i + Math.round((me.speed * 0.15) / line.step))]);
    },
  };
  return self;
}
