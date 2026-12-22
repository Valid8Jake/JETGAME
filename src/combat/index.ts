import type { Combat, Game, JetState } from '@/contracts';
import { roundsFor, WEAPONS } from './weapons';
import { SPECS } from '@/flight/specs';
import { forwardOf } from '@/core/math';
import { DEG } from '@/core/units';
import { clearLine, enemies, LOCK_CONE, markOf, offAngle, TICK } from './aim';
import { createDamage } from './damage';
import { createGround } from './ground';
import { createGuns } from './guns';
import { createLaser } from './laser';
import { createMissiles } from './missiles';
import { combatRules, isSafe } from './rules';
import { createView } from './view';

export { WEAPONS, WEAPON_ORDER, STATION_NAMES, fits, roundsFor, type WeaponSpec } from './weapons';
export { combatRules, isGun, isSafe, type CombatRules } from './rules';
export { bombAim, gunHelp, gunSight, gunTarget, GUN, type Mark } from './aim';

const RELOAD = 9, FLARE_REFILL = 12, FLARES = 3, BETWEEN = 0.3;
interface Seat { reload: [number, number, number, number]; flare: number; wait: number; lost: number; slot: number; see: boolean; clock: number }

export function createCombat(g: Game): Combat {
  const damage = createDamage(g), laser = createLaser(g), guns = createGuns(g), missiles = createMissiles(g, damage, laser), ground = createGround(g, missiles, guns);
  const view = createView(g, missiles, guns, laser);
  const seats = new Map<string, Seat>();
  const fresh = (): Seat => ({ reload: [0, 0, 0, 0], flare: 0, wait: 0, lost: 0, slot: -1, see: false, clock: seats.size * 3 });
  const off = g.bus.on((e) => { if (e.t === 'spawn' || e.t === 'down') { const id = e.t === 'spawn' ? e.id : e.target; seats.delete(id); } });

  const lock = (s: JetState, seat: Seat) => {
    const w = WEAPONS[s.loadout.stations[s.station]], r = combatRules(g);
    if (seat.slot !== s.station) { seat.slot = s.station; s.lock = { targetId: null, progress: 0 }; }
    if (!w.lock) {
      // Bombs: show what the laser could be put on, full once it is.
      const lit = markOf(g, laser.on.get(s.id));
      if (lit) s.lock = { targetId: lit.id, progress: 1 };
      else if (!w.drop) s.lock = { targetId: null, progress: 0 };
      else if (seat.clock % 10 === 0) s.lock = { targetId: laser.inView(s)?.id ?? null, progress: 0 };
      return;
    }
    const tr = SPECS[s.loadout.jet].traits ?? {}, range = w.range * (w.id === 'long' ? (tr.longRange ?? 1) : 1), radar = w.id === 'radar' || w.id === 'long';
    const f = forwardOf(s.quat);
    if (s.ammo[s.station] <= 0 || !r.weapons || (radar && !r.radar)) { s.lock = { targetId: null, progress: 0 }; return; }
    let cur = markOf(g, s.lock.targetId);
    if (cur && cur.jet && cur.jet.cobra > 0 && radar) { cur = null; s.lock = { targetId: null, progress: 0 }; }
    // A little wider to keep a lock than to get one, so it does not flicker at the edge.
    if (cur && (offAngle(f, s.pos, cur.pos) > LOCK_CONE + 2 * DEG || cur.pos.distanceTo(s.pos) > range * 1.05)) seat.lost += TICK;
    else if (cur) { if (seat.clock % 10 === 0) seat.see = clearLine(g, s.pos, cur.pos); seat.lost = seat.see ? 0 : seat.lost + TICK; }
    if (!cur || seat.lost > 0.35) {
      cur = null;
      let best = LOCK_CONE;
      if (seat.clock % 5 === 0) for (const m of enemies(g, s.team, w.targets !== 'ground', w.targets !== 'air')) {
        const a = offAngle(f, s.pos, m.pos);
        if (a < best && m.pos.distanceTo(s.pos) < range && !(radar && m.jet && m.jet.cobra > 0) && clearLine(g, s.pos, m.pos)) { best = a; cur = m; }
      }
      seat.lost = 0; seat.see = !!cur;
      s.lock = { targetId: cur?.id ?? null, progress: 0 };
    }
    if (cur && seat.lost === 0) s.lock.progress = Math.min(1, s.lock.progress + TICK / (w.lock * (tr.lockTime ?? 1)));
  };

  const fly = (s: JetState) => {
    let seat = seats.get(s.id);
    if (!seat) seats.set(s.id, (seat = fresh()));
    const i = s.input, ok = combatRules(g).weapons && !s.onDeck;
    seat.clock++; seat.wait = Math.max(0, seat.wait - TICK);
    for (let k = 0; k < 4; k++) {
      const max = roundsFor(s.loadout.stations[k], SPECS[s.loadout.jet].rounds);
      if (s.ammo[k] >= max) seat.reload[k] = 0;
      else if ((seat.reload[k] += TICK) >= RELOAD) { seat.reload[k] = 0; s.ammo[k]++; }
    }
    if (s.flares >= FLARES) seat.flare = 0;
    else if ((seat.flare += TICK) >= FLARE_REFILL) { seat.flare = 0; s.flares++; }
    if (i.pick) s.station = i.pick - 1;
    else if (i.swap) {
      // Next station that still has something on it.
      let n = (s.station + 1) % 4;
      for (let k = 0; k < 3 && s.ammo[n] <= 0; k++) n = (n + 1) % 4;
      s.station = s.ammo[n] > 0 ? n : (s.station + 1) % 4;
    }
    laser.tick(s, ok && i.use && s.loadout.stations.some((w) => WEAPONS[w].drop));
    lock(s, seat);
    if (i.flare && s.flares > 0 && g.rule !== 'guns') { s.flares--; g.bus.emit({ t: 'flare', by: s.id }); }
    guns.trigger(s, ok && i.gun);
    if (ok && i.fire && seat.wait === 0 && s.ammo[s.station] > 0 && g.rule !== 'guns') { seat.wait = BETWEEN; missiles.fire(s, s.station); s.ammo[s.station]--; }
  };

  return {
    tick() {
      view.tick();
      damage.tick();
      for (const s of [...g.jets.values()]) {
        if (!s.local) continue;
        if (s.alive) fly(s);
        else if (s.lock.targetId || laser.on.has(s.id) || laser.spots.has(s.id)) { s.lock = { targetId: null, progress: 0 }; laser.stop(s.id); }
      }
      missiles.tick(); guns.tick(); ground.tick();
      for (const s of g.jets.values()) if (s.local) s.threat = s.alive && !isSafe(s) && (ground.watched.has(s.id) || missiles.list.some((m) => m.target === s.id));
    },
    frame: (dt) => view.frame(dt),
    dispose() { off(); damage.dispose(); laser.dispose(); guns.dispose(); missiles.dispose(); ground.dispose(); view.dispose(); },
  };
}
