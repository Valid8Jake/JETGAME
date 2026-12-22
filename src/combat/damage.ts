import type { Boom, Game, GameEvent } from '@/contracts';
import { SPECS } from '@/flight/specs';
import { Vector3 } from '@/core/math';
import { enemies, type Mark } from './aim';
import { isSafe } from './rules';

const DOWN_AT = 0.4;
/**
 * Whoever fired decides what was hit and says so with `hit`. Whoever owns the victim takes the damage off and says `down`:
 * a jet's own machine for jets, the host for ground targets.
 */
export function createDamage(g: Game) {
  const full = new Map<string, number>(), streaks = new Map<string, number>(), lastHit = new Map<string, string>();
  const at = new Vector3();
  const down = (id: string, by: string, weapon: string, pos: Vector3) => {
    const from = g.jets.get(by)?.pos ?? g.targets.get(by)?.pos;
    g.bus.emit({ t: 'down', target: id, by, weapon, dist: from ? from.distanceTo(pos) : 0, pos: pos.toArray(), streak: by === id ? 0 : (streaks.get(by) ?? 0) + 1 });
  };
  const onHit = (e: Extract<GameEvent, { t: 'hit' }>) => {
    if (e.weapon === 'crash') return; // Flight has already taken it off.
    const j = g.jets.get(e.target);
    if (j) {
      if (j === g.me) g.fx.shake(Math.min(1, 0.15 + e.dmg * 0.02));
      if (!j.local || !j.alive || isSafe(j)) return;
      j.hull = Math.max(0, j.hull - (e.dmg * 100) / SPECS[j.loadout.jet].hull);
      if (j.hull > 0) return;
      j.alive = false;
      if (j.pos.y - g.world.height(j.pos.x, j.pos.z) < 14) g.boom({ kind: 'blast', x: j.pos.x, y: j.pos.y, z: j.pos.z, radius: 12, dig: 0.8, power: 2, by: e.by });
      down(j.id, e.by, e.weapon ?? 'gun', j.pos);
      return;
    }
    const t = g.targets.get(e.target);
    // A target built out of blocks dies with its blocks, never from numbers alone.
    if (!t || t.hull <= 0 || t.structure) return;
    if (!full.has(t.id)) full.set(t.id, t.hull);
    if (!g.isHost) { t.hull = Math.max(1, t.hull - e.dmg); return; }
    t.hull = Math.max(0, t.hull - e.dmg);
    if (t.hull > 0) return;
    g.boom({ kind: 'blast', x: t.pos.x, y: t.pos.y, z: t.pos.z, radius: 7, dig: 0.4, power: 2, by: e.by });
    down(t.id, e.by, e.weapon ?? 'gun', t.pos);
  };
  const off = g.bus.on((e) => {
    if (e.t === 'hit') onHit(e);
    else if (e.t === 'down') {
      streaks.set(e.target, 0);
      if (e.by !== e.target) streaks.set(e.by, e.streak);
      const j = g.jets.get(e.target), t = g.targets.get(e.target);
      if (j) { j.alive = false; j.hull = 0; }
      if (t) t.hull = 0;
      if (e.weapon !== 'crash') g.fx.explosion(at.fromArray(e.pos), t ? Math.max(10, t.radius) : 14);
    } else if (e.t === 'broken') for (const b of e.broken.blocks) lastHit.set(b.structure, e.boom.by);
  });
  return {
    /** Something went off here. The machine that owns the weapon calls this. `direct` has been paid already. */
    splash(b: Omit<Boom, 'seq'>, weapon: string, dmg: number, direct?: string) {
      const team = g.jets.get(b.by)?.team ?? g.targets.get(b.by)?.team;
      if (!team) return;
      at.set(b.x, b.y, b.z);
      const hits: [Mark, number][] = [];
      for (const m of enemies(g, team, true, true)) {
        const gap = Math.max(0, m.pos.distanceTo(at) - m.radius);
        // Full damage in the inner half, down to a third at the edge.
        if (m.id !== direct && gap < b.radius) hits.push([m, dmg * Math.min(1, 1.67 - (1.34 * gap) / b.radius)]);
      }
      for (const [m, n] of hits) g.bus.emit({ t: 'hit', target: m.id, by: b.by, dmg: n, pos: m.pos.toArray(), weapon });
    },
    tick() {
      for (const t of g.targets.values()) {
        if (!t.structure || t.hull <= 0) continue;
        if (!full.has(t.id)) full.set(t.id, t.hull);
        const left = g.world.standing(t.structure);
        if (left >= DOWN_AT) t.hull = Math.max(1, full.get(t.id)! * Math.min(1, (left - DOWN_AT) / (1 - DOWN_AT)));
        else if (g.isHost) { t.hull = 0; down(t.id, lastHit.get(t.structure) ?? t.id, 'blast', t.pos); }
      }
    },
    dispose: off,
  };
}
export type Damage = ReturnType<typeof createDamage>;
