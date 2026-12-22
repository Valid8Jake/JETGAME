/** Bots on foot: guards, the target and a partner. The host thinks for them; other machines draw what they are sent. How it works: README.md here. */
import type { Soldier } from '@/contracts';
import { Vector3 } from '@/core/math';
import type { CreateGuards, Spot } from '@/raid/types';
import { newSoldier } from '@/raid';
import { eyeOf, floorAt } from './body';
import { createGuard, type Guard, type Squad } from './guard';
import { createMate, type Mate } from './mate';
import { createNav } from './nav';
import { FOOT_SKILLS } from './skill';
import { createSolids } from './solids';
export { createSoldierViews } from './views';
export { createTestLevel } from './level';

/** How much more or less than a guard's 100 health each one is worth: a rifle round does 26. */
const TOUGH = { yard: 0.8, tower: 0.55, room: 0.8, target: 1.9 };
const FOOT = new Set<string>(['rifle', 'pistol']);
/** Seconds beside someone to get them up, and how long a downed bot partner waits before managing alone. */
const PICKUP = 1.4, ALONE = 20;
/** Seconds nobody shoots at someone who has just stood up or stepped out. */
const SPARE = 3;

const middle = (l: Spot[]) => ({ x: l.reduce((a, p) => a + p.x, 0) / (l.length || 1), y: l[0]?.y ?? 0, z: l.reduce((a, p) => a + p.z, 0) / (l.length || 1) });

