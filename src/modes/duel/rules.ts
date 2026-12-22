/** The six kinds of 1v1. Each is one row of settings; what only one of them does is in duel.ts under its id. */
import type { DuelRule, WeaponId } from '@/contracts';
import { ALL } from '@/core/unlock';

export interface RuleDef {
  id: DuelRule; name: string; blurb: string;
  /** Open to players. `?all` in the address opens the rest. */
  stage1: boolean;
  /** Points that win the match. Cat and mouse is won on time instead. */
  goal: number;
  /** Seconds out after going down. Null: one life, and going down ends the round. */
  respawn: number | null;
  /** Seconds after coming back when nothing can hurt you. */
  protect: number;
  /** Metres between the two at a head-on start. */
  gap: number;
}
const r = (id: DuelRule, name: string, blurb: string, goal: number, o: Partial<RuleDef> = {}): RuleDef => ({ id, name, blurb, goal, stage1: true, respawn: 2, protect: 3, gap: 7200, ...o });
/** Names and lines from design/screens/Duel.dc.html. */
export const RULES: RuleDef[] = [
  r('classic', 'Classic', 'Head-on start. First to 5.', 5),
  r('guns', 'Guns only', 'No missiles, no flares. Pure flying.', 5),
  r('catmouse', 'Cat and mouse', 'One runs the canyon, one hunts. Then swap.', Infinity, { protect: 1 }),
  r('ladder', 'Weapon ladder', 'Every kill hands you the next weapon.', 6, { stage1: ALL }), // Waits for the long lance, swarm pod and rocket pod.
  r('ring', 'Shrinking ring', 'Stay inside the circle as it closes.', 3, { respawn: null, protect: 0, gap: 6000 }),
  r('joust', 'Joust', 'One pass, one shot, turn around, again.', 3, { respawn: null, protect: 0, gap: 5000 }),
];

/** Weapon ladder, step by step. Null is the gun alone. */
export const LADDER: (WeaponId | null)[] = ['long', 'radar', 'heat', 'swarm', 'rocket', null];

/** Cat and mouse: the longest a run can last, seconds, and how many pairs of runs before it is a draw. */
export const RUN = 90, PAIRS = 2;
/** Highest the mouse may fly: over the ground, or over the river in the canyon, metres. Longer than LOW_FOR seconds above it and it is caught. */
export const LOW = 180, RIM = 170, LOW_FOR = 5;
/** Seconds at the start of a run when nothing can hurt the mouse. */
export const HEAD = 5;

/** Shrinking ring: first radius, seconds for each halving, and hull lost per second outside it. */
const RING = 4000, HALVE = 40, CLOSING = 14;
export const RING_HURT = 14;
/** Radius `t` seconds into a round. It stands still, then closes to half over the last part of each 40 s. */
export function ringAt(t: number): number {
  const n = Math.floor(Math.max(0, t) / HALVE), u = Math.min(1, Math.max(0, Math.max(0, t) - n * HALVE - (HALVE - CLOSING)) / CLOSING);
  return RING * 0.5 ** (n + u);
}
/** True while the wall is moving. */
export const ringMoves = (t: number) => Math.max(0, t) % HALVE > HALVE - CLOSING - 4;
