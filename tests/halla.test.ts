import { Quaternion, Vector3 } from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Boom, Fx, Game, GameEvent, Input, JetState, MatchSetup, Mode } from '@/contracts';
import { createPilot, giveOrder } from '@/ai';
import { createCombat } from '@/combat';
import { fits } from '@/combat/weapons';
import { defaultProfile } from '@/engine/profile';
import { newJet, resetJet, stepJet } from '@/flight';
import { boats, BOATS, boatsPast, THROUGH, timeToDrop } from '@/halla/convoy';
import { decide, FINCH } from '@/halla/finch';
import { BERGS, FORT_Z, KITE, KITE_HOLD, laneX, legAim, MINES, MOORINGS } from '@/halla/site';
import { forgetPlace, SHIP_AT } from '@/halla/place';
import { BRIEF, OPENING, SAY, type StageName } from '@/halla/story';
import { blankInput } from '@/input/defaults';
import def from '@/modes/halla';
import { createWorld } from '@/world';

const DT = 1 / 60;
type Hand = (g: Game, me: JetState, i: Input) => void;
/** The engine's match loop without a screen, as in strike.test.ts. Weapons, bots and the world are the real ones. */
function play(human: Hand, o: { players?: MatchSetup['players']; me?: string; difficulty?: 'easy' | 'normal' | 'ace' } = {}) {
  const profile = defaultProfile(), nothing = () => {};
  profile.settings.difficulty = o.difficulty ?? 'normal';
  const setup: MatchSetup = { mode: 'halla', map: 'strait', seed: 23, me: o.me ?? 'p1', players: o.players ?? [{ id: 'p1', team: 'blue', loadout: profile.loadout, bot: false }] };
  const world = createWorld(def.level(setup)), log: GameEvent[] = [], ears: ((e: GameEvent, r: boolean) => void)[] = [], pilots = new Map<string, ReturnType<typeof createPilot>>();
  const fx = { puff: nothing, explosion: nothing, ring: nothing, chunks: nothing, shake: nothing, flash: nothing, update: nothing, dispose: nothing } as Fx;
  let seq = 0, left: { screen: string; params?: Record<string, unknown> } | null = null;
  const mode: Mode = def.create(setup);
  const g = {
    phase: 'play', settings: profile.settings, sound: { play: nothing, loop: nothing, duck: nothing, unlock: async () => {}, update: nothing }, shots: new Map(), soldiers: new Map(), world, jets: new Map(), targets: new Map(),
    bus: { emit(e: GameEvent) { log.push(e); if (e.t === 'boom') { g.booms.push(e.boom); const boom = e.boom; g.bus.emit({ t: 'broken', boom, broken: world.apply(boom) }); } for (const f of [...ears]) f(e, false); }, on(f: (e: GameEvent, r: boolean) => void) { ears.push(f); return () => ears.splice(ears.indexOf(f), 1); } },
    time: 0, isHost: true, setup, fx, online: false, booms: [] as Boom[], timeScale: 1, rules: { boostRefill: true, brake: true, groundAssist: true, wind: new Vector3(), holdInverted: false },
    boom(b: Omit<Boom, 'seq'>) { g.bus.emit({ t: 'boom', boom: { ...b, seq: ++seq } }); },
    addJet(a: Parameters<Game['addJet']>[0]) { const s = newJet(a.id, a.team, a.loadout, a.local ?? (a.id === setup.me || !!a.bot), !!a.bot); g.jets.set(a.id, s); if (a.bot) pilots.set(a.id, createPilot(a.skill ?? profile.settings.difficulty)); if (a.id === setup.me) g.me = s; return s; },
    removeJet(id: string) { g.jets.delete(id); },
    respawn(id: string, pos: Vector3, quat: Quaternion, speed: number) { resetJet(g.jets.get(id)!, pos, quat, speed); g.bus.emit({ t: 'spawn', id, pos: pos.toArray(), quat: quat.toArray() }); },
    finish(screen: string, params?: Record<string, unknown>) { left = { screen, params }; },
  } as unknown as Game;
  mode.start(g);
  const combat = createCombat(g);
  const step = () => {
    for (const s of [...g.jets.values()]) {
      if (s === g.me) { Object.assign(s.input, blankInput()); human(g, s, s.input); }
      else if (s.local && s.alive) pilots.get(s.id)?.think(g, s, DT, s.input);
      if (s.alive && s.local) stepJet(g, s, s.input, DT);
    }
    combat.tick(DT); mode.tick(DT); g.time += DT;
  };
  const run = (seconds: number, stop: () => boolean = () => false) => { for (let i = 0; i < seconds * 60 && !left && !stop(); i++) step(); };
  return { g, log, mode, step, run, stages: () => log.flatMap((e) => (e.t === 'stage' ? [e.name] : [])), get left() { return left; }, get ship() { return g.targets.get('patience')!; }, jump: (name: StageName) => g.bus.emit({ t: 'stage', name, at: g.time }) };
}
type Play = ReturnType<typeof play>;

