import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Game, GameEvent, JetState, Loadout, MapId, MatchSetup, World } from '@/contracts';
import { forwardOf } from '@/core/math';
import { createBus } from '@/engine/bus';
import { newJet, resetJet } from '@/flight';
import { createDuel, type DuelResults, fairSpawn, headOn } from '@/modes/duel';
import { createWorld } from '@/world';

const load = (callsign: string): Loadout => ({ jet: 'f22', skin: { pattern: 'plain', main: '#fff', second: '#fff', tips: '#fff' }, callsign, stations: ['heat', 'radar', 'heat', 'laser'] });
const setup = (me = 'p1'): MatchSetup => ({ mode: 'duel', map: 'islands', seed: 7, rule: 'classic', me, players: [{ id: 'p1', team: 'blue', loadout: load('Player 1'), bot: false }, { id: 'p2', team: 'red', loadout: load('Player 1'), bot: false }] });
let world: World;
beforeAll(() => { world = createWorld({ map: 'islands', seed: 7 }); });

/** Just enough game for a mode, without a screen. `link` joins two of them like the online session does. */
function rig(me: string, host: boolean, ownsBoth = false) {
  const s = setup(me), bus = createBus(), jets = new Map<string, JetState>(), log: GameEvent[] = [];
  let done: DuelResults | null = null;
  const g = {
    world, bus, jets, shots: new Map(), time: 0, isHost: host, setup: s, me: undefined as unknown as JetState,
    addJet(o: { id: string; team: 'blue' | 'red'; loadout: Loadout }) { const j = newJet(o.id, o.team, o.loadout, ownsBoth || o.id === me, false); jets.set(o.id, j); if (o.id === me) g.me = j; return j; },
    respawn(id: string, pos: Vector3, quat: Quaternion, speed: number) { resetJet(jets.get(id)!, pos, quat, speed); bus.emit({ t: 'spawn', id, pos: pos.toArray(), quat: quat.toArray() }); },
    finish(_: string, p: unknown) { done = p as DuelResults; },
  };
  const mode = createDuel(s);
  mode.start(g as unknown as Game);
  bus.on((e) => log.push(e));
  return {
    g, mode, bus, log, get done() { return done; },
    run(sec: number) { for (let i = 0; i < Math.round(sec * 60); i++) { mode.tick(1 / 60); g.time += 1 / 60; } },
    kill(target: string, by: string, weapon = 'heat', dist = 900) { const j = jets.get(target)!; j.alive = false; j.hull = 0; bus.emit({ t: 'down', target, by, weapon, dist, pos: [0, 0, 0], streak: 1 }); },
  };
}

describe('Classic', () => {
  it('starts head-on at the same height', () => {
    const [a, b] = headOn(world);
    expect(a.pos.y).toBe(b.pos.y);
    expect(forwardOf(a.quat).dot(forwardOf(b.quat))).toBeCloseTo(-1);
    expect(forwardOf(a.quat).dot(b.pos.clone().sub(a.pos).normalize())).toBeCloseTo(1);
  });
  it('brings you back after 2 s, protected for 3', () => {
    const r = rig('p1', true, true), p2 = r.g.jets.get('p2')!;
    r.kill('p2', 'p1');
    r.run(1.9); expect(p2.alive).toBe(false);
    r.run(0.2); expect(p2.alive).toBe(true);
    expect(p2.safe).toBe(3);
  });
  it('gives the point to the other side when you crash, once per life', () => {
    const r = rig('p1', true, true);
    r.kill('p1', 'p1', 'crash', 0); r.kill('p1', 'p2');
    expect(r.log.filter((e) => e.t === 'score')).toEqual([{ t: 'score', blue: 0, red: 1 }]);
  });
  it('takes the point from a player who leaves the fight', () => {
    for (const [x, y] of [[9000, 800], [0, 9000]]) {
      const r = rig('p1', true, true), p1 = r.g.jets.get('p1')!;
      r.run(0.1); p1.pos.set(x, y, 0); r.run(11);
      expect(p1.alive).toBe(true); expect(r.mode.hud().alert).toMatch(/TURN BACK|TOO HIGH/);
      r.run(1.2); expect(p1.alive).toBe(false);
      expect(r.log.filter((e) => e.t === 'score')).toEqual([{ t: 'score', blue: 0, red: 1 }]);
    }
  });
  it('ends at 5 with the facts for the results screen', () => {
    const r = rig('p1', true, true);
    for (let i = 0; i < 5; i++) {
      if (i === 2) { r.bus.emit({ t: 'cobra', by: 'p1' }); r.run(1.8); }
      r.kill('p2', 'p1', i === 2 ? 'gun' : 'radar', i === 4 ? 2400 : 300); r.run(i < 4 ? 6 : 5);
    }
    expect(r.done).toMatchObject({ won: true, title: 'You win', sub: '5 : 0', heads: ['Player 1', 'Player 2'], best: 'Cobra, then a gun kill in 1.8 seconds.' });
    expect(r.done!.rows).toContainEqual({ label: 'Longest shot', values: ['2.4 km', 'None'] });
    expect(r.log.filter((e) => e.t === 'end')).toHaveLength(1);
  });
  it('agrees on both machines', () => {
    const a = rig('p1', true), b = rig('p2', false);
    const link = (x: typeof a, y: typeof a) => x.bus.on((e, remote) => {
      if (remote || e.t === 'end') return;
      y.bus.emit(e, true);
      if (e.t === 'spawn') resetJet(y.g.jets.get(e.id)!, new Vector3().fromArray(e.pos), new Quaternion().fromArray(e.quat), 200);
    });
    link(a, b); link(b, a);
    for (let i = 0; i < 8 && !a.done; i++) {
      // Each machine reports the end of the jet it flies.
      const [m, target, by] = i % 3 ? [b, 'p2', 'p1'] as const : [a, 'p1', 'p2'] as const;
      m.kill(target, by);
      for (let k = 0; k < 300; k++) { a.run(1 / 60); b.run(1 / 60); }
      expect(a.g.jets.get('p1')!.pos.distanceTo(b.g.jets.get('p1')!.pos)).toBe(0);
    }
    expect([a.done!.sub, b.done!.sub]).toEqual(['5 : 3', '3 : 5']);
    expect([a.done!.won, b.done!.won]).toEqual([true, false]);
    // Same facts, each with their own column first.
    expect(b.done!.rows.map((x) => [...x.values].reverse())).toEqual(a.done!.rows.map((x) => x.values));
    expect(b.done!.best).toBe('A heat seeker from 900 m.');
  });
});

describe.each(['islands', 'canyon', 'snow'] as MapId[])('coming back on %s', (map) => {
  it('is never close, never facing a hill, and quick to work out', () => {
    const w = map === 'islands' ? world : createWorld({ map, seed: 7 });
    let slow = 0;
    for (let i = 0; i < 40; i++) {
      const enemy = { pos: new Vector3(Math.sin(i * 2.4) * i * 110, 0, Math.cos(i * 2.4) * i * 110), quat: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), i) };
      enemy.pos.y = w.height(enemy.pos.x, enemy.pos.z) + 100;
      const t = performance.now(), p = fairSpawn(w, enemy, i);
      slow = Math.max(slow, i ? performance.now() - t : 0);
      expect(p.pos.distanceTo(enemy.pos)).toBeGreaterThan(2500);
      const ahead = p.pos.clone().addScaledVector(forwardOf(p.quat), 1400);
      expect(w.sweep(p.pos, ahead, 3)).toBeNull();
    }
    console.log(map, 'slowest', slow.toFixed(1), 'ms');
  });
});
