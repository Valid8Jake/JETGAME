import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { DuelRule, Game, GameEvent, JetState, Loadout, MapId, MatchSetup, World } from '@/contracts';
import { combatRules } from '@/combat';
import { createBus } from '@/engine/bus';
import { newJet, resetJet } from '@/flight';
import { createDuel, type DuelResults, link as line } from '@/modes/duel';
import { LADDER, ringAt } from '@/modes/duel/rules';
import { duelState } from '@/modes/duel/state';
import { createWorld } from '@/world';

const load = (callsign: string): Loadout => ({ jet: 'f22', skin: { pattern: 'plain', main: '#fff', second: '#fff', tips: '#fff' }, callsign, stations: ['heat', 'radar', 'heat', 'laser'] });
const worlds = new Map<MapId, World>();
const worldOf = (map: MapId) => worlds.get(map) ?? worlds.set(map, createWorld({ map, seed: 7 })).get(map)!;

/** Two machines, one jet each, joined like the online session joins them. */
function pair(rule: DuelRule, map: MapId = 'islands') {
  const make = (me: string, host: boolean) => {
    const s: MatchSetup = { mode: 'duel', map, seed: 7, rule, me, players: [{ id: 'p1', team: 'blue', loadout: load('Ada'), bot: false }, { id: 'p2', team: 'red', loadout: load('Bo'), bot: false }] };
    const bus = createBus(), jets = new Map<string, JetState>(), log: GameEvent[] = [];
    let done: DuelResults | null = null;
    const g = {
      world: worldOf(map), bus, jets, shots: new Map(), time: 0, isHost: host, setup: s, rule, online: true, me: undefined as unknown as JetState,
      addJet(o: { id: string; team: 'blue' | 'red'; loadout: Loadout }) { const j = newJet(o.id, o.team, o.loadout, o.id === me, false); jets.set(o.id, j); if (o.id === me) g.me = j; return j; },
      respawn(id: string, pos: Vector3, quat: Quaternion, speed: number) { resetJet(jets.get(id)!, pos, quat, speed); bus.emit({ t: 'spawn', id, pos: pos.toArray(), quat: quat.toArray() }); },
      finish(_: string, p: unknown) { done = p as DuelResults; },
    };
    const mode = createDuel(s);
    mode.start(g as unknown as Game);
    bus.on((e) => log.push(e));
    return { g, mode, bus, log, jet: () => jets.get(me)!, get done() { return done as DuelResults | null; } };
  };
  const a = make('p1', true), b = make('p2', false);
  const link = (x: typeof a, y: typeof a) => x.bus.on((e, remote) => {
    if (remote || e.t === 'end') return;
    if (e.t === 'spawn') resetJet(y.g.jets.get(e.id)!, new Vector3().fromArray(e.pos), new Quaternion().fromArray(e.quat), 200);
    y.bus.emit(e, true);
  });
  link(a, b); link(b, a);
  const step = (news: boolean) => {
    // Real jets never hold exactly the same course for long.
    if (news) { a.g.jets.get('p2')!.vel.x += 0.01; b.g.jets.get('p1')!.vel.x += 0.01; }
    for (const m of [a, b]) { m.mode.tick(1 / 60); m.g.time += 1 / 60; }
    a.g.jets.get('p2')!.pos.copy(b.jet().pos); b.g.jets.get('p1')!.pos.copy(a.jet().pos);
  };
  return {
    a, b,
    run(sec: number, news = true) { for (let i = 0; i < Math.round(sec * 60); i++) step(news); },
    /** Each machine reports the end of the jet it flies. */
    down(m: typeof a, weapon = 'heat') { const j = m.jet(), by = j.id === 'p1' ? 'p2' : 'p1'; j.alive = false; j.hull = 0; m.bus.emit({ t: 'down', target: j.id, by, weapon, dist: 500, pos: [0, 0, 0], streak: 1 }); },
    stages: () => [a, b].map((m) => m.log.filter((e) => e.t === 'stage').map((e) => e.t === 'stage' && e.name)),
  };
}
const gunOff = (m: { g: unknown }, id: string) => combatRules(m.g as Game).noGun.has(id);
const subs = (r: ReturnType<typeof pair>) => [r.a.done?.sub, r.b.done?.sub];

describe('Guns only', () => {
  it('leaves nothing but the gun, first to 5', () => {
    const r = pair('guns'), me = r.a.jet();
    r.run(0.2); expect(me.ammo).toEqual([0, 0, 0, 0]); expect(me.flares).toBe(0);
    expect(gunOff(r.a, 'p1')).toBe(false);
    for (let i = 0; i < 5; i++) { r.down(r.b, 'gun'); r.run(i < 4 ? 3 : 6); }
    expect(subs(r)).toEqual(['5 : 0', '0 : 5']);
  });
});

