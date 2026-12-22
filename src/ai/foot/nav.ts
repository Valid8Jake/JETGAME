/**
 * Finding a way on foot. There is no map to prepare: spots 0.7 m apart are tried the first time someone
 * needs them and remembered, so stairs, roofs and rooms all work. After a blast the spots near what broke are forgotten.
 */
import { Vector3 } from '@/core/math';
import { STEP } from './body';
import type { Solids } from './solids';

export const CELL = 0.7;
export interface Node { x: number; y: number; z: number; pos: Vector3; next: (Node | null | undefined)[]; dead: boolean; /** Search bookkeeping. */ run: number; g: number; f: number; from: Node | null; shut: boolean }
export interface Search { done: boolean; path: Vector3[] | null; /** Reached the place asked for, not just near it. */ whole: boolean; goal: Vector3; dropped: boolean }
interface Job extends Search { start: Vector3; it: Generator<number> | null }
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const TRY = 3, MOST = 9000;

export function createNav(w: Solids) {
  const cols = new Map<number, Node[]>(), jobs: Job[] = [];
  let run = 0, version = 0, tried = 0;
  const key = (x: number, z: number) => (x + 32768) * 65536 + z + 32768;
  const spot = (x: number, z: number, y: number): Node => {
    const k = key(x, z);
    let l = cols.get(k);
    if (!l) cols.set(k, (l = []));
    for (const n of l) if (Math.abs(n.y - y) < 0.2) return n;
    const n: Node = { x, y, z, pos: new Vector3(x * CELL, y, z * CELL), next: [undefined, undefined, undefined, undefined], dead: false, run: 0, g: 0, f: 0, from: null, shut: false };
    l.push(n);
    return n;
  };
  /** Neighbour one spot over: null if a wall or a drop is in the way. */
  const next = (n: Node, i: number): Node | null => {
    const had = n.next[i];
    if (had !== undefined) return had;
    tried++;
    const [dx, dz] = DIRS[i], x = (n.x + dx) * CELL, z = (n.z + dz) * CELL, mid = w.floor(n.pos.x + dx * CELL * 0.5, n.y, n.pos.z + dz * CELL * 0.5, STEP);
    // Half way first: stairs climb more than one step in a whole spot.
    const y = mid === null ? null : w.floor(x, mid, z, STEP);
    const to = y !== null && w.clear(n.pos, x, y, z) ? spot(n.x + dx, n.z + dz, y) : null;
    return (n.next[i] = to);
  };
  const near = (p: Vector3): Node | null => {
    const cx = Math.round(p.x / CELL), cz = Math.round(p.z / CELL);
    let best: Node | null = null, spare: Node | null = null, far = 1e9;
    for (let r = 0; r < 3 && !best; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      const x = (cx + i) * CELL, z = (cz + j) * CELL, y = w.floor(x, p.y + 0.1, z, 1.2);
      if (y === null) continue;
      const d = Math.hypot(x - p.x, z - p.z) + (w.clear(p, x, y, z) ? 0 : 3);
      if (d >= far) continue;
      const n = spot(cx + i, cz + j, y);
      // Half inside a door post or a crate, with no way off it: the next spot over will do better.
      if (!DIRS.some((_, k) => next(n, k))) { spare ??= n; continue; }
      far = d; best = n;
    }
    return best ?? spare;
  };
  function* find(j: Job): Generator<number> {
    const from = near(j.start), to = near(j.goal);
    if (!from) { j.done = true; return; }
    const me = ++run, heap: Node[] = [], ver = version;
    const h = (n: Node) => { const a = Math.abs(n.pos.x - j.goal.x), b = Math.abs(n.pos.z - j.goal.z); return Math.max(a, b) + 0.41 * Math.min(a, b) + Math.abs(n.y - j.goal.y) * 0.5; };
    const push = (n: Node) => { let i = heap.push(n) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p].f <= n.f) break; heap[i] = heap[p]; i = p; } heap[i] = n; };
    const pop = () => {
      const top = heap[0], n = heap.pop()!;
      if (heap.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1].f < heap[c].f) c++; if (heap[c].f >= n.f) break; heap[i] = heap[c]; i = c; } heap[i] = n; }
      return top;
    };
    const open = (n: Node, g: number, by: Node | null) => {
      if (n.run === me && n.g <= g) return;
      n.run = me; n.g = g; n.f = g + h(n); n.from = by; n.shut = false; push(n);
    };
    open(from, 0, null);
    let best = from, bestH = h(from), seen = 0;
    while (heap.length && seen < MOST) {
      const n = pop();
      if (n.shut) continue;
      n.shut = true; seen++;
      if (n === to) { best = n; j.whole = true; break; }
      const near = h(n);
      if (near < bestH) { best = n; bestH = near; }
      const before = tried;
      for (let i = 0; i < 4; i++) {
        const a = next(n, i);
        // A spot with something beside it costs a little more, so paths keep off the walls.
        if (a) open(a, n.g + CELL * (a.next.includes(null) ? 1.25 : 1), n);
        const b = next(n, (i + 1) % 4);
        if (a && b) { const c = next(a, (i + 1) % 4); if (c && next(b, i) === c) open(c, n.g + CELL * 1.41, n); }
      }
      yield 1 + (tried - before) * TRY;
      // Something broke: start again.
      if (ver !== version) { j.it = find(j); return; }
    }
    const back: Vector3[] = [];
    for (let n: Node | null = best; n; n = n.from) back.push(n.pos);
    back.reverse();
    j.path = pull(j.start, back, j.whole ? j.goal : null); j.done = true;
  }
  /** Leave out the corners nobody would walk. */
  const pull = (start: Vector3, pts: Vector3[], end: Vector3 | null): Vector3[] => {
    if (end && pts.length && w.clear(pts[pts.length - 1], end.x, pts[pts.length - 1].y, end.z)) pts.push(new Vector3(end.x, pts[pts.length - 1].y, end.z));
    const out: Vector3[] = [];
    let at = start, i = 0;
    while (i < pts.length) {
      let k = i;
      for (let s = 8; s >= 1; s = s >> 1) if (i + s < pts.length && straight(at, pts[i + s])) { k = i + s; break; }
      out.push(pts[k]); at = pts[k]; i = k + 1;
    }
    return out;
  };
  const straight = (a: Vector3, b: Vector3): boolean => {
    if (Math.abs(a.y - b.y) > 0.3 || !w.clear(a, b.x, b.y, b.z)) return false;
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.5);
    for (let i = 1; i < n; i++) { const f = w.floor(a.x + ((b.x - a.x) * i) / n, Math.max(a.y, b.y), a.z + ((b.z - a.z) * i) / n, 0.8); if (f === null) return false; }
    return true;
  };
  return {
    get version() { return version; },
    near, next, clear: w.clear,
    ask(start: Vector3, goal: Vector3): Search { const j: Job = { start: start.clone(), goal: goal.clone(), it: null, done: false, path: null, whole: false, dropped: false }; jobs.push(j); return j; },
    /** One search at a time, a set amount of work each tick. Counted, not timed, so it runs the same every time. */
    work(budget = 700) {
      while (budget > 0 && jobs.length) {
        const j = jobs[0];
        if (j.dropped || j.done) { jobs.shift(); continue; }
        const r = (j.it ??= find(j)).next();
        budget -= r.done ? 20 : r.value;
      }
    },
    /** Spots within `reach` metres' walk, nearest first. */
    around(p: Vector3, reach: number, most = 260): Node[] {
      const from = near(p);
      if (!from) return [];
      const far = new Map<Node, number>([[from, 0]]), out = [from];
      for (let i = 0; i < out.length && out.length < most; i++) for (let d = 0; d < 4; d++) {
        const a = next(out[i], d), g = far.get(out[i])! + CELL;
        if (a && !far.has(a) && g <= reach) { far.set(a, g); out.push(a); }
      }
      return out;
    },
    /** Forget everything within r of p. */
    forget(p: { x: number; y: number; z: number }, r: number) {
      version++;
      const R = r + CELL * 1.5, lo = (v: number) => Math.floor((v - R) / CELL), hi = (v: number) => Math.ceil((v + R) / CELL);
      for (let x = lo(p.x); x <= hi(p.x); x++) for (let z = lo(p.z); z <= hi(p.z); z++) {
        const l = cols.get(key(x, z));
        if (!l) continue;
        for (const n of l) n.next.fill(undefined);
        // The floor itself may have gone or moved. Paths already planned are planned again.
        const keep = l.filter((n) => { const f = w.floor(n.pos.x, n.y, n.pos.z, STEP); return !(n.dead = f === null || Math.abs(f - n.y) > 0.1); });
        if (keep.length) cols.set(key(x, z), keep); else cols.delete(key(x, z));
      }
    },
    size: () => { let n = 0; for (const l of cols.values()) n += l.length; return n; },
  };
}
export type Nav = ReturnType<typeof createNav>;
