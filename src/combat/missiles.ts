import type { Game, JetState, Shot, Team, WeaponId } from '@/contracts';
import { SPECS } from '@/flight/specs';
import { clamp, damp, forwardOf, rightOf, upOf, Vector3 } from '@/core/math';
import { DEG } from '@/core/units';
import { BOMB_G, closest, markOf, offAngle, TICK, turnTo } from './aim';
import type { Damage } from './damage';
import type { Laser } from './laser';
import { combatRules } from './rules';
import { WEAPONS, type WeaponSpec } from './weapons';

type Kind = Pick<WeaponSpec, 'range' | 'speed' | 'turn' | 'damage' | 'drop' | 'boom'>;
/** The missile a SAM site fires: fast and long-winded, but it cannot follow a hard turn. */
const SAM: Kind = { range: 2700, speed: 400, turn: 42, damage: 45, boom: { radius: 10, dig: 0.6, power: 2 } };
export const kindOf = (w: string): Kind => (w === 'sam' ? SAM : WEAPONS[w as WeaponId]);
const FUSE = 5, SEEKER = 65 * DEG, FLARE_RANGE = 700, FLARE_LATE = 0.4;

export interface Missile extends Shot {
  team: Team; prev: Vector3; dir: Vector3; speed: number; age: number;
  /** This machine fired it and decides what it hits. Otherwise it is only a picture that waits for `gone`. */
  mine: boolean;
  /** Seconds a radar missile has been without its jet's nose. */
  blind: number;
  /** A flare it is chasing instead. */
  decoy: Vector3 | null;
  /** Where a bomb was last told to fall. */
  spot: Vector3 | null;
  /** Seconds since it lost its target for good. It gives up soon after. */
  lost: number;
  /** Seconds a bomb still ignores trees after breaking through one. */
  crash: number;
  /** What it believes about how its target is moving. Always a moment late, which is what a hard turn beats. */
  guess: Vector3 | null;
  dead: boolean;
}
export function createMissiles(g: Game, damage: Damage, laser: Laser) {
  const list: Missile[] = [], a = new Vector3(), b = new Vector3(), c = new Vector3();
  let n = 0;
  const add = (id: string, weapon: string, by: string, team: Team, pos: Vector3, vel: Vector3, dir: Vector3, target: string | undefined, mine: boolean) => {
    const m: Missile = { id, weapon, by, team, target, pos: pos.clone(), prev: pos.clone(), vel: vel.clone(), dir: dir.clone().normalize(), speed: vel.length(), age: 0, mine, blind: 0, decoy: null, spot: null, lost: target ? 0 : -1, guess: null, crash: 0, dead: false };
    list.push(m); g.shots.set(id, m);
    return m;
  };
  const end = (m: Missile, why: 'hit' | 'flare' | 'ground' | 'missed') => {
    if (m.dead) return;
    m.dead = true; g.shots.delete(m.id);
    if (m.mine) g.bus.emit({ t: 'gone', id: m.id, why, pos: m.pos.toArray() });
  };
  /** Blow up where it is. */
  const burst = (m: Missile, touching: boolean, direct?: string) => {
    const k = kindOf(m.weapon), boom = { kind: 'blast' as const, x: m.pos.x, y: m.pos.y, z: m.pos.z, ...k.boom, by: m.by };
    // High in open air there is nothing to break. Treetops stand about 20 m up.
    if (touching || m.pos.y - g.world.height(m.pos.x, m.pos.z) < k.boom.radius + 20) g.boom(boom);
    damage.splash(boom, m.weapon, k.damage, direct);
  };
  const off = g.bus.on((e, remote) => {
    if (e.t === 'fire' && remote && e.weapon !== 'gun' && (e.weapon === 'sam' || e.weapon in WEAPONS)) {
      const j = g.jets.get(e.by), team = j?.team ?? g.targets.get(e.by)?.team;
      if (team) { a.fromArray(e.pos); b.fromArray(e.dir); add(e.id, e.weapon, e.by, team, a, kindOf(e.weapon).drop && j ? j.vel : c.copy(b).multiplyScalar(j?.speed ?? 60), b, e.target, false); }
    } else if (e.t === 'gone') {
      const m = list.find((x) => x.id === e.id);
      if (m) { m.dead = true; g.shots.delete(m.id); m.pos.fromArray(e.pos); }
      if (e.why === 'hit' || e.why === 'ground') g.fx.explosion(a.fromArray(e.pos), clamp((m ? kindOf(m.weapon).boom.radius : 10) * 0.9, 8, 26));
      else g.fx.puff({ pos: a.fromArray(e.pos), size: 3, grow: 6, life: 0.9, colour: '#d9c9d6' });
    } else if (e.t === 'flare') {
      const j = g.jets.get(e.by);
      if (!j) return;
      for (const m of list) {
        if (m.target !== e.by || m.decoy || kindOf(m.weapon).drop) continue;
        const dist = m.pos.distanceTo(j.pos), closing = Math.max(60, a.copy(j.pos).sub(m.pos).normalize().dot(b.copy(m.vel).sub(j.vel)));
        if (dist < FLARE_RANGE && dist / closing > FLARE_LATE) { m.decoy = j.pos.clone().addScaledVector(upOf(j.quat, a), -14).addScaledVector(j.vel, 0.15); m.target = undefined; }
      }
    } else if (e.t === 'cobra') {
      // Standing on the tail stops the jet dead in the air, and radar loses it. Heat still finds it.
      for (const m of list) if (m.target === e.by && (m.weapon === 'radar' || m.weapon === 'long' || m.weapon === 'sam')) m.target = undefined;
    }
  });
  const supported = (m: Missile, at: Vector3) => {
    if (!combatRules(g).radar) return false;
    const j = g.jets.get(m.by);
    return !!j?.alive && offAngle(forwardOf(j.quat, a), j.pos, at) < 26 * DEG;
  };
  const steer = (m: Missile, k: Kind) => {
    m.speed = damp(m.speed, k.speed, 3.2, TICK);
    const t = markOf(g, m.target);
    let at: Vector3 | null = m.decoy;
    if (m.decoy) m.decoy.y -= 9 * TICK;
    else if (m.target && !t) m.target = undefined;
    else if (t) {
      let see = true;
      if (m.weapon === 'radar') { m.blind = supported(m, t.pos) ? 0 : m.blind + TICK; see = m.blind < 0.5; if (m.blind > 2) m.target = undefined; }
      // It looks forward only. Get behind it and it never finds you again.
      if (m.age > 0.6 && offAngle(m.dir, m.pos, t.pos) > SEEKER) { m.target = undefined; see = false; }
      m.guess ??= t.vel.clone();
      m.guess.lerp(t.vel, 1 - Math.exp(-(m.weapon === 'heat' ? 2.4 : 1.8) * TICK));
      if (see) at = b.copy(t.pos).addScaledVector(m.guess, Math.min(2.5, t.pos.distanceTo(m.pos) / Math.max(120, m.speed)));
      // Come down on ground targets from above, over the trees around them.
      if (at && t.target) at.y += Math.min(160, 0.3 * Math.max(0, Math.hypot(at.x - m.pos.x, at.z - m.pos.z) - 60));
    }
    // A SAM clears its own site before it turns over.
    if (at && !(m.weapon === 'sam' && m.age < 0.45)) turnTo(m.dir, c.copy(at).sub(m.pos).normalize(), k.turn * DEG * TICK);
    m.vel.copy(m.dir).multiplyScalar(m.speed);
  };
  const fall = (m: Missile, k: Kind) => {
    const lit = laser.spotFor(m.by, m.team);
    if (lit) { m.spot = (m.spot ?? new Vector3()).copy(lit.pos); m.target = lit.id; }
    const to = m.spot;
    m.vel.y -= BOMB_G * TICK;
    if (to) {
      // Seconds left to fall, then the sideways push that would land it there.
      const drop = m.pos.y - to.y, t = (m.vel.y + Math.sqrt(Math.max(0, m.vel.y ** 2 + 2 * BOMB_G * Math.max(0, drop)))) / BOMB_G;
      if (t > 0.05) {
        a.set((to.x - m.pos.x) / t - m.vel.x, 0, (to.z - m.pos.z) / t - m.vel.z);
        a.clampLength(0, m.vel.length() * k.turn * DEG * TICK);
        m.vel.add(a);
      }
    }
    m.dir.copy(m.vel).normalize(); m.speed = m.vel.length();
  };
  return {
    list,
    fire(s: JetState, station: number): void {
      const id = s.loadout.stations[station], w = WEAPONS[id], left = s.ammo[station] % 2 === 1 ? -1 : 1;
      const span = SPECS[s.loadout.jet].halfSpan * [1, 0.7, 0.46, 0.12][station];
      const pos = s.pos.clone().addScaledVector(rightOf(s.quat, a), span * left).addScaledVector(upOf(s.quat, a), -1.2), dir = forwardOf(s.quat);
      const locked = w.lock > 0 && s.lock.progress >= 1 && s.lock.targetId ? s.lock.targetId : undefined;
      const m = add(`${s.id}-m${++n}`, id, s.id, s.team, pos, s.vel, dir, locked, true);
      if (w.drop) { m.vel.addScaledVector(upOf(s.quat, a), -4); const lit = laser.spotFor(s.id, s.team); if (lit) m.target = lit.id; }
      g.bus.emit({ t: 'fire', by: s.id, weapon: id, id: m.id, pos: pos.toArray(), dir: dir.toArray(), target: m.target });
    },
    launchSam(by: string, team: Team, from: Vector3, target: string): void {
      const t = markOf(g, target);
      if (!t) return;
      const dir = t.pos.clone().sub(from).normalize(); dir.y = Math.max(dir.y, 0) + 0.9; dir.normalize();
      const m = add(`${by}-m${++n}`, 'sam', by, team, from, a.copy(dir).multiplyScalar(60), dir, target, true);
      g.bus.emit({ t: 'fire', by, weapon: 'sam', id: m.id, pos: from.toArray(), dir: dir.toArray(), target });
    },
    tick() {
      for (const m of list) {
        if (m.dead) continue;
        const k = kindOf(m.weapon);
        m.age += TICK; m.prev.copy(m.pos);
        if (k.drop) fall(m, k); else steer(m, k);
        m.pos.addScaledVector(m.vel, TICK);
        // Long enough to catch a jet running away from the edge of its range.
        const life = k.drop ? 25 : (k.range * 1.2) / Math.max(120, k.speed - 190);
        if (!m.mine) { if (m.age > life + 1) end(m, 'missed'); continue; }
        if (m.decoy && m.pos.distanceTo(m.decoy) < 12) { end(m, 'flare'); continue; }
        const w = m.weapon === 'sam' && m.age < 0.6 ? null : g.world.sweep(m.prev, m.pos, 0.5), wk = w ? w.dist / Math.max(1e-6, m.prev.distanceTo(m.pos)) : 2;
        const t = markOf(g, m.target);
        if (t && !k.drop) {
          const own = !!w?.structure && w.structure === t.target?.structure, near = closest(m.prev, m.pos, t.pos, t.vel);
          const touching = near.dist < t.radius + FUSE && near.k <= wk;
          if (own || touching) {
            if (own && !touching) m.pos.copy(w!.pos); else m.pos.lerpVectors(m.prev, m.pos, near.k);
            g.bus.emit({ t: 'hit', target: t.id, by: m.by, dmg: k.damage, pos: m.pos.toArray(), weapon: m.weapon });
            burst(m, own, t.id); end(m, 'hit');
            continue;
          }
        }
        // Bombs are heavy: they smash through a treetop and go off on the ground, so a wood does not hide a target.
        // Online the tree takes a moment to fall, so the next ones are ignored until then.
        m.crash = Math.max(0, m.crash - TICK);
        if (k.drop && w?.what === 'tree' && m.pos.y > g.world.height(m.pos.x, m.pos.z)) {
          if (!m.crash) { m.crash = 0.3; g.boom({ kind: 'clip', x: w.pos.x, y: w.pos.y, z: w.pos.z, radius: 4, dig: 0, power: 1, by: m.by }); }
          continue;
        }
        if (w) {
          m.pos.copy(w.pos);
          if (k.drop && w.what === 'tree') m.pos.y = g.world.height(m.pos.x, m.pos.z);
          // A bunker buster goes through what it hits first and blows up inside.
          if (m.weapon === 'bunker') m.pos.addScaledVector(m.dir, w.what === 'block' ? 9 : 4);
          const own = !!w.structure && w.structure === t?.target?.structure;
          burst(m, true); end(m, own || (!!t && t.pos.distanceTo(m.pos) < t.radius + k.boom.radius) ? 'hit' : 'ground');
          continue;
        }
        if (m.lost >= 0 && !m.target && !m.decoy && !k.drop) m.lost += TICK;
        if (m.age > life || m.lost > 1.4) end(m, 'missed');
      }
      for (let i = list.length - 1; i >= 0; i--) if (list[i].dead) list.splice(i, 1);
    },
    dispose() { off(); for (const m of list) g.shots.delete(m.id); },
  };
}
export type Missiles = ReturnType<typeof createMissiles>;
