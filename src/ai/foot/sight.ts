/** What a guard knows: what it could see or hear, a moment late. Nothing sees through a wall, and a hole in one is a window. */
import type { Game, Soldier } from '@/contracts';
import { clamp, Vector3 } from '@/core/math';
import { chestOf, eyeOf, facing } from './body';
import type { FootSkill } from './skill';

export const SIGHT = 70;
const a = new Vector3(), b = new Vector3(), f = new Vector3();
export const open = (g: Game, from: Vector3, to: Vector3) => !g.world.sweep(from, to, 0.04);
/** Any of head or chest in plain view. */
export function canSee(g: Game, eye: Vector3, who: Soldier): boolean { return open(g, eye, eyeOf(who, b)) || open(g, eye, chestOf(who, b)); }
export interface Known {
  who: Soldier;
  /** 0 nothing .. 1 sure. */
  notice: number;
  seen: boolean; lost: number;
  /** How long it has been in view without a break. */
  view: number;
  /** Where the bot thinks it is: feet, lagging behind while it runs. */
  pos: Vector3; vel: Vector3;
}
export function createSight(skill: FootSkill, phase: number) {
  const all = new Map<string, Known>();
  let wait = phase;
  return {
    all,
    /** Told or heard: a rough place, no certainty of sight. */
    tell(who: Soldier, pos: Vector3, sure: boolean) {
      let k = all.get(who.id);
      if (!k) all.set(who.id, (k = { who, notice: 0, seen: false, lost: 99, view: 0, pos: new Vector3(), vel: new Vector3() }));
      if (k.seen) return;
      k.pos.copy(pos); k.vel.set(0, 0, 0);
      if (sure) { k.notice = 1; k.lost = Math.min(k.lost, 0.5); }
    },
    update(g: Game, me: Soldier, dt: number, alert: boolean) {
      for (const [id, k] of all) if (!g.soldiers.has(id) || g.soldiers.get(id) !== k.who || !k.who.alive || k.who.riding) all.delete(id);
      wait -= dt;
      const look = wait <= 0;
      if (look) wait += 0.1;
      for (const s of g.soldiers.values()) {
        if (s.team === me.team || !s.alive || s.riding) continue;
        let k = all.get(s.id);
        if (look) {
          const d = a.subVectors(s.pos, me.pos).length();
          eyeOf(me, a); facing(me.yaw, 0, f);
          const front = ((s.pos.x - a.x) * f.x + (s.pos.z - a.z) * f.z) / (Math.hypot(s.pos.x - a.x, s.pos.z - a.z) || 1);
          const could = d < SIGHT && (front > (alert ? -0.1 : 0.35) || d < 2.2) && canSee(g, a, s);
          if (could && !k) all.set(s.id, (k = { who: s, notice: 0, seen: false, lost: 99, view: 0, pos: s.pos.clone(), vel: new Vector3() }));
          if (k) {
            // Near, moving and in the middle of the view is quick to spot. Far, crouched and still is slow.
            if (could) k.notice = Math.min(1, k.notice + (0.1 / skill.notice) * clamp(15 / Math.max(4, d), 0.15, 4) * (s.crouch ? 0.45 : 1) * (Math.hypot(s.vel.x, s.vel.z) > 5.5 ? 1.7 : 1) * (front > 0.75 ? 1.2 : 0.7) * (alert ? 3 : 1));
            else if (!alert) k.notice = Math.max(0, k.notice - 0.02);
            k.seen = could;
          }
        }
        if (!k) continue;
        if (k.seen) {
          k.lost = 0; k.view += dt;
          const r = 1 - Math.exp(-dt / skill.react);
          if (k.pos.distanceTo(s.pos) > 6) k.pos.copy(s.pos);
          k.pos.lerp(s.pos, r); k.vel.lerp(s.vel, r);
        } else { k.lost += dt; k.view = 0; }
      }
    },
    /** The one to worry about: in view first, then nearest, then most recent. */
    worst(me: Soldier): Known | null {
      let best: Known | null = null, far = 1e9;
      for (const k of all.values()) {
        if (k.notice < 1) continue;
        const d = k.pos.distanceTo(me.pos) + (k.seen ? 0 : 40 + k.lost * 4);
        if (d < far) { far = d; best = k; }
      }
      return best;
    },
  };
}
export type Sight = ReturnType<typeof createSight>;
