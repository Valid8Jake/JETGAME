/** One guard: patrol, check a noise, take cover, shoot, search, go back. */
import type { Game, Soldier } from '@/contracts';
import { Vector3 } from '@/core/math';
import { createAgent, HURRY, RUN, WALK } from './agent';
import { eyeOf } from './body';
import { type Cover, findCover, stillCover } from './cover';
import type { Nav } from './nav';
import { type Known, open } from './sight';
import type { FootSkill } from './skill';

export type GuardKind = 'yard' | 'tower' | 'room' | 'target';
export interface GuardPost {
  id: string; kind: GuardKind; at: Vector3;
  /** Heading it stands and looks along: 0 is -Z, + turns left. */
  yaw: number;
  /** Walk round these, for ever. Without it the guard stands and looks about. */
  route?: Vector3[];
}
export type GuardState = 'patrol' | 'check' | 'fight' | 'search' | 'down';
/** What a guard needs from the others. */
export interface Squad {
  shout(from: Soldier, k: Known): void;
  /** May this one fire at that player now? Only a few do at once. */
  may(id: string, at: string): boolean; done(id: string): void;
  /** Spots others are hiding in. */
  taken(id: string): Vector3[];
  /** Looking for cover is slow, so one a tick. */
  turn(): boolean;
}
const LEASH: Record<GuardKind, number> = { yard: 60, tower: 3, room: 9, target: 6 };
const eye = new Vector3(), v = new Vector3();

