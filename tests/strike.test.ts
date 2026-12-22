import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Boom, Fx, Game, GameEvent, HudModel, Input, JetState, MatchSetup, Mode } from '@/contracts';
import { newJet, resetJet, stepJet } from '@/flight';
import { blankInput } from '@/input/defaults';
import { defaultProfile } from '@/engine/profile';
import def, { fitOut, STORM } from '@/modes/strike';
import { LANDING, type Part, wallAim } from '@/strike/site';
import { OPENING, SAY, type StageName } from '@/strike/story';
import { wireAt } from '@/strike/deck';
import { stripAt } from '@/strike/route';
import { FORCE, frontAt } from '@/strike/wave';
import { createWingman } from '@/strike/wing';
import { createWorld } from '@/world';
import { createCombat } from '@/combat';
import { createPilot } from '@/ai';

const DT = 1 / 60;
/** The engine's match loop without a screen. `human` flies p1. Weapons, bots and the world are the real ones. */
function play(human: (g: Game, me: JetState, i: Input) => void, o: { players?: MatchSetup['players']; me?: string } = {}) {
  const profile = defaultProfile();
  const setup: MatchSetup = { mode: 'strike', map: 'snow', seed: 41, me: o.me ?? 'p1', players: o.players ?? [{ id: 'p1', team: 'blue', loadout: profile.loadout, bot: false }] };
  const world = createWorld(def.level(setup)), log: GameEvent[] = [], ears: ((e: GameEvent, r: boolean) => void)[] = [];
  const nothing = () => {};
  const fx = { puff: nothing, explosion: nothing, ring: nothing, chunks: nothing, shake: nothing, flash: nothing, update: nothing, dispose: nothing } as Fx;
  const pilots = new Map<string, ReturnType<typeof createPilot>>();
  let seq = 0, left: { screen: string; params?: Record<string, unknown> } | null = null;
  const mode: Mode = def.create(setup);
  const g = {
    phase: 'play', settings: profile.settings, sound: { play: nothing, loop: nothing, duck: nothing, unlock: async () => {}, update: nothing }, shots: new Map(), soldiers: new Map(), world, jets: new Map(), targets: new Map(),
    bus: { emit(e: GameEvent) { log.push(e); if (e.t === 'boom') { g.booms.push(e.boom); const boom = e.boom; g.bus.emit({ t: 'broken', boom, broken: world.apply(boom) }); } for (const f of [...ears]) f(e, false); }, on(f: (e: GameEvent, r: boolean) => void) { ears.push(f); return () => ears.splice(ears.indexOf(f), 1); } },
    time: 0, isHost: true, setup, fx, online: false, booms: [] as Boom[], timeScale: 1, rules: { boostRefill: true, brake: true, groundAssist: true, wind: new Vector3(), holdInverted: false },
    boom(b: Omit<Boom, 'seq'>) { g.bus.emit({ t: 'boom', boom: { ...b, seq: ++seq } }); },
    addJet(a: Parameters<Game['addJet']>[0]) { const s = newJet(a.id, a.team, a.loadout, a.local ?? (a.id === setup.me || !!a.bot), !!a.bot); g.jets.set(a.id, s); if (a.bot) pilots.set(a.id, createPilot(profile.settings.difficulty)); if (a.id === setup.me) g.me = s; return s; },
    removeJet(id: string) { g.jets.delete(id); },
    respawn(id: string, pos: Vector3, quat: Quaternion, speed: number) { resetJet(g.jets.get(id)!, pos, quat, speed); g.bus.emit({ t: 'spawn', id, pos: pos.toArray(), quat: quat.toArray() }); },
    finish(screen: string, params?: Record<string, unknown>) { left = { screen, params }; },
  } as unknown as Game;
  mode.start(g);
  const combat = createCombat(g);
  const step = () => {
    for (const s of g.jets.values()) {
      if (s === g.me) { Object.assign(s.input, blankInput()); human(g, s, s.input); }
      else if (s.local && s.alive) pilots.get(s.id)?.think(g, s, DT, s.input);
      if (s.alive && s.local) stepJet(g, s, s.input, DT);
    }
    combat.tick(DT);
    mode.tick(DT);
    g.time += DT;
  };
  return { g, log, mode, step, stages: () => log.flatMap((e) => (e.t === 'stage' ? [e.name] : [])), get left() { return left; } };
}
const hud = (m: Mode): HudModel => m.hud();
const breach = (g: Game, p: Part) => { const at = wallAim(p); g.boom({ kind: 'blast', x: at.x, y: at.y, z: at.z, radius: 24, dig: 1, power: 3, by: 'p1' }); };