/** A player who knows the job: the shared bot, with Finch's own plan and no waiting. */
function able(from: StageName = 'swell'): Hand {
  const pilot = createPilot('normal');
  let last = '', stage = from, on: Game | null = null;
  return (g, me, i) => {
    if (on !== g) { on = g; g.bus.on((e) => { if (e.t === 'stage' && e.name in OPENING) stage = e.name as StageName; }); }
    const z = g.targets.get('patience')!.pos.z, has = (id: string) => g.targets.has(id);
    let [key, order] = decide(g, me, {
      stage, lead: me, shipZ: z, stuckFor: 99, berg: BERGS.findIndex((_, k) => has(`berg-${k + 1}`)), lit: null, lamps: [has('light-1'), has('light-2')],
      legs: ([-1, 1] as const).filter((k) => has(k < 0 ? 'leg-1' : 'leg-2')), moor: [0, 1, 2, 3].filter((k) => has(`moor-${k + 1}`)), quiet: stage === 'kite' ? 12 : 99,
    });
    if (key === 'wing') { key = `ship${Math.round(z / 300)}`; order = { do: 'patrol', at: { x: laneX(z), y: 260, z }, radius: 600 }; }
    if (key !== last) { last = key; giveOrder(me, order); }
    pilot.think(g, me, DT, i);
  };
}
const drift: Hand = (_g, _me, i) => { i.throttle = 1; };
/** Sits safely out of the way and does nothing. */
const idle: Hand = (_g, me) => { me.pos.set(0, 1500, 5200); me.hull = 100; };

const MATES: MatchSetup['players'] = [{ id: 'p1', team: 'blue', loadout: defaultProfile().loadout, bot: false }, { id: 'p2', team: 'blue', loadout: { ...defaultProfile().loadout, callsign: 'Wren' }, bot: false }];
const blast = (m: Play, p: { x: number; y: number; z: number }, radius = 20, power = 3, by = 'p1') => m.g.boom({ kind: 'blast', x: p.x, y: p.y, z: p.z, radius, dig: 0, power, by });
/** Both jets high over the open sea, out of everything. */
const away = (m: Play) => { for (const j of m.g.jets.values()) if (j.team === 'blue') m.g.respawn(j.id, new Vector3(0, 1500, 5600), new Quaternion(), 200); };