describe('Joust', () => {
  it('gives one missile each, no gun and no flares', () => {
    const r = pair('joust'), me = r.a.jet();
    r.run(0.2);
    expect(me.ammo).toEqual([1, 0, 0, 0]); expect(me.flares).toBe(0);
    expect(gunOff(r.a, 'p1')).toBe(true);
    r.a.bus.emit({ t: 'fire', by: 'p1', weapon: 'heat', id: 's', pos: [0, 0, 0], dir: [0, 0, -1], target: 'p2' });
    r.run(0.1);
    expect(me.ammo).toEqual([0, 0, 0, 0]); expect(r.b.jet().ammo[0]).toBe(1);
    expect([...duelState(r.b.g as unknown as Game)!.spent]).toEqual(['p1']);
  });
  it('makes any clean hit deadly', () => {
    const r = pair('joust');
    r.run(0.2);
    r.a.bus.emit({ t: 'hit', target: 'p2', by: 'p1', dmg: 40, pos: [0, 0, 0], weapon: 'heat' });
    expect(r.b.jet().hull).toBeLessThan(1);
  });
  it('goes again from the other ends when both miss, and ends at 3', () => {
    const r = pair('joust');
    r.run(0.2);
    const from = r.a.jet().pos.clone(), far = r.b.jet().pos.clone();
    r.run(41);
    expect(r.a.jet().pos.distanceTo(far)).toBeLessThan(1); expect(r.b.jet().pos.distanceTo(from)).toBeLessThan(1);
    for (let i = 0; i < 3; i++) { r.down(r.b); r.run(i < 2 ? 4 : 6); }
    expect(subs(r)).toEqual(['3 : 0', '0 : 3']);
    expect(r.stages()[0]).toEqual(r.stages()[1]);
  });
});

describe('One life each', () => {
  it('gives the round to nobody when both go down', () => {
    for (const rule of ['joust', 'ring'] as DuelRule[]) {
      const r = pair(rule);
      r.run(0.2); r.down(r.a); r.run(0.1); r.down(r.b); r.run(1);
      expect(r.b.mode.hud()).toMatchObject({ title: '0 : 0', alert: expect.stringMatching(/BOTH DOWN/) });
      r.run(3); for (const m of [r.a, r.b]) expect(m.jet().alive).toBe(true);
    }
  });
  it('gives it to the first hit when the other comes later', () => {
    const r = pair('joust');
    r.run(0.2); r.down(r.a); r.run(0.4); r.down(r.b); r.run(1);
    expect(r.b.mode.hud().title).toBe('1 : 0');
  });
  it('never ties more than twice in a row, and favours nobody', () => {
    const r = pair('joust');
    r.run(0.2);
    for (let i = 0; i < 30 && !r.a.done; i++) { r.down(r.a); r.down(r.b); r.run(4); }
    r.run(3);
    expect(subs(r)).toEqual(['2 : 3', '3 : 2']);
  });
});

describe('Shrinking ring', () => {
  it('halves every 40 s', () => { expect(ringAt(0)).toBe(4000); expect(ringAt(40)).toBeCloseTo(2000); expect(ringAt(80)).toBeCloseTo(1000); });
  it('wears you down outside and gives the round away', () => {
    const r = pair('ring');
    r.run(0.2); r.a.jet().pos.set(0, 900, 0); r.b.jet().pos.set(5000, 900, 0);
    r.run(2); expect(r.b.jet().hull).toBeLessThan(80); expect(r.a.jet().hull).toBe(100);
    expect(r.b.mode.hud().alert).toBe('GET BACK IN THE RING');
    r.run(5.5); expect(r.b.jet().alive).toBe(false);
    r.run(1);
    expect(r.b.mode.hud().title).toBe('0 : 1');
  });
  it('keeps the loser out until the next round, first to 3 of 5', () => {
    const r = pair('ring');
    r.run(0.2);
    for (const m of [r.a, r.b, r.a, r.b, r.a]) { r.down(m); r.run(2); expect(m.jet().alive).toBe(false); r.run(2); }
    r.run(3);
    expect(subs(r)).toEqual(['2 : 3', '3 : 2']);
  });
  it('carries on when the host leaves between rounds', () => {
    const r = pair('ring');
    r.run(0.2); r.down(r.a); r.run(1);
    r.a.g.isHost = false; r.b.g.isHost = true;
    r.run(4);
    expect(r.b.jet().alive).toBe(true); expect(r.stages()[1]).toEqual(['round 0', 'round 1']);
  });
});