/** Flies the whole mission the way a tidy player would, using Finch's own flying. */
function tidy(parts: Part[] = ['east', 'west']) {
  let stage: Parameters<ReturnType<typeof createWingman>['think']>[2]['stage'] = 'launch';
  const pilot = createWingman('normal');
  return { on(name: string) { stage = name as typeof stage; }, fly(g: Game, me: JetState) { pilot.think(g, me, { stage, lead: me, water: -Infinity, attack: parts.map((p) => g.targets.get(`wall-${p}`)).find((t) => t) ?? null }, DT); } };
}

describe('Kessa Dam', () => {
  it('goes from the catapult to the wires', () => {
    const pilot = tidy();
    const m = play((g, me) => pilot.fly(g, me));
    m.g.bus.on((e) => { if (e.t === 'stage') pilot.on(e.name); });
    let hud0 = 0;
    for (let i = 0; i < 60 * (STORM + 10) && !m.left; i++) {
      m.step();
      if (i % 60 === 0) { hud(m.mode); hud0++; }
    }
    expect(m.stages()).toEqual(['coast', 'river', 'dam', 'break', 'weather', 'home', 'won']);
    expect(m.left!.params).toMatchObject({ won: true });
    // Both ends broken: the middle of the wall holds, and Orrin keeps its pier.
    expect(m.g.world.standing('dam')).toBeGreaterThan(0.1);
    expect(m.g.world.standing('pier')).toBe(1);
    expect(m.g.world.standing('hall')).toBeLessThan(0.4);
    expect(hud0).toBeGreaterThan(100);
  }, 120000);

  const drift = (_g: Game, _me: JetState, i: Input) => { i.throttle = 1; };
  const run = (m: ReturnType<typeof play>, seconds: number) => { for (let i = 0; i < seconds * 60 && !m.left; i++) m.step(); };
  const jump = (m: ReturnType<typeof play>, name: StageName) => m.g.bus.emit({ t: 'stage', name });
  const place = (m: ReturnType<typeof play>, id: string, x: number, y: number, z: number, yaw: number) => m.g.respawn(id, new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw), 200);
  const MATES: MatchSetup['players'] = [{ id: 'p1', team: 'blue', loadout: defaultProfile().loadout, bot: false }, { id: 'p2', team: 'blue', loadout: { ...defaultProfile().loadout, callsign: 'Wren' }, bot: false }];

  it('lets Finch do the job when you never drop a bomb', () => {
    const pilot = tidy([]), m = play((g, me) => pilot.fly(g, me));
    m.g.bus.on((e) => { if (e.t === 'stage') pilot.on(e.name); });
    for (let i = 0; i < 60 * 300 && !m.left && !m.stages().includes('break'); i++) m.step();
    expect(m.stages()).toContain('break');
    expect(m.g.time).toBeLessThan(260);
  }, 120000);

  it('always packs a bomb and a heat seeker', () => {
    const l = { ...defaultProfile().loadout, stations: ['radar', 'radar', 'radar', 'radar'] as never };
    expect(fitOut(l).stations).toEqual(['heat', 'radar', 'radar', 'bunker']);
    const kept = { ...l, stations: ['laser', 'heat', 'laser', 'heat'] as never };
    expect(fitOut(kept).stations).toEqual(['laser', 'heat', 'laser', 'heat']);
  });

  it('keeps every spoken line to one breath', () => {
    for (const l of [...Object.values(OPENING).flat(), ...Object.values(SAY)]) expect(l.text.length, l.text).toBeLessThanOrEqual(62);
  });

  it('drowns the hall through both ends, or lets it all go through the middle', () => {
    const at = (parts: Part[], gap = 3) => { const m = play(drift); run(m, 9); jump(m, 'dam'); for (const j of m.g.jets.values()) m.g.respawn(j.id, new Vector3(0, 900, 5000), new Quaternion(), 200); for (const p of parts) { breach(m.g, p); run(m, gap); } return m; };
    const one = at(['west'], 14);
    expect(one.stages()).not.toContain('break'); expect(one.g.targets.has('wall-west')).toBe(false); expect(one.g.targets.has('wall-east')).toBe(true);
    expect(one.g.world.standing('gun-1')).toBeLessThan(0.4); expect(one.g.world.standing('gun-2')).toBe(1);
    const ends = at(['west', 'east'], 12), middle = at(['mid'], 2.5);
    expect(ends.stages()).toContain('break'); expect(middle.stages()).toContain('break');
    for (const m of [ends, middle]) for (let i = 0; i < 60 * 62; i++) { for (const j of m.g.jets.values()) { j.pos.set(0, 900, 5000); j.hull = 100; } m.step(); }
    expect(ends.g.world.standing('pier')).toBe(1); expect(ends.g.world.standing('bridge-1')).toBeGreaterThan(0.9);
    expect(middle.g.world.standing('pier')).toBeLessThan(0.7); expect(middle.g.world.standing('bridge-1')).toBeLessThan(0.7);
    expect(middle.g.world.standing('dam')).toBeLessThan(0.1);
    expect(frontAt(30, FORCE.gentle)).toBeGreaterThan(frontAt(30, FORCE.all) + 500);
  }, 60000);

  it('silences the barge whose dish is broken', () => {
    const m = play(drift); run(m, 9); jump(m, 'river');
    const d = m.g.targets.get('radar-2')!.pos; m.g.boom({ kind: 'blast', x: d.x, y: d.y - 6, z: d.z, radius: 24, dig: 1, power: 3, by: 'p1' }); run(m, 0.2);
    expect(m.g.targets.has('gun-4')).toBe(false); expect(m.g.targets.has('gun-3')).toBe(true);
  });

  it('brings a jet lost at the dam back with three seconds of open air ahead', () => {
    const m = play((g, me) => { me.input.throttle = 1; me.hull = me.hull && 100; g.jets.get('finch')!.hull = 100; }); run(m, 9); jump(m, 'dam');
    const { me } = m.g; me.hull = 0; me.alive = false;
    const f = m.g.jets.get('finch')!;
    for (let i = 0; i < 60 * 12 && !me.alive; i++) { f.pos.set(420, 200, -5060); f.quat.set(0, 0, 0, 1); f.alive = true; f.hull = 100; m.step(); }
    expect(me.alive).toBe(true);
    const a = me.pos.clone(), b = a.clone().add(new Vector3(0, 0, -1).applyQuaternion(me.quat).multiplyScalar(me.speed * 4));
    for (let k = 0; k <= 20; k++) { const p = a.clone().lerp(b, k / 20); expect(p.y).toBeGreaterThan(m.g.world.ground(p.x, p.z) + 15); }
    expect(m.g.world.sweep(a, b, 6)).toBeNull();
  }, 60000);

  it('will not land a jet that is upside down', () => {
    const j = newJet('x', 'blue', defaultProfile().loadout, true, false); resetJet(j, stripAt(-10, 0, 28), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), LANDING.yaw), 110);
    expect(wireAt(j)).toBeGreaterThan(0);
    j.quat.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI));
    expect(wireAt(j)).toBe(0);
  });

  it('brings a lost jet back behind the other one, unhurt', () => {
    const m = play(drift); run(m, 9); jump(m, 'weather');
    place(m, 'p1', 0, 900, 6000, Math.PI); place(m, 'finch', 300, 900, 6000, Math.PI); run(m, 3);
    const { me } = m.g; me.hull = 0; me.alive = false; m.g.bus.emit({ t: 'down', target: 'p1', by: 'p1', weapon: 'crash', dist: 0, pos: me.pos.toArray(), streak: 0 });
    run(m, 9); expect(me.alive).toBe(false);
    run(m, 1.2); expect(me.alive).toBe(true); expect(me.hull).toBe(100); expect(m.stages()).not.toContain('down');
  });

  it('ends when both jets are down, and when the storm arrives', () => {
    const m = play(drift); run(m, 9);
    for (const j of m.g.jets.values()) { j.alive = false; j.hull = 0; }
    run(m, 5); expect(m.stages().at(-1)).toBe('down'); expect(m.left!.params).toMatchObject({ won: false });
    const late = play(drift); run(late, 9); (late.g as { time: number }).time = STORM; run(late, 5);
    expect(late.stages().at(-1)).toBe('storm');
  });

  it('with a friend: the guest follows the host, has no Finch, and never moves the story', () => {
    const host = play(drift, { players: MATES }), guest = play(drift, { players: MATES, me: 'p2' });
    (guest.g as { isHost: boolean }).isHost = false;
    expect([...host.g.jets.keys()]).toEqual(['p1', 'p2']);
    run(guest, 12); expect(guest.stages()).toEqual([]);
    // A friend who rejoins hears only the latest stage.
    jump(guest, 'home'); run(guest, 1); expect(hud(guest.mode).topLeft![0]).toBe('HOME');
    guest.g.bus.emit({ t: 'stage', name: 'won' }); run(guest, 6);
    expect(guest.left!.params).toMatchObject({ won: true, heads: ['Wren', MATES[0].loadout.callsign] });
  });
});
