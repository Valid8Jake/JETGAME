import type { Game, JetState, Target, Team } from '@/contracts';
import { SPECS } from '@/flight/specs';
import { clamp, forwardOf, Vector3 } from '@/core/math';
import { DEG } from '@/core/units';
import { isSafe } from './rules';

export const TICK = 1 / 60;
export const GUN = { rate: 18, range: 900, speed: 1500, damage: 4, spread: 0.22 * DEG };
/** Bombs fall faster than real ones, so a drop is judged in seconds and not in kilometres. */
export const BOMB_G = 20;
export const LOCK_CONE = 14 * DEG;
export const LASER_RANGE = 4000;
const ZERO = new Vector3(), UP = new Vector3(0, 1, 0);

/** Something that can be shot at: a jet or a ground target. */
export interface Mark { id: string; team: Team; pos: Vector3; vel: Vector3; radius: number; jet?: JetState; target?: Target }
export function markOf(g: Game, id: string | null | undefined): Mark | null {
  if (!id) return null;
  const j = g.jets.get(id);
  if (j) return j.alive && !isSafe(j) ? jetMark(j) : null;
  const t = g.targets.get(id);
  return t && t.hull > 0 ? targetMark(t) : null;
}
const jetMark = (j: JetState): Mark => ({ id: j.id, team: j.team, pos: j.pos, vel: j.vel, radius: SPECS[j.loadout.jet].halfSpan * 0.75, jet: j });
const targetMark = (t: Target): Mark => ({ id: t.id, team: t.team, pos: t.pos, vel: ZERO, radius: t.radius, target: t });
export function* enemies(g: Game, team: Team, air: boolean, ground: boolean): Generator<Mark> {
  if (air) for (const j of g.jets.values()) if (j.team !== team && j.alive && !isSafe(j)) yield jetMark(j);
  if (ground) for (const t of g.targets.values()) if (t.team !== team && t.hull > 0) yield targetMark(t);
}

const d = new Vector3();
/** Angle in radians between a direction and the line from a to b. */
export const offAngle = (dir: Vector3, a: Vector3, b: Vector3) => { d.subVectors(b, a); return Math.acos(clamp(d.dot(dir) / (d.length() || 1), -1, 1)); };
/** Is there open air between two points? Hills block sight, trees and buildings do not. */
export function clearLine(g: Game, a: Vector3, b: Vector3): boolean {
  const n = Math.ceil(a.distanceTo(b) / 25);
  // The last stretch is skipped, because ground targets sit on the ground.
  for (let i = 1; i < n - 1; i++) { const k = i / n; if (a.y + (b.y - a.y) * k < g.world.height(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k)) return false; }
  return true;
}
/** Direction to shoot so that something flying at `speed` meets the mark. */
export function lead(from: Vector3, m: Mark, speed: number, out: Vector3): Vector3 {
  let t = from.distanceTo(m.pos) / speed;
  for (let i = 0; i < 2; i++) t = out.copy(m.pos).addScaledVector(m.vel, t).distanceTo(from) / speed;
  return out.copy(m.pos).addScaledVector(m.vel, t).sub(from).normalize();
}
const nose = new Vector3();
const coarse = !!globalThis.matchMedia?.('(pointer: coarse)').matches;
/** Most the gun turns a player's rounds toward what they aim at, for Off, Light and Strong. */
const HELP = [0, 3 * DEG, 5 * DEG];
/**
 * How far this player's rounds may be turned, in radians. Online nobody gets more than Light, so Strong never decides
 * a 1v1. A thumb on glass is less exact than a stick, so touch gets 6 degrees.
 */