describe('Light for Halla', () => {
  beforeEach(forgetPlace);
  for (const difficulty of ['easy', 'normal'] as const) it(`goes from the open sea to the quay, ${difficulty}`, () => {
    const m = play(able(), { difficulty });
    for (let i = 0; i < 60 * 600 && !m.left; i++) { m.step(); if (i % 60 === 0) m.mode.hud(); }
    expect(m.stages()).toEqual(['floes', 'sisters', 'door', 'kite', 'harbour', 'won']);
    expect(m.left!.params).toMatchObject({ won: true });
    expect(m.g.time).toBeGreaterThan(300); expect(m.g.time).toBeLessThan(520);
    expect(m.g.world.standing('kite')).toBeLessThan(0.45); expect(m.g.world.standing('halla-church')).toBe(1);
  }, 120000);

  it('needs you: with nobody helping, Finch opens the ice but she is lost at the Sisters', () => {
    const m = play(idle); m.run(700);
    expect(m.stages()).toEqual(['floes', 'sisters', 'sunk']);
    expect(m.left!.params).toMatchObject({ won: false });
  }, 120000);

  it('one mine sets off the chain and the ice opens', () => {
    const m = play(idle); m.jump('floes'); m.run(0.2);
    expect(m.g.targets.has('berg-1')).toBe(true);
    blast(m, { x: MINES[0].x, y: 3, z: MINES[0].z }, 3, 1); m.run(2);
    for (let i = 1; i <= 5; i++) expect(m.g.world.standing(`mine-${i}`)).toBeLessThan(0.5);
    expect(m.g.world.standing('mine-6')).toBe(1);
    expect(m.g.targets.has('berg-1')).toBe(false); expect(m.g.targets.has('berg-2')).toBe(true);
    m.run(45); expect(m.ship.pos.z).toBeLessThan(BERGS[0] - 60);
  }, 60000);

  it('waits at ice nobody has opened, and is squeezed there', () => {
    const m = play(idle); m.g.jets.get('finch')!.loadout.stations.fill('heat'); m.jump('floes'); m.ship.pos.z = 2850; m.run(14);
    expect(m.ship.pos.z).toBeGreaterThan(BERGS[0] + 20); expect(m.ship.hull).toBeLessThan(100);
  }, 60000);

  it('a fort only shoots at the jet in its light', () => {
    const m = play(drift); m.ship.pos.z = 1300; m.jump('sisters');
    // Two jets hung in the air one over the other, both well in range.
    for (const [id, y] of [['p1', 160], ['finch', 420]] as const) { const j = m.g.jets.get(id)!; j.local = false; j.vel.set(0, 0, 0); j.pos.set(laneX(FORT_Z), y, FORT_Z + 700); }
    m.run(12);
    const shot = new Set(m.log.flatMap((e) => (e.t === 'hit' && e.by.startsWith('gun-') ? [e.target] : [])));
    expect([...shot]).toEqual(['p1']);
    // Out goes one lamp: its two guns are finished, the other fort's are not.
    blast(m, m.g.targets.get('light-1')!.pos, 6, 1);
    expect(['gun-1', 'gun-2', 'gun-3', 'gun-4'].map((id) => m.g.targets.has(id))).toEqual([false, false, true, true]);
    blast(m, m.g.targets.get('light-2')!.pos, 6, 1); m.run(0.2);
    expect(m.stages().at(-1)).toBe('door');
  }, 60000);

  it('one leg holds the arch up, two bring it down on the boats', () => {
    const m = play(idle); m.ship.pos.z = 300; m.jump('door'); away(m);
    blast(m, legAim(-1), 24); m.run(0.1);
    expect(m.g.world.standing('span')).toBeGreaterThan(0.5); expect(m.g.targets.has('leg-1')).toBe(false); expect(m.g.targets.has('leg-2')).toBe(true);
    m.g.targets.get('patience')!.pos.z = THROUGH - 20; m.run(1);
    blast(m, legAim(1), 24); expect(m.g.world.standing('span')).toBeLessThan(0.5);
    m.run(40, () => m.stages().includes('kite'));
    expect(m.stages()).toContain('kite'); expect(boats(m.g)).toHaveLength(0);
    expect(m.log.filter((e) => e.t === 'down' && e.by === 'arch').length).toBeGreaterThanOrEqual(BOATS - 2);
  }, 60000);

  /** One leg is gone and she has just gone under. Finch is sent off, so the second leg is up to the test. */
  const under = (hand: Hand = idle, difficulty: 'easy' | 'normal' = 'normal') => {
    const m = play(hand, { difficulty }); m.ship.pos.z = 300; m.jump('door'); away(m); m.g.jets.get('finch')!.loadout.stations.fill('heat');
    blast(m, legAim(-1), 24); m.run(60, () => m.ship.pos.z < THROUGH); m.step(); return m;
  };
  const title = (m: Play) => m.mode.hud().title ?? '';

  it('counts down to the last moment the arch can catch them all, and means it', () => {
    const m = under(), given = timeToDrop(m.g)!.first;
    expect(given).toBeGreaterThan(30); expect(title(m)).toBe(`DROP THE ARCH: ${Math.ceil(given)}`);
    m.run(given - 2); expect(boatsPast(m.g)).toHaveLength(0); expect(title(m)).toBe('DROP THE ARCH: 2');
    blast(m, legAim(1), 24); m.run(20, () => m.stages().includes('kite'));
    expect(m.stages().at(-1)).toBe('kite'); expect(m.log.filter((e) => e.t === 'down' && e.by === 'arch')).toHaveLength(BOATS);
  }, 60000);

  it('says so when boats get through, and stops asking for the arch once none are left to catch', () => {
    const m = under(); m.run(timeToDrop(m.g)!.first + 1);
    const some = boatsPast(m.g).length; expect(some).toBeGreaterThan(0); expect(some).toBeLessThan(BOATS);
    expect(m.mode.hud().alert).toContain('GOT THROUGH'); expect(title(m)).toContain('DROP THE ARCH');
    m.run(12, () => !timeToDrop(m.g)); m.step(); const late = m.mode.hud();
    expect(late.title ?? '').not.toContain('ARCH'); expect(late.alert).toBe(`${BOATS} BOATS GOT THROUGH, SINK THEM`); expect(late.topLeft).toContain('Too late for the arch. Sink them');
    m.ship.hull = 1; m.run(10, () => m.stages().includes('sunk')); m.step(); expect(m.mode.hud().sub).toContain('DROP THE ARCH'); m.run(12);
    expect(JSON.stringify(m.left!.params)).toContain('Sunk by the raider boats');
  }, 60000);

  for (const difficulty of ['easy', 'normal'] as const) it(`missing the arch altogether can still be saved with guns, ${difficulty}`, () => {
    const fly = able('door'); let free = false;
    const m = under((g, me, i) => (free ? fly(g, me, i) : idle(g, me, i)), difficulty);
    m.run(60, () => !timeToDrop(m.g)); free = true; away(m); m.g.jets.get('finch')!.loadout.stations = [...FINCH.stations];
    m.run(240, () => m.stages().includes('kite') || m.stages().includes('sunk'));
    expect(m.stages().at(-1)).toBe('kite'); expect(m.ship.hull, 'hull').toBeGreaterThan(20);
  }, 120000);

  it('an arch dropped before she gets there still stops the boats, and lets her by', () => {
    const m = play(idle); m.ship.pos.z = 500; m.jump('door'); away(m); m.run(0.1);
    blast(m, legAim(-1), 24); blast(m, legAim(1), 24); m.run(120, () => m.stages().includes('kite') || m.stages().includes('sunk'));
    expect(m.stages().at(-1)).toBe('kite');
  }, 60000);

  it('Fly again picks up at the stage where she was lost, with the way there open', () => {
    for (const name of ['sisters', 'door', 'kite', 'harbour'] as const) {
      const lost = play(idle); lost.jump(name); lost.ship.hull = -9; lost.run(6); expect(lost.left!.params, name).toMatchObject({ won: false });
      const m = play(drift); m.run(0.1);
      expect(m.stages(), name).toEqual([name]); expect(m.ship.hull).toBeGreaterThan(99); expect(m.ship.pos.z).toBeCloseTo(SHIP_AT[name], -1);
      for (const j of m.g.jets.values()) if (j.team === 'blue') { expect(j.alive).toBe(true); expect(j.pos.distanceTo(m.ship.pos), `${name} ${j.id}`).toBeLessThan(1400); }
      m.run(3, () => m.ship.pos.z < SHIP_AT[name] - 3); expect(m.ship.pos.z, name).toBeLessThan(SHIP_AT[name]);
      if (name !== 'sisters') expect(m.g.world.standing('berg-1')).toBeLessThan(0.7);
      // Only once: leaving and coming back starts from the sea.
      const next = play(drift); next.run(0.1); expect(next.stages()).toEqual([]);
    }
    const over = play(idle, { players: MATES }); over.jump('kite'); over.ship.hull = -9; over.run(6);
    const other = play(drift); other.run(0.1); expect(other.stages()).toEqual([]);
  }, 60000);

  for (const name of ['sisters', 'door', 'kite', 'harbour'] as const) it(`picked up at ${name}, it can be flown to the quay`, () => {
    const lost = play(idle); lost.jump(name); lost.ship.hull = -9; lost.run(6);
    const m = play(able()); m.run(500, () => !!m.left);
    expect(m.left!.params).toMatchObject({ won: true });
  }, 120000);

  it('the Kite hangs on by any one cable, and one bomb on a cable is as good as on its winch', () => {
    const m = play(idle); m.jump('kite'); m.run(0.1);
    const mid = (i: number) => ({ x: (MOORINGS[i].x + KITE.x) / 2, y: 145, z: (MOORINGS[i].z + KITE.z) / 2 + Math.sign(MOORINGS[i].z - KITE.z) * 20 });
    blast(m, mid(0), 24); blast(m, { x: MOORINGS[1].x, y: 12, z: MOORINGS[1].z }); blast(m, mid(2), 24);
    expect(m.g.targets.has('moor-4')).toBe(true); expect(['moor-1', 'moor-2', 'moor-3'].some((id) => m.g.targets.has(id))).toBe(false);
    expect(m.g.world.standing('kite')).toBeGreaterThan(0.6);
    blast(m, { x: MOORINGS[3].x, y: 12, z: MOORINGS[3].z }); expect(m.g.world.standing('kite')).toBeLessThan(0.45);
    m.run(6); expect(m.stages().at(-1)).toBe('harbour'); expect([...m.g.jets.values()].some((j) => j.team === 'red')).toBe(false);
  }, 60000);

  it('brings a lost jet back behind the ship with open air ahead, wherever she is', () => {
    for (const z of [3350, 2200, 1120, 0, KITE_HOLD, -2450]) {
      const m = play(drift); m.jump('harbour'); m.ship.pos.z = z; away(m);
      const { me } = m.g; me.hull = 0; me.alive = false; m.g.bus.emit({ t: 'down', target: 'p1', by: 'p1', weapon: 'crash', dist: 0, pos: me.pos.toArray(), streak: 0 });
      m.run(9.5); expect(me.alive).toBe(false);
      m.run(1, () => me.alive); expect(me.alive).toBe(true); expect(me.safe).toBeGreaterThan(2);
      const a = me.pos.clone(), b = a.clone().addScaledVector(new Vector3(0, 0, -1).applyQuaternion(me.quat), 700);
      for (let k = 0; k <= 20; k++) { const p = a.clone().lerp(b, k / 20); expect(p.y, `${z}`).toBeGreaterThan(m.g.world.height(p.x, p.z) + 20); }
      expect(m.g.world.sweep(a, b, 8), `${z}`).toBeNull();
    }
  }, 120000);

  it('a pass close to the ship loads and patches a jet', () => {
    const m = play((_g, me) => { me.pos.copy(m.ship.pos).add(new Vector3(120, 90, 0)); }); m.run(7);
    m.g.me.hull = 30; m.g.me.ammo.fill(0); m.step();
    expect(m.g.me.hull).toBe(100); expect(Math.min(...m.g.me.ammo)).toBeGreaterThan(0);
  });

  it('with a friend: the guest follows the host, has no Finch, and never moves the ship or the story', () => {
    const guest = play(drift, { players: MATES, me: 'p2' }); (guest.g as { isHost: boolean }).isHost = false;
    expect([...guest.g.jets.keys()]).toEqual(['p1', 'p2']);
    const z = guest.ship.pos.z; guest.run(6); expect(guest.stages()).toEqual([]);
    guest.jump('floes'); guest.run(3); expect(guest.ship.pos.z).toBe(z);
    // A friend who comes back late hears the booms first, then only the latest stage.
    const late = play(drift, { players: MATES, me: 'p2' }); (late.g as { isHost: boolean }).isHost = false;
    blast(late, { x: MOORINGS[0].x, y: 12, z: MOORINGS[0].z }); late.jump('kite'); late.run(0.1);
    expect(late.g.targets.has('moor-1')).toBe(false); expect(late.g.targets.has('moor-2')).toBe(true); expect(late.mode.hud().topLeft![0]).toBe('THE KITE');
    late.jump('won' as StageName); late.run(11); expect(late.left!.params).toMatchObject({ won: true, heads: ['Wren', MATES[0].loadout.callsign] });
  }, 60000);

  it('keeps every line to one breath, and Finch can carry what he is given', () => {
    for (const l of [...Object.values(OPENING).flat(), ...Object.values(SAY)]) expect(l.text.length, l.text).toBeLessThanOrEqual(62);
    expect(BRIEF).toHaveLength(6);
    FINCH.stations.forEach((w, i) => expect(fits(w, i)).toBe(true));
  });
});