export const createGuards: CreateGuards = (g, { site, seed, skill: level, mates: mateIds }) => {
  const skill = FOOT_SKILLS[level], solids = createSolids(g.world, middle(site.posts), 130), nav = createNav(solids), guards = new Map<string, Guard>(), mates = new Map<string, Mate>(), orders = new Map<string, Parameters<ReturnType<CreateGuards>['order']>[1]>();
  const firing = new Map<string, { at: string; until: number }>(), v = new Vector3(), dir = new Vector3(), late: { at: number; run(): void }[] = [];
  const spared = new Map<string, number>();
  let noisy = false, known = false, searches = 1, rooms = 0;
  const tough = new Map(site.posts.map((p) => [p.id, TOUGH[p.kind]]));
  /** Blue soldiers this machine thinks for: never its own player. A friend who dropped out becomes one. */
  const bots = mateIds.filter((id) => id !== `${g.setup.me}-foot`), ours = (id: string) => tough.has(id) || bots.includes(id);
  const at = (p: Spot) => { const y = floorAt(g.world, p.x, p.y, p.z, 1.5) ?? p.y; return { x: p.x, y, z: p.z, yaw: p.yaw }; };
  for (const p of site.posts) if (!g.soldiers.has(p.id)) {
    const s = newSoldier({ id: p.id, team: 'red', kind: p.kind === 'tower' || p.kind === 'target' ? p.kind : 'guard', at: at(p), local: g.isHost });
    if (p.kind === 'target') s.weapon = 'pistol';
    s.inside = p.room ?? null;
    g.soldiers.set(s.id, s);
  }
  const loud = () => { noisy = true; if (!known) { known = true; g.bus.emit({ t: 'raid', do: 'alarm', id: '', by: '' }); } };
  const squad: Squad = {
    shout(from, k) {
      loud();
      const where = k.pos.clone(), who = k.who, near = [...guards.values()].filter((q) => q.s !== from && q.s.alive && q.s.pos.distanceTo(from.pos) < 18);
      // Through a wall it is only a noise: those indoors get ready and watch their door.
      late.push({ at: g.time + 0.5, run: () => { for (const q of near) if (q.s.alive && who.alive) { if (q.s.inside === from.inside) q.me.sight.tell(who, where, true); else q.hear(where); } } });
    },
    may(id, whom) {
      // Just back on their feet: a moment to find cover first.
      if ((spared.get(whom) ?? 0) > g.time) return false;
      const had = firing.get(id);
      if (had && had.at === whom && had.until > g.time) { had.until = g.time + 6; return true; }
      let busy = 0;
      for (const [who, f] of firing) { if (f.until < g.time || !g.soldiers.get(who)?.alive) firing.delete(who); else if (f.at === whom) busy++; }
      if (busy >= skill.guns) return false;
      firing.set(id, { at: whom, until: g.time + 6 });
      return true;
    },
    /** The next one waits a moment, so there is a gap to move in. */
    done(id) { const f = firing.get(id); if (f) f.until = Math.min(f.until, g.time + 0.4); },
    taken: (id) => [...guards.values()].filter((q) => q.s.id !== id && q.s.alive).map((q) => q.hiding ?? q.s.pos),
    turn: () => searches-- > 0,
  };
  /** Start thinking for every guard this machine owns. */
  const adopt = () => {
    site.posts.forEach((p, i) => {
      const s = g.soldiers.get(p.id);
      if (!s?.local || guards.has(p.id)) return;
      const spot = at(p);
      guards.set(p.id, createGuard(g, nav, squad, s, { id: p.id, kind: p.kind, at: new Vector3(spot.x, spot.y, spot.z), yaw: p.yaw, route: p.route?.map((r) => new Vector3(...r)) }, skill, seed * 31 + (i + 1) * 977));
    });
  };
  const drop = (s: Soldier) => { s.alive = s.aiming = s.crouch = false; s.health = 0; s.vel.set(0, 0, 0); };
  const hurt = (id: string, dmg: number, by: string, weapon: string, head: boolean) => {
    const s = g.soldiers.get(id), q = guards.get(id);
    if (!s?.local || !s.alive || s.riding || !ours(id)) return;
    s.health = Math.max(0, s.health - dmg / (tough.get(id) ?? 1));
    const from = g.soldiers.get(by);
    if (s.health <= 0) { drop(s); s.down = 0; squad.done(id); g.bus.emit({ t: 'fell', target: id, by, weapon, head, pos: s.pos.toArray() }); }
    else if (q && from && from.team !== s.team) { q.me.sight.tell(from, from.pos, true); q.pressed(0.6); q.startled(); }
  };
  const noise = (p: Vector3, far: number) => { for (const q of guards.values()) if (q.s.alive && q.s.pos.distanceTo(p) < far) q.hear(p); };
  const off = g.bus.on((e, remote) => {
    if (e.t === 'hit') { const s = g.soldiers.get(e.target); if (s) hurt(e.target, e.dmg, e.by, e.weapon ?? 'rifle', s.pos.y + (s.crouch ? 0.9 : 1.48) < (e.pos[1] ?? 0)); }
    else if (e.t === 'fell') { const s = g.soldiers.get(e.target); if (s && remote && ours(e.target)) drop(s); }
    else if (e.t === 'raid') {
      if (e.do === 'alarm') noisy = known = true;
      const s = g.soldiers.get(e.id);
      if (e.do === 'pickup' || e.do === 'out') spared.set(e.id, g.time + SPARE);
      if (e.do === 'pickup' && s?.local && !s.alive && bots.includes(e.id)) { s.alive = true; s.health = 50; s.down = 0; }
    } else if (e.t === 'fire') {
      const by = g.soldiers.get(e.by);
      if (!by || !FOOT.has(e.weapon) || by.team === 'red') return;
      noisy = true;
      v.fromArray(e.pos); dir.fromArray(e.dir);
      noise(by.pos, 45);
      // Rounds going past make them keep their heads down.
      for (const q of guards.values()) { if (!q.s.alive) continue; const c = eyeOf(q.s).sub(v), t = c.dot(dir); if (t > 1 && t < 80 && c.addScaledVector(dir, -t).length() < 0.9) q.pressed(0.9); }
    } else if (e.t === 'broken') {
      const b = e.boom;
      solids.gone(e.broken.blocks);
      nav.forget(b, b.radius * 1.5);
      for (const k of e.broken.blocks) nav.forget(k.pos, Math.hypot(...k.size) / 2);
      v.set(b.x, b.y, b.z);
      if (b.kind !== 'blast') { noise(v, 30); return; }
      noisy = true; noise(v, 90);
      // Whoever throws a grenade decides who it hits. Bombs from the air are nobody's on foot, so they are settled here. What still stands is a shield.
      if (g.soldiers.has(b.by) || g.soldiers.has(`${b.by}-foot`)) { if (b.radius < 9) return; }
      const from = v.clone().setY(b.y + 0.6), r = b.radius * 1.4;
      for (const id of [...guards.keys(), ...mates.keys()]) {
        const s = g.soldiers.get(id)!, mid = eyeOf(s, new Vector3(), true), d = mid.distanceTo(from);
        if (d < r && (d < 1.5 || !g.world.sweep(from, mid, 0.05))) hurt(id, Math.round(160 * (1 - d / r)) * (s.team === 'blue' ? 0.4 : 1), b.by, 'blast', false);
      }
    }
  });
  if (g.isHost) {
    adopt();
    // Work out the ways round while the level loads, so nobody stops to think later.
    let left = 24000;
    for (const q of guards.values()) if (left > 0) left -= nav.around(q.post.at, 70, Math.min(left, 9000)).length;
  }
  const land = (s: Soldier, hard: number) => { if (hard > 9 && s.alive) hurt(s.id, (hard - 9) * 14, '', 'fall', false); };
  const find = (s: Soldier) => { s.inside = site.rooms.find((r) => s.pos.x > r.min[0] && s.pos.x < r.max[0] && s.pos.z > r.min[2] && s.pos.z < r.max[2] && s.pos.y > r.min[1] - 1 && s.pos.y < r.max[1])?.id ?? null; };
  return {
    tick(dt) {
      searches = 1;
      for (let i = late.length - 1; i >= 0; i--) if (late[i].at <= g.time) late.splice(i, 1)[0].run();
      nav.work();
      for (const q of guards.values()) {
        const s = q.s;
        if (!s.local || s.riding) continue;
        q.think(dt); land(s, q.me.step(dt));
        s.mood = q.state === 'fight' ? 2 : q.state === 'check' || q.state === 'search' ? 1 : 0; s.onGround = q.me.body.ground;
        if (!s.alive) s.down += dt;
      }
      bots.forEach((id, i) => {
        const s = g.soldiers.get(id);
        if (!s?.local || s.riding) return;
        let m = mates.get(id);
        if (!m || m.s !== s) { mates.set(id, (m = createMate(g, nav, s, () => noisy, seed * 31 + (i + 60) * 977))); const o = orders.get(id); if (o) m.order = o; }
        m.think(dt); land(s, m.me.step(dt));
        s.mood = noisy ? 2 : 0; s.onGround = m.me.body.ground;
        if (s.alive) s.health = Math.min(100, s.health + dt * 6);
        else if ((s.down += dt) > ALONE) { s.alive = true; s.health = 50; s.down = 0; }
        if (m.helping && m.helped > PICKUP) { g.bus.emit({ t: 'raid', do: 'pickup', id: m.helping, by: id }); m.helped = 0; }
      });
      if (++rooms % 15 === 0) { for (const q of guards.values()) find(q.s); for (const m of mates.values()) find(m.s); }
    },
    alarm() {
      loud();
      for (const q of guards.values()) {
        let who: Soldier | null = null;
        for (const s of g.soldiers.values()) if (s.team === 'blue' && s.alive && !s.riding && (!who || s.pos.distanceTo(q.s.pos) < who.pos.distanceTo(q.s.pos))) who = s;
        if (who && q.s.alive) q.me.sight.tell(who, who.pos, true);
      }
    },
    order(mate, o) { orders.set(mate, o); const m = mates.get(mate); if (m) m.order = o; },
    adopt,
    dispose() { off(); for (const p of site.posts) g.soldiers.delete(p.id); guards.clear(); mates.clear(); },
    debug: { nav, guards, mates },
  } as ReturnType<CreateGuards>;
};
/** Inside view for the lab and tests. */
export const peek = (x: ReturnType<CreateGuards>) => (x as unknown as { debug: { nav: ReturnType<typeof createNav>; guards: Map<string, Guard>; mates: Map<string, Mate> } }).debug;
