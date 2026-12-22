import type { Game, JetState, Team } from '@/contracts';
import { forwardOf, Vector3 } from '@/core/math';
import { DEG } from '@/core/units';
import { clearLine, enemies, LASER_RANGE, markOf, noseSpot, offAngle, type Mark } from './aim';

/** Holding `use` paints a target. The pod turns by itself, so once it is on you may fly past and look away. */
export function createLaser(g: Game) {
  /** Who is painting what. Filled from events, so a friend's laser counts on every machine. */
  const on = new Map<string, string>(), spots = new Map<string, Vector3>(), seen = new Map<string, number>(), f = new Vector3();
  const off = g.bus.on((e) => { if (e.t === 'lase') { if (e.on) on.set(e.by, e.target); else if (on.get(e.by) === e.target) on.delete(e.by); } });
  /** The ground target nearest the nose. A bunker is what bombs are for, so it wins over a truck that is a little closer to the middle. */
  const inView = (s: JetState): Mark | null => {
    forwardOf(s.quat, f);
    let best: Mark | null = null, o = 20 * DEG;
    for (const m of enemies(g, s.team, false, true)) { if (m.pos.distanceTo(s.pos) > LASER_RANGE) continue; const a = offAngle(f, s.pos, m.pos), rank = m.target?.kind === 'bunker' ? a / 3 : a; if (a < 20 * DEG && rank < o && clearLine(g, s.pos, m.pos)) { o = rank; best = m; } }
    return best;
  };
  const stop = (by: string) => { const t = on.get(by); if (t) g.bus.emit({ t: 'lase', by, target: t, on: false }); spots.delete(by); };
  return {
    on, spots, inView, stop,
    tick(s: JetState, held: boolean) {
      if (!held) { if (on.has(s.id) || spots.has(s.id)) stop(s.id); return; }
      const cur = markOf(g, on.get(s.id));
      if (cur) {
        const ok = cur.pos.distanceTo(s.pos) < LASER_RANGE * 1.1 && clearLine(g, s.pos, cur.pos), t = ok ? g.time : (seen.get(s.id) ?? g.time);
        seen.set(s.id, t);
        if (g.time - t < 1) return;
      }
      if (on.has(s.id)) stop(s.id);
      const m = inView(s);
      if (m) { spots.delete(s.id); seen.set(s.id, g.time); g.bus.emit({ t: 'lase', by: s.id, target: m.id, on: true }); }
      else { const p = noseSpot(g, s); if (p) spots.set(s.id, p); else spots.delete(s.id); }
    },
    /** Where a bomb from this jet should go: its own laser first, then a friend's. */
    spotFor(by: string, team: Team): { pos: Vector3; id?: string } | null {
      const own = markOf(g, on.get(by));
      if (own) return { pos: own.pos, id: own.id };
      const p = spots.get(by);
      if (p) return { pos: p };
      for (const [who, what] of on) if (g.jets.get(who)?.team === team) { const m = markOf(g, what); if (m) return { pos: m.pos, id: m.id }; }
      return null;
    },
    dispose: off,
  };
}
export type Laser = ReturnType<typeof createLaser>;