export function createGuard(g: Game, nav: Nav, squad: Squad, s: Soldier, post: GuardPost, skill: FootSkill, seed: number) {
  const me = createAgent(g, nav, s, skill, seed), r = me.rng, spot = new Vector3().copy(post.at), look = new Vector3();
  let state: GuardState = 'patrol', kind = post.kind, t = r.range(0, 2), leg = 0, wary = false, startle = 0, shouted = 0;
  let cover: Cover | null = null, sub: 'find' | 'run' | 'hide' | 'peek' | 'open' = 'find', hold = 0, seek = 0, blind = 0, cycles = 0, range = 9 + r.range(0, 9), duck = 0, left = 0, bursts = 0, told = false;
  /** The spot just given up, so it really moves on. */
  let stale: Vector3 | null = null;
  const between = (p: [number, number]) => r.range(p[0], p[1]);
  const set = (n: GuardState) => { if (state === n) return; if (state === 'fight') { squad.done(s.id); cover = null; } state = n; t = 0; me.look(null); s.crouch = false; s.aiming = n !== 'patrol'; };
  const free = () => kind === 'yard';
  const inLeash = (p: Vector3) => Math.hypot(p.x - post.at.x, p.z - post.at.z) < LEASH[kind];

  /** Helicopters in range of a tower, nearest first. */
  const chopper = () => {
    let best = null, far = 260;
    for (const j of g.jets.values()) { const d = j.pos.distanceTo(s.pos); if (j.alive && j.team !== s.team && !j.onDeck && j.loadout.jet === 'uh60' && d < far && open(g, eyeOf(s, eye), j.pos)) { far = d; best = j; } }
    return best;
  };
  let bird: ReturnType<typeof chopper> = null, scan = r.range(0, 0.5), warm = 0;
  const patrol = (dt: number) => {
    if (kind === 'tower') {
      if ((scan -= dt) < 0) { scan = 0.5; bird = chopper(); }
      // The same slow first shot as for people.
      warm = bird ? warm + dt : 0;
      if (bird && warm > skill.first + 0.6) { me.potshot(v.copy(bird.pos), bird.id, dt); return; }
    }
    s.aiming = wary;
    if (post.route?.length && kind !== 'tower') {
      if (me.moving) return;
      if ((t -= dt) > 0) { me.heading(look.x + Math.sin(t * 1.3) * 0.7, 1.6); return; }
      me.look(null); me.go(post.route[leg++ % post.route.length], WALK); t = r.range(1.5, 4); look.x = s.yaw;
      return;
    }
    if (s.pos.distanceTo(post.at) > 1 && !me.failed) { me.look(null); me.go(post.at, WALK); return; }
    if (me.moving) return;
    if ((t -= dt) < 0) { t = r.range(2, 5); look.x = post.yaw + r.range(-0.9, 0.9); }
    me.heading(look.x, 1.4);
  };
  /** Walk over to whatever that was. */
  const check = (dt: number) => {
    t += dt;
    if (t < 0.7) { me.stop(); me.look(v.copy(spot).setY(spot.y + 1.3), 4); return; }
    if (inLeash(spot) && t < 14 && !(me.there && s.pos.distanceTo(spot) < 2) && !me.failed) { me.look(null); me.go(spot, HURRY); return; }
    if ((left -= dt) < 0) { wary = true; set('patrol'); return; }
    me.heading(Math.atan2(s.pos.x - spot.x, s.pos.z - spot.z) + Math.sin(left * 1.8) * 1.1, 2.4);
  };
  const hunt = (dt: number) => {
    t += dt;
    s.aiming = true;
    if (me.moving) { if (t > 30) set('patrol'); return; }
    if ((hold -= dt) > 0) { me.heading(look.x + Math.sin(hold * 2.2) * 1.2, 3); return; }
    if (left-- <= 0 || (!free() && left < 1)) { wary = true; set('patrol'); return; }
    const near = nav.around(spot, 11, 200).filter((n) => inLeash(n.pos));
    if (near.length) { me.look(null); me.go(near[r.int(near.length)].pos, HURRY); }
    hold = r.range(1, 2.2); look.x = s.yaw;
  };
  const fight = (dt: number, k: Known) => {
    startle -= dt; seek -= dt; hold -= dt; duck -= dt;
    if (!told && (shouted -= dt) < 0) { told = true; squad.shout(s, k); }
    eye.copy(k.pos).y += 1.5;
    const d = k.pos.distanceTo(s.pos), ready = startle < 0;
    // Too close to hide.
    if (k.seen && d < 6) {
      if (sub !== 'open') { sub = 'open'; cover = null; me.stop(); squad.done(s.id); }
      s.crouch = false;
      if (me.bursting) { me.fire(k, dt); hold = 0.35; } else { me.aimAt(k); if (ready && hold < 0 && squad.may(s.id, k.who.id)) me.burst(Math.round(between(skill.burst))); }
      return;
    }
    if (cover && seek < 0) { seek = 0.4; if (!stillCover(g, cover, eye)) { cover = null; sub = 'find'; me.burst(0); squad.done(s.id); } }
    if (!cover && (sub === 'find' || seek < 0) && squad.turn()) {
      seek = 1.6;
      cover = findCover(g, nav, s, { eye, reach: free() ? 20 : LEASH[kind] * 1.5, range: free() ? range : d, taken: stale ? [...squad.taken(s.id), stale] : squad.taken(s.id), leash: { at: post.at, r: LEASH[kind] }, seed: seed + cycles });
      if (cover) { sub = 'run'; me.look(null); me.go(cover.at, RUN); } else sub = 'open';
    }
    if (sub === 'find') { me.aimAt(k); return; }
    if (sub === 'run') {
      s.crouch = false;
      if (me.moving) return;
      if (!cover || me.failed || Math.hypot(cover.at.x - s.pos.x, cover.at.z - s.pos.z) > 0.8) { cover = null; sub = 'open'; seek = 1; return; }
      sub = 'hide'; hold = r.range(0.2, 0.7);
    }
    if (sub === 'hide' && cover) {
      s.crouch = !me.moving; me.aimAt(k);
      if (cover.how === 'side' && s.pos.distanceTo(cover.at) > 0.35) me.go(cover.at, HURRY);
      if (hold > 0 || duck > 0 || !ready || me.moving) return;
      // After a few goes, or if there is nothing to see from here, move up.
      if (blind >= 2 || cycles >= 4) { blind = 0; cycles = 0; range = Math.max(6, range - 4); stale = s.pos.clone(); cover = null; sub = 'find'; if (k.lost > 5) set('search'); return; }
      if (!squad.may(s.id, k.who.id)) { hold = 0.3; return; }
      sub = 'peek'; hold = 1.6; bursts = 1 + r.int(2); me.burst(Math.round(between(skill.burst)));
      return;
    }
    if (sub === 'peek' && cover) {
      s.crouch = false;
      if (cover.how === 'side') me.go(cover.peek, HURRY);
      me.aimAt(k);
      let over = duck > 0;
      if (k.seen) { blind = 0; if (me.fire(k, dt)) { if (--bursts > 0) { me.burst(Math.round(between(skill.burst))); hold = 1.6; } else over = true; } }
      else if (hold < 0) { blind++; over = true; }
      if (over) { cycles++; me.burst(0); squad.done(s.id); sub = 'hide'; hold = between(skill.hide); }
      return;
    }
    // Nothing to hide behind: kneel, shoot, shift about.
    s.crouch = !me.moving; me.aimAt(k);
    if (me.bursting) { if (k.seen && me.fire(k, dt)) {
      squad.done(s.id); hold = between(skill.hide) * 0.7;
      const near = nav.around(s.pos, 6, 160).filter((n) => inLeash(n.pos) && n.pos.distanceTo(s.pos) > 2);
      if (near.length && kind !== 'tower') me.go(near[r.int(near.length)].pos, RUN);
    } }
    else if (k.seen && ready && hold < 0 && !me.moving && squad.may(s.id, k.who.id)) me.burst(Math.round(between(skill.burst)));
    if (!k.seen && k.lost > 2.5 && free() && !me.moving) me.go(k.pos, HURRY);
  };
  return {
    s, post, me,
    get state() { return state; }, get kind() { return kind; }, get hiding() { return cover && sub !== 'find' ? cover.at : null; }, get sub() { return sub; },
    /** Heard something there. */
    hear(at: Vector3) { if (!s.alive || state === 'fight') return; spot.copy(at); left = 3.5; if (state === 'search') return; if (state === 'check') { t = Math.min(t, 0.7); return; } set('check'); },
    /** A round went past, or hit. */
    pressed(sec: number) { if (duck < sec) duck = sec; },
    startled() { startle = Math.max(startle, 0.35); },
    think(dt: number) {
      if (!s.alive) { state = 'down'; return; }
      me.sight.update(g, s, dt, state === 'fight' || state === 'search');
      const k = me.sight.worst(s);
      if (k && (k.seen || k.lost < 7)) {
        if (state !== 'fight') { startle = state === 'search' ? skill.first * 0.5 : skill.first * r.range(0.85, 1.25); shouted = 0.8; told = false; sub = 'find'; seek = 0; blind = cycles = 0; hold = 0; me.stop(); set('fight'); s.aiming = true; }
        spot.copy(k.pos);
        // Blown off its tower, a guard fights on from the ground.
        if (kind === 'tower' && me.body.ground && s.pos.y < post.at.y - 2) { kind = 'yard'; post.at.copy(s.pos); cover = null; sub = 'find'; }
        return fight(dt, k);
      }
      if (state === 'fight') { set('search'); left = free() ? 3 : 1; hold = 0; if (inLeash(spot)) me.go(spot, HURRY); }
      if (state === 'patrol') for (const q of me.sight.all.values()) if (q.seen && q.notice > 0.45) { spot.copy(q.pos); left = 3; set('check'); break; }
      if (state === 'search') hunt(dt); else if (state === 'check') check(dt); else patrol(dt);
    },
    eye: () => eyeOf(s),
  };
}
export type Guard = ReturnType<typeof createGuard>;
