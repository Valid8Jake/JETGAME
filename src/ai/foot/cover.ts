/** Picking something to hide behind. Asked again whenever the world changes, so a wall that has gone is no cover. */
import type { Game, Soldier } from '@/contracts';
import { Vector3 } from '@/core/math';
import { hash2 } from '@/core/noise';
import { wayClear } from './body';
import type { Nav, Node } from './nav';
import { open } from './sight';

export interface Cover {
  at: Vector3;
  /** 'over' = stand up to shoot. 'side' = step out to `peek`. */
  how: 'over' | 'side'; peek: Vector3;
}
const a = new Vector3(), b = new Vector3();
const from = (p: Vector3, y: number, out: Vector3) => out.set(p.x, p.y + y, p.z);
/** Hidden from `eye` when low. Checks both shoulders, so a lamp post does not count. */
export function hides(g: Game, at: Vector3, eye: Vector3): boolean {
  const dx = eye.x - at.x, dz = eye.z - at.z, l = Math.hypot(dx, dz) || 1, sx = (-dz / l) * 0.22, sz = (dx / l) * 0.22;
  for (const s of [-1, 1]) { b.set(at.x + sx * s, at.y + 0.7, at.z + sz * s); if (open(g, b, eye)) return false; }
  return !open(g, from(at, 1.0, b), eye);
}
export function coverAt(g: Game, n: Node, eye: Vector3, nav: Nav): Cover | null {
  if (!hides(g, n.pos, eye)) return null;
  if (open(g, from(n.pos, 1.55, a), eye)) return { at: n.pos.clone(), how: 'over', peek: n.pos.clone() };
  // Tall cover: is there a clear view one or two steps to either side?
  const dx = eye.x - n.pos.x, dz = eye.z - n.pos.z, side = Math.abs(dx) > Math.abs(dz) ? [1, 3] : [0, 2];
  for (const i of side) {
    const p = nav.next(n, i), q = p && nav.next(p, i);
    for (const k of [p, q]) if (k && open(g, from(k.pos, 1.55, a), eye) && wayClear(g.world, n.pos, k.pos.x, k.pos.y, k.pos.z)) return { at: n.pos.clone(), how: 'side', peek: k.pos.clone() };
  }
  return null;
}
export interface CoverWish { eye: Vector3; reach: number; /** Best distance from the threat. */ range: number; taken: Vector3[]; leash?: { at: Vector3; r: number }; seed: number }
export function findCover(g: Game, nav: Nav, me: Soldier, o: CoverWish): Cover | null {
  const all = nav.around(me.pos, o.reach).filter((n) => {
    if (!n.next.includes(null) || (o.leash && Math.hypot(n.pos.x - o.leash.at.x, n.pos.z - o.leash.at.z) > o.leash.r)) return false;
    return !o.taken.some((t) => t.distanceTo(n.pos) < 1.6);
  });
  const cost = (n: Node) => {
    const d = Math.hypot(n.pos.x - o.eye.x, n.pos.z - o.eye.z);
    return n.pos.distanceTo(me.pos) + Math.abs(d - o.range) * 0.6 + (d < 5 ? 15 : 0) + hash2(n.x, n.z, o.seed) * 3;
  };
  const list = all.map((n) => ({ n, k: cost(n) })).sort((x, y) => x.k - y.k);
  let best: Cover | null = null, low = 1e9, tried = 0;
  for (const { n, k } of list) {
    if (k > low || tried++ > 34) break;
    const v = coverAt(g, n, o.eye, nav);
    if (v && k + (v.how === 'side' ? 1.5 : 0) < low) { low = k + (v.how === 'side' ? 1.5 : 0); best = v; }
  }
  return best;
}
/** Still good against someone at `eye`? */
export const stillCover = (g: Game, v: Cover, eye: Vector3) => hides(g, v.at, eye);
