/** Bots on foot: guards, the target and a partner. Host only; other machines draw what they are sent. How to use them: README.md here. */
import type { Game, Settings, Soldier, Team } from '@/contracts';
import { clamp, Vector3 } from '@/core/math';
import { fell } from './agent';
import { eyeOf } from './body';
import { createGuard, type Guard, type GuardKind, type Post, type Squad } from './guard';
import { createMate, type Mate, type MateOrder } from './mate';
import { createNav } from './nav';
import { FOOT_SKILLS } from './skill';
export type { GuardKind, GuardState, Post } from './guard';
export { type MateOrder, PICKUP } from './mate';
export { createTestLevel } from './level';

const HEALTH: Record<GuardKind, number> = { yard: 78, tower: 52, room: 78, target: 180 };
const FOOT = new Set<string>(['rifle', 'pistol']);
const newSoldier = (id: string, team: Team, pos: Vector3, yaw: number, health: number): Soldier => ({
  id, team, pos: pos.clone(), yaw, pitch: 0, vel: new Vector3(), health, weapon: 'rifle', ammo: 30, spare: 90, grenades: 0, charges: 0, crouch: false, aiming: false, alive: true, inside: null,
});

export function createGuards(g: Game, o: { seed?: number; difficulty?: Settings['difficulty'] } = {}) {
  const skill = FOOT_SKILLS[o.difficulty ?? g.settings.difficulty], seed = o.seed ?? g.setup.seed;
  const nav = createNav(g.world), guards = new Map<string, Guard>(), mates = new Map<string, Mate>();
  const firing = new Map<string, { at: string; until: number }>(), v = new Vector3(), dir = new Vector3(), late: { at: number; run(): void }[] = [];
  let n = 0, noisy = false, searches = 1;
  const squad: Squad = {
    shout(from, k) {
      noisy = true;
      const at = k.pos.clone(), who = k.who, near = [...guards.values()].filter((q) => q.s !== from && q.s.alive && q.s.pos.distanceTo(from.pos) < 24);
      late.push({ at: g.time + 0.5, run: () => { for (const q of near) if (q.s.alive) q.me.sight.tell(who, at, true); } });
    },
    may(id, at) {
      const had = firing.get(id);
      if (had && had.at === at && had.until > g.time) return true;
      let busy = 0;
      for (const [who, f] of firing) { if (f.until < g.time || !g.soldiers.get(who)?.alive) firing.delete(who); else if (f.at === at) busy++; }
      if (busy >= skill.guns) return false;
      firing.set(id, { at, until: g.time + 6 });
      return true;
    },
    done: (id) => void firing.delete(id),
    taken: (id) => [...guards.values()].filter((q) => q.s.id !== id && q.s.alive).map((q) => q.hiding ?? q.s.pos),
    turn: () => searches-- > 0,
  };
  const hurt = (id: string, dmg: number, by: string, weapon: string, head: boolean) => {
    const q = guards.get(id), s = (q ?? mates.get(id))?.s;
    if (!s?.alive) return;
    s.health = Math.max(0, s.health - dmg);
    const from = g.soldiers.get(by);
    if (s.health <= 0) { s.alive = s.aiming = s.crouch = false; s.vel.set(0, 0, 0); fell(g, id, by, weapon, head, s.pos); squad.done(id); }
    else if (q && from && from.team !== s.team) { q.me.sight.tell(from, from.pos, true); q.pressed(0.6); q.startled(); }
  };
  const noise = (at: Vector3, far: number) => { for (const q of guards.values()) if (q.s.alive && q.s.pos.distanceTo(at) < far) q.hear(at); };
  const off = g.bus.on((e) => {
    if (e.t === 'hit') hurt(e.target, e.dmg, e.by, e.weapon ?? 'rifle', !!(e as { head?: boolean }).head);
    else if (e.t === 'fire') {
      const by = g.soldiers.get(e.by);
      if (!by || !FOOT.has(e.weapon)) return;
      noisy = true;
      if (by.team === 'red') return;
      v.fromArray(e.pos); dir.fromArray(e.dir);
      noise(by.pos, 45);
      // Rounds going past make them keep their heads down.
      for (const q of guards.values()) { if (!q.s.alive) continue; const c = eyeOf(q.s).sub(v), t = c.dot(dir); if (t > 1 && t < 80 && c.addScaledVector(dir, -t).length() < 0.9) q.pressed(0.9); }
    } else if (e.t === 'broken') {
      const b = e.boom;
      nav.forget(b, b.radius * 1.5);
      for (const k of e.broken.blocks) nav.forget(k.pos, Math.hypot(...k.size) / 2);
      v.set(b.x, b.y, b.z); noisy = true;
      // Whatever still stands shields them.
      const lift = v.clone().setY(b.y + 0.6);
      if (b.kind === 'blast') for (const q of [...guards.values(), ...mates.values()]) {
        const s = q.s, mid = eyeOf(s, new Vector3(), true), d = mid.distanceTo(v), r = b.radius * 1.4;
        if (d < r && (d < 1.5 || !g.world.sweep(lift, mid, 0.05))) hurt(s.id, Math.round(160 * (1 - d / r) * (s.team === 'blue' ? 0.4 : 1)), b.by, 'blast', false);
      }
      noise(v, 90);
    }
  });
  const land = (s: Soldier, hard: number) => { if (hard > 9 && s.alive) hurt(s.id, (hard - 9) * 14, '', 'fall', false); };
  return {
    /** Put a guard at a post. Its id is the post's. `after` is where trouble is: it goes straight there, for late arrivals. */
    add(post: Post, after?: Vector3): Soldier {
      const s = newSoldier(post.id, 'red', post.at, post.yaw, HEALTH[post.kind]);
      if (post.kind === 'target') s.weapon = 'pistol';
      if (post.kind === 'tower' && s.health) s.pos.y += 0.02;
      g.soldiers.set(s.id, s);
      const q = createGuard(g, nav, squad, s, { ...post, at: post.at.clone() }, skill, seed * 31 + ++n * 977);
      guards.set(s.id, q);
      if (after) q.hear(after);
      return s;
    },
    /** A partner for someone playing alone. */
    addMate(id: string, pos: Vector3, yaw: number, order: MateOrder): Soldier {
      const s = newSoldier(id, 'blue', pos, yaw, 100);
      g.soldiers.set(id, s); mates.set(id, createMate(g, nav, s, () => noisy, order, seed * 31 + ++n * 977));
      return s;
    },
    order(id: string, o: MateOrder) { const m = mates.get(id); if (m) m.order = o; },
    /** Seconds a partner has spent picking someone up. At PICKUP, whoever owns the downed soldier gets them up. */
    helping: (id: string) => mates.get(id)?.helping ?? 0,
    /** Everyone within `far` metres comes to look. */
    alarm(at: Vector3, far = 200) { noisy = true; noise(at, far); },
    /** Work out the ways round while the level loads, so nobody stops to think later. */
    prepare(most = 9000) { let left = most; for (const q of guards.values()) if (left > 0) left -= nav.around(q.post.at, 60, Math.min(left, 3000)).length; },
    get loud() { return noisy; },
    left: (kind?: GuardKind) => { let c = 0; for (const q of guards.values()) if (q.s.alive && (!kind || q.post.kind === kind)) c++; return c; },
    state: (id: string) => guards.get(id)?.state ?? null,
    /** Every tick, on the host. */
    tick(dt: number) {
      searches = 1;
      for (let i = late.length - 1; i >= 0; i--) if (late[i].at <= g.time) late.splice(i, 1)[0].run();
      nav.work();
      for (const q of guards.values()) { q.think(dt); land(q.s, q.me.step(dt)); }
      for (const m of mates.values()) {
        m.think(dt); land(m.s, m.me.step(dt));
        // Out of trouble for a while, it gets its breath back. Down, it is up again by itself after a bit.
        if (m.s.alive) m.s.health = clamp(m.s.health + dt * 6, 0, 100);
      }
    },
    /** Take someone out of the match. */
    remove(id: string) { guards.delete(id); mates.delete(id); g.soldiers.delete(id); },
    dispose() { off(); for (const id of [...guards.keys(), ...mates.keys()]) g.soldiers.delete(id); guards.clear(); mates.clear(); },
    debug: { nav, guards, mates },
  };
}
export type Guards = ReturnType<typeof createGuards>;