export function gunHelp(g: Game): number {
  const pick = g.online ? Math.min(1, g.settings.aimHelp) : g.settings.aimHelp;
  return pick && coarse ? 6 * DEG : HELP[pick];
}
/** What the gun would help you hit right now, or null. Phones and bots can use it to decide when to shoot. */
export function gunTarget(g: Game, me: JetState, range = GUN.range): Mark | null {
  forwardOf(me.quat, nose);
  // Even with help off, the sight leads for you inside 3 degrees.
  let best: Mark | null = null, off = me.bot ? 3 * DEG : Math.max(3 * DEG, gunHelp(g));
  for (const m of enemies(g, me.team, true, true)) {
    const dist = m.pos.distanceTo(me.pos);
    if (dist > range) continue;
    // Big or close things are easier to be on.
    const a = Math.max(0, offAngle(nose, me.pos, m.pos) - Math.atan(m.radius / Math.max(1, dist)));
    if (a < off) { off = a; best = m; }
  }
  return best;
}
/** For the crosshair: what the gun is on, and whether rounds fired now would reach it. */
export function gunSight(g: Game, me: JetState): { mark: Mark; sure: boolean } | null {
  const mark = gunTarget(g, me);
  if (!mark || !clearLine(g, me.pos, mark.pos)) return null;
  const left = offAngle(forwardOf(me.quat, nose), me.pos, mark.pos) - gunHelp(g);
  return { mark, sure: left < Math.atan(mark.radius / Math.max(1, mark.pos.distanceTo(me.pos))) };
}
/** Which way to shoot something unguided from `from`: along the nose, leading whatever is there, with some help. */
export function sight(g: Game, s: JetState, from: Vector3, speed: number, range: number): Vector3 {
  const d = forwardOf(s.quat), m = gunTarget(g, s, range);
  if (!m) return d;
  // The sight works out how far to shoot ahead, so you aim at the jet itself. Aim help then turns it a few degrees at most.
  const want = lead(from, m, speed, new Vector3()), straight = m.pos.clone().sub(from).normalize();
  d.add(want).sub(straight).normalize();
  turnTo(d, want, s.bot ? offAngle(d, ZERO, want) * 0.5 : gunHelp(g));
  return d;
}
/** Where a bomb let go now would land if nothing guided it. Null if that is too far off to matter. */
export function bombAim(g: Game, me: JetState): Vector3 | null {
  const p = me.pos.clone(), v = me.vel.clone(), dt = 0.05;
  for (let t = 0; t < 20; t += dt) {
    v.y -= BOMB_G * dt; p.addScaledVector(v, dt);
    const h = g.world.height(p.x, p.z);
    if (p.y <= h) { p.y = h; return p; }
  }
  return null;
}
/** Where a line from the nose meets the ground, within laser range. */
export function noseSpot(g: Game, me: JetState): Vector3 | null {
  forwardOf(me.quat, nose);
  const p = new Vector3();
  for (let r = 40; r < LASER_RANGE; r += 20) {
    p.copy(me.pos).addScaledVector(nose, r);
    const h = g.world.height(p.x, p.z);
    if (p.y <= h) { p.y = h; return p; }
  }
  return null;
}
/** Turn `dir` toward `want` by at most `max` radians. Both are unit length. */
export function turnTo(dir: Vector3, want: Vector3, max: number) {
  const a = Math.acos(clamp(dir.dot(want), -1, 1));
  if (a <= max) { dir.copy(want); return; }
  if (a > Math.PI - 1e-3) { d.set(dir.z, 0.3, -dir.x).normalize(); dir.addScaledVector(d, max).normalize(); return; }
  const s = Math.sin(a), k0 = Math.sin(a - max) / s, k1 = Math.sin(max) / s;
  dir.set(dir.x * k0 + want.x * k1, dir.y * k0 + want.y * k1, dir.z * k0 + want.z * k1).normalize();
}
const ab = new Vector3(), ap = new Vector3();
/** Closest approach of two things over the last tick. Positions are where they are now. k runs 0..1 through the tick. */
export function closest(prevA: Vector3, nowA: Vector3, nowB: Vector3, velB: Vector3): { dist: number; k: number } {
  // Work in B's own frame, so B stands still at the origin.
  ap.copy(prevA).sub(nowB).addScaledVector(velB, TICK);
  ab.copy(nowA).sub(nowB).sub(ap);
  const k = clamp(-ap.dot(ab) / Math.max(1e-9, ab.lengthSq()), 0, 1);
  return { dist: ap.addScaledVector(ab, k).length(), k };
}
/** A direction a little off `d`: `r` radians away, `a` radians round. */
export function scatter(d: Vector3, r: number, a: number): Vector3 {
  const x = new Vector3().crossVectors(d, UP);
  if (x.lengthSq() < 1e-4) x.set(1, 0, 0); else x.normalize();
  const y = new Vector3().crossVectors(x, d);
  return d.clone().addScaledVector(x, Math.cos(a) * Math.tan(r)).addScaledVector(y, Math.sin(a) * Math.tan(r)).normalize();
}
