import type { Game, JetState, Target } from '@/contracts';
import { SPECS } from '@/flight/specs';
import { hash2 } from '@/core/noise';
import { Vector3 } from '@/core/math';
import { DEG } from '@/core/units';
import { clearLine, lead, markOf, TICK } from './aim';
import type { Guns } from './guns';
import type { Missiles } from './missiles';
import { combatRules, isGun, isSafe } from './rules';

const AA = { range: 1300, speed: 900, rate: 9, damage: 3, burst: 1.1, rest: 1.7, react: 0.7 };
interface Site { prey: string | null; seen: number; lost: number; wait: number; look: number; phase: number }
/** SAM sites, search radars and guns on the ground. Every machine works out who is being watched, for the warning; only the host shoots. */
export function createGround(g: Game, missiles: Missiles, guns: Guns) {
  const sites = new Map<string, Site>(), from = new Vector3(), d = new Vector3();
  let tick = 0;
  /** Jets a site is lining up on right now. */
  const watched = new Set<string>();
  /** Launches start the wait on every machine, so a guest's warning runs on the host's clock. */
  const off = g.bus.on((e) => { if (e.t === 'fire' && e.weapon === 'sam') { const s = sites.get(e.by); if (s) { s.wait = combatRules(g).samReload; s.seen = 0; } } });
  const inSight = (t: Target, j: JetState, range: number, floor: number) =>
    j.team !== t.team && j.alive && !j.onDeck && !isSafe(j) && j.pos.distanceTo(t.pos) < range && j.pos.y - g.world.height(j.pos.x, j.pos.z) > floor && clearLine(g, from.copy(t.pos).setY(t.pos.y + t.radius), j.pos);
  const pick = (t: Target, range: (j: JetState) => number, floor: number, helpers: Target[]): string | null => {
    let best: JetState | null = null;
    for (const j of g.jets.values()) {
      if (best && best.pos.distanceTo(t.pos) <= j.pos.distanceTo(t.pos)) continue;
      if (inSight(t, j, range(j), floor) || (j.pos.distanceTo(t.pos) < range(j) && helpers.some((h) => inSight(h, j, range(j), floor)))) best = j;
    }
    return best?.id ?? null;
  };
  return {
    watched,
    tick() {
      const r = combatRules(g);
      tick++; watched.clear();
      let i = 0;
      for (const t of g.targets.values()) {
        i++;
        const gun = isGun(t);
        if (t.hull <= 0 || (!gun && t.kind !== 'sam')) { sites.delete(t.id); continue; }
        let s = sites.get(t.id);
        if (!s) sites.set(t.id, (s = { prey: null, seen: 0, lost: 0, wait: 0, look: 0, phase: 0 }));
        s.wait = Math.max(0, s.wait - TICK);
        // Looking round is the slow part, so each site does it five times a second, in turn.
        if ((tick + i * 5) % 12 === 0) {
          const helpers = gun ? [] : [...g.targets.values()].filter((h) => h.kind === 'radar' && h.team === t.team && h.hull > 0);
          const p = gun ? pick(t, (j) => (r.sight && !r.sight(t, j) ? 0 : AA.range), -99, []) : pick(t, (j) => r.samRange * (SPECS[j.loadout.jet].traits?.samRange ?? 1), r.samFloor, helpers);
          if (p) { if (p !== s.prey) s.seen = 0; s.prey = p; s.lost = 0; } else s.lost += 12 * TICK;
          if (s.lost > 0.4) { s.prey = null; s.seen = 0; }
        }
        const prey = markOf(g, s.prey);
        if (!prey) continue;
        s.seen += TICK;
        if (gun) {
          s.phase = (s.phase + TICK) % (AA.burst + AA.rest);
          if (!g.isHost || s.seen < AA.react || s.phase > AA.burst || s.wait > 0) continue;
          s.wait = 1 / AA.rate;
          from.copy(t.pos); from.y += t.radius + 1.5;
          lead(from, prey, AA.speed, d);
          // Each burst starts wide and walks in, so you see it coming.
          const off = (1 - s.phase / AA.burst) * 4 * DEG, a = hash2(tick, i, 9) * 6.283;
          d.x += Math.cos(a) * off; d.y += Math.abs(Math.sin(a)) * off; d.z += Math.sin(a) * off; d.normalize();
          guns.shoot(t.id, t.team, from, d, AA.speed, AA.range, AA.damage * r.flak, 0.8 * DEG);
          continue;
        }
        if (s.wait > 0) continue;
        const inAir = missiles.list.reduce((k, m) => k + (m.weapon === 'sam' && m.target === s.prey ? 1 : 0), 0);
        // Two at once is enough for anybody.
        if (inAir >= 2) { s.seen = 0; continue; }
        watched.add(prey.id);
        if (s.seen >= r.samWarn && g.isHost) { from.copy(t.pos); from.y += t.radius + 3; missiles.launchSam(t.id, t.team, from, prey.id); }
      }
    },
    dispose: off,
  };
}
