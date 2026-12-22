import type { Game, JetState, Team } from '@/contracts';
import { hash2 } from '@/core/noise';
import { forwardOf, Vector3 } from '@/core/math';
import { SPECS } from '@/flight/specs';
import { closest, enemies, GUN, gunHelp, gunTarget, lead, offAngle, TICK, turnTo } from './aim';

export interface Round { id: string; by: string; team: Team; pos: Vector3; prev: Vector3; vel: Vector3; age: number; life: number; dmg: number; mine: boolean; dead: boolean }
/** Rounds are real things that fly, so near misses go on to hit the hill behind. */
export function createGuns(g: Game) {
  const rounds: Round[] = [], heat = new Map<string, number>(), chips = new Map<string, number>();
  let n = 0;
  const f = new Vector3(), dir = new Vector3(), aim = new Vector3(), p = new Vector3(), c = new Vector3();
  const add = (id: string, by: string, team: Team, pos: Vector3, vel: Vector3, life: number, dmg: number, mine: boolean) => {
    if (rounds.length > 400) rounds.shift();
    rounds.push({ id, by, team, pos: pos.clone(), prev: pos.clone(), vel: vel.clone(), age: 0, life, dmg, mine, dead: false });
  };
  /** One round out of a barrel on this machine, scattered a little. Same shots, same scatter, every time. */
  const shoot = (by: string, team: Team, from: Vector3, d: Vector3, speed: number, range: number, dmg: number, spread: number) => {
    const k = ++n, a = hash2(k, 1, 5) * Math.PI * 2, r = Math.sqrt(hash2(k, 2, 5)) * spread;
    c.set(Math.cos(a), Math.sin(a), hash2(k, 3, 5) - 0.5); c.addScaledVector(d, -c.dot(d)).normalize();
    dir.copy(d).addScaledVector(c, r).normalize();
    const id = `${by}-g${k}`;
    add(id, by, team, from, p.copy(dir).multiplyScalar(speed), range / speed, dmg, true);
    g.bus.emit({ t: 'fire', by, weapon: 'gun', id, pos: from.toArray(), dir: dir.toArray() });
  };
  const chip = (r: Round, at: Vector3) => {
    const k = (chips.get(r.by) ?? 0) + 1;
    chips.set(r.by, k % 6);
    if (k === 6) g.boom({ kind: 'blast', x: at.x, y: at.y, z: at.z, radius: 2.5, dig: 0, power: 1, by: r.by });
  };
  const off = g.bus.on((e, remote) => {
    if (!remote || e.t !== 'fire' || e.weapon !== 'gun') return;
    const team = g.jets.get(e.by)?.team ?? g.targets.get(e.by)?.team;
    if (team) add(e.id, e.by, team, p.fromArray(e.pos), c.fromArray(e.dir).multiplyScalar(GUN.speed), GUN.range / GUN.speed, 0, false);
  });
  return {
    rounds, shoot,
    /** Trigger of one jet. */
    trigger(s: JetState, down: boolean) {
      let h = (heat.get(s.id) ?? 0) - TICK;
      if (!down) { heat.set(s.id, Math.max(0, h)); return; }
      if (h < 0) h = Math.max(h, -TICK);
      if (h <= 0) {
        h += 1 / GUN.rate;
        forwardOf(s.quat, f);
        const m = gunTarget(g, s), from = aim.copy(s.pos).addScaledVector(f, 8).clone(), d = f.clone();
        if (m) {
          // The sight works out how far to shoot ahead, so you aim at the jet itself. Aim help then turns the rounds a few degrees at most.
          const want = lead(from, m, GUN.speed, new Vector3()), straight = m.pos.clone().sub(from).normalize();
          d.add(want).sub(straight).normalize();
          turnTo(d, want, s.bot ? offAngle(d, ZERO, want) * 0.5 : gunHelp(g));
        }
        shoot(s.id, s.team, from, d, GUN.speed, GUN.range, GUN.damage, GUN.spread);
      }
      heat.set(s.id, h);
    },
    tick() {
      for (const r of rounds) {
        r.prev.copy(r.pos); r.pos.addScaledVector(r.vel, TICK); r.age += TICK;
        const w = g.world.sweep(r.prev, r.pos, 0.3);
        const wk = w ? w.dist / Math.max(1e-6, r.prev.distanceTo(r.pos)) : 2;
        let hit = false;
        for (const m of enemies(g, r.team, true, true)) {
          const near = closest(r.prev, r.pos, m.pos, m.vel);
          if (near.dist > m.radius + 1.2) continue;
          // Blocks of the target's own building are the target.
          if (near.k > wk && !(w!.structure && w!.structure === m.target?.structure)) continue;
          hit = r.dead = true;
          p.lerpVectors(r.prev, r.pos, Math.min(near.k, wk));
          g.fx.puff({ pos: p, vel: m.vel, size: 0.9, grow: 5, life: 0.16, colour: '#fff3d0', lit: true });
          const jet = m.target && g.jets.get(r.by), dmg = r.dmg * (jet ? (SPECS[jet.loadout.jet].traits?.gunGround ?? 1) : 1);
          if (r.mine) g.bus.emit({ t: 'hit', target: m.id, by: r.by, dmg, pos: p.toArray(), weapon: 'gun' });
          if (r.mine && w?.what === 'block') chip(r, w.pos);
          break;
        }
        if (!hit && w) {
          r.dead = true;
          g.fx.puff({ pos: w.pos, vel: c.copy(w.normal).multiplyScalar(w.what === 'water' ? 14 : 6), size: 0.8, grow: 5, life: 0.45, colour: w.what === 'water' ? '#dff0f4' : w.what === 'tree' ? '#c98a4a' : '#b8a48f' });
          if (r.mine && (w.what === 'tree' || w.what === 'block')) chip(r, w.pos);
        }
        if (r.age > r.life) r.dead = true;
      }
      for (let i = rounds.length - 1; i >= 0; i--) if (rounds[i].dead) rounds.splice(i, 1);
    },
    dispose: off,
  };
}
const ZERO = new Vector3();
export type Guns = ReturnType<typeof createGuns>;
