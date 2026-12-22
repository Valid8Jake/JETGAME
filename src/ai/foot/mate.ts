/** The partner for solo play. Keeps close, waits for you to start it, covers you and picks you up. */
import type { Game, Soldier } from '@/contracts';
import { Vector3 } from '@/core/math';
import { createAgent, HURRY, RUN } from './agent';
import { eyeOf, facing } from './body';
import { type Cover, findCover, stillCover } from './cover';
import type { Nav } from './nav';
import { open } from './sight';
import type { Guards } from '@/raid/types';
import type { FootSkill } from './skill';

export type MateOrder = Parameters<Guards['order']>[1];
/** Good company, but the player should win the fight. */
export const MATE: FootSkill = { notice: 0.35, first: 0.5, react: 0.25, spread: 0.028, damage: 20, mercy: 1, burst: [3, 5], hide: [0.7, 1.5], guns: 9 };
const eye = new Vector3(), v = new Vector3();

export function createMate(g: Game, nav: Nav, s: Soldier, loud: () => boolean, seed: number, skill = MATE) {
  const me = createAgent(g, nav, s, skill, seed), r = me.rng;
  let order: MateOrder | null = null, cover: Cover | null = null, up = false, hold = 0, seek = 0, helping = '', helped = 0, lost = 0, behind = false;
  const place = new Vector3();
  const shoot = (dt: number, near: Vector3): boolean => {
    const k = me.sight.worst(s);
    // Silent until someone else makes a noise, or it is found.
    if (!k || k.lost > 3 || !(loud() || k.pos.distanceTo(s.pos) < 7)) { cover = null; up = false; return false; }
    hold -= dt; seek -= dt;
    eye.copy(k.pos).y += 1.5;
    if (cover && seek < 0) { seek = 0.5; if (!stillCover(g, cover, eye) || cover.at.distanceTo(near) > 12) cover = null; }
    if (!cover && seek < 0) { seek = 1.5; cover = findCover(g, nav, s, { eye, reach: 9, range: k.pos.distanceTo(near), taken: [near], leash: { at: near, r: 9 }, seed }); if (cover) { me.look(null); me.go(cover.at, RUN); up = false; hold = 0.2; } }
    if (cover && me.moving && !up) { s.crouch = false; return true; }
    me.aimAt(k);
    if (hold > 0 && !me.bursting) { s.crouch = !!cover; if (cover && up) { up = false; me.go(cover.at, HURRY); } return true; }
    if (!me.bursting) { me.burst(Math.round(r.range(...skill.burst))); up = true; seek = Math.max(seek, 1); hold = 2; }
    s.crouch = false;
    if (cover?.how === 'side') me.go(cover.peek, HURRY);
    if ((k.seen && me.fire(k, dt)) || (hold -= dt) < 0) { me.burst(0); hold = r.range(...skill.hide); }
    return true;
  };
  return {
    s, me,
    /** Who it is getting back up, and for how many seconds so far. */
    get helping() { return helping; }, get helped() { return helped; }, set helped(n: number) { helped = n; },
    set order(o: MateOrder | null) { order = o; cover = null; lost = 0; }, get order() { return order; },
    think(dt: number) {
      if (!s.alive) return;
      me.sight.update(g, s, dt, true);
      // A friend down comes before everything.
      for (const o of g.soldiers.values()) if (o !== s && o.team === s.team && !o.alive && !o.riding && o.down < 20) {
        s.aiming = false; cover = null;
        if (s.pos.distanceTo(o.pos) < 1.5) { me.stop(); s.crouch = true; me.look(o.pos); helping = o.id; helped += dt; } else { helping = ''; helped = 0; s.crouch = false; me.look(null); me.go(o.pos, RUN); }
        return;
      }
      helping = ''; helped = 0;
      if (!order) { me.stop(); return; }
      if (order.do === 'board') { me.look(null); s.crouch = s.aiming = false; place.set(order.at.x, order.at.y, order.at.z); me.go(place, 6.4); return; }
      if (order.do === 'go') {
        place.set(order.at.x, order.at.y, order.at.z);
        if (me.there && s.pos.distanceTo(place) < 1.2) {
          const k = me.sight.worst(s);
          if (k?.seen && loud()) { if (!me.bursting && (hold -= dt) < 0) { me.burst(3); hold = 1; } me.fire(k, dt); s.crouch = false; } else { me.heading(order.at.yaw, 5); s.aiming = true; s.crouch = false; }
        } else { me.look(null); s.crouch = false; me.go(place, RUN); }
        return;
      }
      const lead = order.do === 'follow' ? g.soldiers.get(order.who) : null;
      if (!lead) { me.stop(); return; }
      const d = lead.pos.distanceTo(s.pos);
      // Left behind: keeping up comes before the fight, until close again.
      behind = d > (behind ? 8 : 14);
      if (behind) { cover = null; up = false; if (me.bursting) me.burst(0); } else if (shoot(dt, lead.pos)) return;
      s.aiming = loud() && !behind;
      if (d > 3.6) {
        // A step behind and to the left, unless a wall is there.
        facing(lead.yaw, 0, v); place.set(lead.pos.x - v.x * 1.6 + v.z * 1.6, lead.pos.y, lead.pos.z - v.z * 1.6 - v.x * 1.6);
        if (!open(g, eyeOf(lead, eye), v.copy(place).setY(place.y + 1))) place.copy(lead.pos);
        s.crouch = lead.crouch && d < 8; me.look(null); me.go(place, d > 7 ? 6.8 : 4.6);
        // Cut off, say by a fallen floor: catch up while nobody is looking.
        lost = d > 14 && me.failed ? lost + dt : 0;
        if (lost > 5) { facing(lead.yaw, 0, v); eyeOf(lead, eye); if ((s.pos.x - eye.x) * v.x + (s.pos.z - eye.z) * v.z < 0 || !open(g, eye, eyeOf(s))) { const n = nav.near(place); if (n) { s.pos.copy(n.pos); me.stop(); lost = 0; } } }
      } else if (d < 2.4 || me.there) { me.stop(); s.crouch = lead.crouch; me.heading(lead.yaw + 0.5, 2.5); }
    },
  };
}
export type Mate = ReturnType<typeof createMate>;