describe('Cat and mouse', () => {
  it('starts the hunter behind the mouse, who cannot shoot', () => {
    for (const map of ['canyon', 'islands'] as MapId[]) {
      const r = pair('catmouse', map), [m, h] = [r.a.jet(), r.b.jet()];
      expect(m.safe).toBeLessThan(1);
      const to = m.pos.clone().sub(h.pos);
      expect(to.length()).toBeGreaterThan(400); expect(to.length()).toBeLessThan(1500);
      expect(new Vector3(0, 0, -1).applyQuaternion(h.quat).dot(to.normalize())).toBeGreaterThan(0.7);
      r.run(0.2);
      expect(m.safe).toBeGreaterThan(4); expect(h.safe).toBeLessThan(1);
      expect(m.ammo).toEqual([0, 0, 0, 0]); expect(gunOff(r.a, 'p1')).toBe(true);
      expect(gunOff(r.b, 'p2')).toBe(false);
    }
  });
  it('swaps after a catch, and the longer run wins', () => {
    const r = pair('catmouse', 'canyon');
    r.run(3); r.down(r.a); r.run(3.2);
    expect(r.b.mode.hud().sub).toMatch(/^YOU RUN +(2\.9|3\.0) TO BEAT/);
    expect(gunOff(r.b, 'p2')).toBe(true); expect(gunOff(r.a, 'p1')).toBe(false);
    r.run(4.5);
    expect(r.a.done).toBeNull(); r.run(4);
    expect(r.b.done).toMatchObject({ won: true }); expect(r.a.done).toMatchObject({ won: false });
    expect(r.a.done!.sub.split(' : ').reverse().join(' : ')).toBe(r.b.done!.sub);
  });
  it('stops the clock while a line is down, and gives back the seconds nobody noticed', () => {
    const r = pair('catmouse', 'canyon'), was = line.together, fly = r.run;
    const clock = (m: typeof r.a) => duelState(m.g as unknown as Game)!.time;
    try {
      fly(3); r.down(r.a); fly(3.1); fly(2);
      const before = clock(r.a);
      // Dead for 2 s before anyone knows, longer than the time to beat. Then 6 s of waiting.
      fly(2, false); expect(r.a.done).toBeNull(); expect(r.a.mode.hud().title).not.toMatch(/^3\.0 : 3\.0$/);
      line.together = () => false; fly(6, false);
      for (const m of [r.a, r.b]) expect(Math.abs(clock(m) - before)).toBeLessThan(0.1);
      line.together = () => true; fly(0.2);
      expect(clock(r.a)).toBeCloseTo(clock(r.b), 5); expect(clock(r.a) - before).toBeLessThan(0.3);
      expect(r.a.log.filter((e) => e.t === 'end')).toHaveLength(0);
      r.down(r.b); fly(5);
      expect(r.a.done).toMatchObject({ won: true }); expect(r.b.done).toMatchObject({ won: false });
      expect(subs(r)[1]).toBe(subs(r)[0]!.split(' : ').reverse().join(' : '));
    } finally { line.together = was; }
  });
  it('catches a mouse who climbs out', () => {
    const r = pair('catmouse', 'canyon');
    r.run(0.2); r.a.jet().pos.y = 900; r.run(4); expect(r.a.mode.hud().alert).toMatch(/STAY LOW/);
    r.run(1.5); expect(r.a.jet().alive).toBe(false);
  });
  it('is a draw when both last every run', () => {
    const r = pair('catmouse', 'canyon');
    r.run(4 * 94 + 6);
    expect([r.a.done?.title, r.b.done?.title]).toEqual(['A draw', 'A draw']); expect(r.a.done!.sub).toBe('90.0 : 90.0');
  });
});

describe('Weapon ladder', () => {
  it('has no flares, and one missile is enough, but not one bullet', () => {
    const r = pair('ladder'), foe = r.b.jet(), hit = (weapon: string) => r.a.bus.emit({ t: 'hit', target: 'p2', by: 'p1', dmg: 8, pos: [0, 0, 0], weapon });
    r.run(0.2); expect(foe.flares).toBe(0);
    foe.safe = 0; hit('gun'); expect(foe.hull).toBe(100);
    foe.safe = 2; hit('long'); expect(foe.hull).toBe(100);
    foe.safe = 0; hit('long'); expect(foe.hull).toBeLessThan(1);
  });
  it('hangs the next weapon after every kill, on both machines', () => {
    const r = pair('ladder');
    for (let i = 0; i < 6; i++) {
      const w = LADDER[i];
      r.run(0.1);
      expect(gunOff(r.a, 'p1')).toBe(!!w); expect(gunOff(r.b, 'p2')).toBe(true);
      if (w) for (const m of [r.a, r.b]) expect(m.g.jets.get('p1')!.loadout.stations).toEqual([w, w, w, w]);
      else expect(r.a.jet().ammo).toEqual([0, 0, 0, 0]);
      expect(r.b.jet().loadout.stations[0]).toBe('long');
      r.down(r.b); r.run(i < 5 ? 2.5 : 6);
    }
    expect(subs(r)).toEqual(['6 : 0', '0 : 6']);
  });
});
