import { Scene } from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Boom, Broken, Combat, Game, GameEvent, Hit, JetId, JetState, Loadout, StructurePlacement, Target, Team, WeaponId, World } from '@/contracts';
import { lookQuat, Vector3 } from '@/core/math';
import { createBus } from '@/engine/bus';
import { newJet, stepJet } from '@/flight';
import { createStructures } from '@/world/structures';
import { bombAim, combatRules, createCombat, gunSight, nothingToHear } from './index';

/** Flat land at 30 m with real breakable blocks and, if asked, one tree, so no map change can move a test. */
const LAND = 30;
interface Tree { x: number; z: number; h: number; r: number }
function flatWorld(blocks: StructurePlacement[] = [], tree?: Tree): World {
  const built = createStructures(blocks, () => LAND);
  let stands = !!tree;
  return {
    scene: new Scene(), map: 'islands', water: null, route: [], height: () => LAND, ground: () => LAND, standing: built.standing,
    sweep(a: Vector3, b: Vector3, radius: number): Hit | null {
      const len = a.distanceTo(b), k = b.y - radius * 0.6 < LAND ? Math.max(0, Math.min(1, (a.y - radius * 0.6 - LAND) / Math.max(1e-6, a.y - b.y))) : 2;
      const land: Hit | null = k <= 1 ? { pos: a.clone().lerp(b, k).setY(LAND), normal: new Vector3(0, 1, 0), what: 'ground', dist: len * k } : null;
      const block = built.sweep(a, b, radius, land ? land.dist : Infinity);
      if (block) return block;
      if (tree && stands && Math.hypot(b.x - tree.x, b.z - tree.z) < tree.r && b.y < LAND + tree.h) return { pos: b.clone(), normal: new Vector3(0, 1, 0), what: 'tree', dist: 0 };
      return land;
    },
    apply(b: Boom): Broken { const out: Broken = { trees: [], blocks: [], ground: b.dig > 0, water: false }; built.apply(b, out.blocks); if (tree && Math.hypot(b.x - tree.x, b.z - tree.z) < b.radius + tree.r) stands = false; return out; },
  } as unknown as World;
}
/** Real flight, blocks and combat, with no screen. High up unless a test says otherwise. */
const T = 1 / 60, Y = 900;
let g: Game, combat: Combat, log: GameEvent[], world: World, booms: number;
const skin: Loadout['skin'] = { pattern: 'plain', main: '#fff', second: '#fff', tips: '#fff' };
function start(o: { host?: boolean; world?: World } = {}) {
  world = o.world ?? flatWorld(); log = []; booms = 0;
  const bus = createBus(), nothing = () => {};
  g = {
    phase: 'play', settings: { aimHelp: 1, autoLevel: true }, shots: new Map(), world, jets: new Map(), targets: new Map(), bus, time: 0, isHost: o.host ?? true, booms: [],
    rules: { boostRefill: true, brake: true, groundAssist: false, wind: new Vector3() }, fx: { puff: nothing, explosion: nothing, ring: nothing, chunks: nothing, shake: nothing, flash: nothing },
    boom(b: Parameters<Game['boom']>[0]) { const boom = { ...b, seq: ++booms }; bus.emit({ t: 'boom', boom }); bus.emit({ t: 'broken', boom, broken: world.apply(boom) }); },
  } as unknown as Game;
  bus.on((e) => log.push(e));
  combat = createCombat(g);
}
function jet(id: string, team: Team, pos: Vector3, dir: Vector3, weapon: WeaponId = 'heat', o: { local?: boolean; jet?: JetId } = {}): JetState {
  const s = newJet(id, team, { jet: o.jet ?? 'f16', skin, callsign: id, stations: [weapon, weapon, weapon, weapon] }, o.local ?? true, false);
  s.pos.copy(pos); s.quat.copy(lookQuat(dir)); s.speed = 200; s.vel.copy(dir).setLength(200); s.input.throttle = 1;
  g.jets.set(id, s); g.me ??= s;
  return s;
}
const target = (id: string, kind: Target['kind'], pos: Vector3, o: Partial<Target> = {}): Target => { const t: Target = { id, kind, team: 'red', pos, radius: 4, hull: 60, ...o }; g.targets.set(id, t); return t; };
/** `fly` false holds jets on their line so a test is only about the weapon. */
function run(sec: number, each?: (t: number) => void) {
  for (let i = 0; i < Math.round(sec / T); i++) {
    each?.(i * T);
    for (const s of g.jets.values()) if (s.alive && s.local) stepJet(g, s, s.input, T); else if (s.alive) s.pos.addScaledVector(s.vel, T);
    combat.tick(T); g.time += T;
    for (const s of g.jets.values()) s.input.fire = s.input.flare = s.input.swap = false;
  }
}
const all = <K extends GameEvent['t']>(t: K) => log.filter((e) => e.t === t) as Extract<GameEvent, { t: K }>[];
const N = new Vector3(0, 0, -1), E = new Vector3(1, 0, 0), at = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** Lock on, then fire once. */
const shoot = (s: JetState, foe?: JetState) => { run(1.6, () => foe && s.quat.copy(lookQuat(foe.pos.clone().sub(s.pos)))); expect(s.lock.progress).toBe(1); s.input.fire = true; run(T); };
const flat = () => at(0, LAND, 0);

beforeEach(() => start());
describe('gun', () => {
  it('downs a jet it is pointed at, about 18 rounds a second, and says so once', () => {
    const me = jet('p1', 'blue', at(0, Y, 0), N), foe = jet('p2', 'red', at(0, Y, -400), N);
    me.input.gun = true; run(1);
    expect(all('fire').length).toBeGreaterThanOrEqual(17); expect(all('fire').length).toBeLessThanOrEqual(19);
    run(2.5);
    expect(foe.alive).toBe(false);
    expect(all('down')).toHaveLength(1);
    expect(all('down')[0]).toMatchObject({ target: 'p2', by: 'p1', weapon: 'gun', streak: 1 });
    expect(all('down')[0].dist).toBeGreaterThan(200);
  });
  it('does triple damage to ground targets from an A-10, and only to those', () => {
    const first = (jetId: JetState['loadout']['jet'], ground: boolean) => {
      start(); const me = jet('p1', 'blue', at(0, Y, 0), N); me.loadout.jet = jetId;
      if (ground) target('t', 'truck', at(0, Y, -300)); else jet('p2', 'red', at(0, Y, -300), N);
      me.input.gun = true; run(1); return all('hit')[0].dmg;
    };
    const plain = first('f16', true); expect(first('a10', true)).toBe(plain * 3); expect(first('a10', false)).toBe(plain);
  });
  it('comes in three kinds, and a gun it does not know is the first one', () => {
    const burst = (gun: string | undefined, d: number) => {
      start(); const me = jet('p1', 'blue', at(0, Y, 0), N); (me.loadout as { gun?: string }).gun = gun; jet('p2', 'red', at(0, Y, -d), N, 'heat', { jet: 'a10' });
      me.input.gun = true; run(1); me.input.gun = false; const shots = all('fire').length; run(1); return { shots, hits: all('hit').length, dmg: all('hit')[0]?.dmg };
    };
    const plain = burst(undefined, 300); expect(plain.dmg).toBe(4); expect(burst('laser-beam', 300)).toEqual(plain); expect(burst('vulcan', 300)).toEqual(plain);
    const heavy = burst('heavy', 300), twin = burst('twin', 300);
    expect(heavy.shots).toBeGreaterThanOrEqual(7); expect(heavy.shots).toBeLessThanOrEqual(8); expect(heavy.dmg).toBe(11); expect(twin.shots).toBeGreaterThanOrEqual(29); expect(twin.dmg).toBe(2.8);
    // Only the heavy cannon reaches a jet 1 km ahead, and the twin guns stop at 600 m.
    expect(burst('heavy', 1000).hits).toBeGreaterThan(0); expect(burst('vulcan', 1000).hits).toBe(0); expect(burst('twin', 750).hits).toBe(0); expect(burst('vulcan', 750).hits).toBeGreaterThan(0);
  });
  it('leads a crossing jet, but not past 900 m, and never hits a friend', () => {
    const me = jet('p1', 'blue', at(0, Y, 0), N), foe = jet('p2', 'red', at(-60, Y, -450), E, 'heat', { local: false });
    me.input.gun = true; run(0.7, () => me.quat.copy(lookQuat(foe.pos.clone().sub(me.pos))));
    expect(all('hit').length).toBeGreaterThan(4);
    start(); const a = jet('p1', 'blue', at(0, Y, 0), N); jet('p2', 'red', at(0, Y, -1400), N); jet('p3', 'blue', at(0, Y, -300), N); a.input.gun = true; run(1.5);
    expect(all('hit')).toHaveLength(0);
  });
  it('aim help reaches a few degrees for a player, no further, and not at all when off', () => {
    // Shots at a jet 500 m ahead, with the nose held some degrees to one side of it.
    const hits = (deg: number, aimHelp: 0 | 1 | 2, o: { online?: boolean; bot?: boolean } = {}) => {
      start(); g.settings.aimHelp = aimHelp; g.online = !!o.online;
      const me = jet('p1', 'blue', at(0, Y, 0), N), foe = jet('p2', 'red', at(0, Y, -500), N, 'heat', { local: false }), a = (deg * Math.PI) / 180;
      me.bot = !!o.bot; me.input.gun = true;
      run(1, () => { me.pos.set(0, Y, 0); foe.pos.set(0, Y, -500); foe.vel.set(0, 0, 0); me.quat.copy(lookQuat(at(Math.sin(a), 0, -Math.cos(a)))); });
      return all('hit').length;
    };
    expect(hits(0, 1)).toBeGreaterThan(8); expect(hits(2.8, 1)).toBeGreaterThan(8); expect(hits(6, 1)).toBe(0);
    expect(hits(2.8, 0)).toBe(0); expect(hits(4.8, 2)).toBeGreaterThan(8);
    // The same for both players online, whatever they picked. Bots are left as they were.
    expect(hits(4.8, 2, { online: true })).toBe(0); expect(hits(2.8, 1, { online: true })).toBeGreaterThan(8); expect(hits(2.8, 1, { bot: true })).toBe(0);
  });
  it('the crosshair says yes only when rounds would reach', () => {
    const me = jet('p1', 'blue', at(0, Y, 0), N), foe = jet('p2', 'red', at(0, Y, -500), N);
    expect(gunSight(g, me)).toMatchObject({ sure: true });
    g.settings.aimHelp = 0; foe.pos.x = 24; expect(gunSight(g, me)).toMatchObject({ sure: false });
    foe.pos.set(0, Y, -1200); expect(gunSight(g, me)).toBeNull();
  });
  it('chips the world with every sixth round that hits a tree or block', () => {
    const p = flat(), block = { pos: [0, 100, 0] as [number, number, number], size: [40, 200, 6] as [number, number, number], color: '#888', strength: 2, anchor: true };
    start({ world: flatWorld([{ id: 'wall', x: p.x, y: p.y, z: p.z, yaw: 0, def: { id: 'wall', blocks: [block] } }]) });
    const from = p.clone().add(at(0, 150, 400)), me = jet('p1', 'blue', from, N);
    me.input.gun = true; run(1.2, () => { me.pos.copy(from); me.quat.copy(lookQuat(N)); });
    expect(booms).toBeGreaterThan(0); expect(booms).toBeLessThan(5);
  });
});
describe('heat seeker', () => {
  it('locks in 1.1 s inside the circle and hits a jet flying straight', () => {
    const me = jet('p1', 'blue', at(0, Y, 0), N), foe = jet('p2', 'red', at(100, Y, -900), N);
    run(0.9); expect(me.lock.progress).toBeLessThan(1);
    shoot(me); run(8);
    expect(all('gone')).toHaveLength(1); expect(all('gone')[0].why).toBe('hit');
    expect(all('hit')[0]).toMatchObject({ target: 'p2', dmg: 40, weapon: 'heat' });
    expect(foe.hull).toBeCloseTo(100 - (40 * 100) / 75, 1);
  });
  it('will not lock outside the circle, out of range, on the ground or on a jet just respawned', () => {
    const me = jet('p1', 'blue', at(0, Y, 0), N), foe = jet('p2', 'red', at(400, Y, -900), N);
    run(2); expect(me.lock.targetId).toBeNull();
    foe.pos.copy(me.pos).add(at(0, 0, -1800)); run(2); expect(me.lock.targetId).toBeNull();
    foe.pos.copy(me.pos).add(at(0, 0, -900)); foe.safe = 3; run(2); expect(me.lock.targetId).toBeNull();
    foe.team = 'blue'; target('t', 'truck', me.pos.clone().add(at(0, 0, -900))); run(1.5); expect(me.lock.targetId).toBeNull();
  });
  it('chases flares, unless they come too late', () => {
    for (const [wait, why] of [[0.9, 'flare'], [0, 'hit']] as const) {
      start(); const me = jet('p1', 'blue', at(0, Y, 0), N), foe = jet('p2', 'red', at(0, Y, -900), N);
      shoot(me); let done = false;
      run(8, () => { const m = [...g.shots.values()][0]; if (!m || done) return; const left = (m.pos.distanceTo(foe.pos) - 10) / 240; if (left < (wait || 0.3)) { foe.input.flare = done = true; } });
      expect(done).toBe(true); expect(all('gone').map((e) => e.why)).toEqual([why]); expect(foe.flares).toBe(2);
    }
  });
  it('can be beaten by a hard turn at the right moment', () => {
    const me = jet('p1', 'blue', at(0, Y, 0), N), foe = jet('p2', 'red', at(0, Y, -1100), E);
    shoot(me, foe); run(8, () => { const m = [...g.shots.values()][0]; if (m && m.pos.distanceTo(foe.pos) < 420) foe.input.aimY = 1; });
    expect(all('gone')[0].why).toBe('missed'); expect(foe.hull).toBe(100);
  });
  it('fired without a lock flies straight and blows up what it meets', () => {
    const p = flat(), me = jet('p1', 'blue', p.clone().add(at(0, 200, 400)), at(0, -0.45, -1).normalize());
    me.input.fire = true; run(4, () => { me.input.aimY = 0.6; });
    expect(all('gone')[0].why).toBe('ground'); expect(all('boom')[0].boom).toMatchObject({ radius: 9, dig: 0.6, by: 'p1' });
  });
});
describe('radar missile', () => {
  const go = (away: boolean) => { const me = jet('p1', 'blue', at(0, Y, 0), N, 'radar'); jet('p2', 'red', at(0, Y, -1800), N); shoot(me); run(12, () => { if (away) me.input.aimX = 1; }); return all('gone')[0].why; };
  it('hits while the nose stays on', () => expect(go(false)).toBe('hit'));
  it('misses when the shooter turns away', () => expect(go(true)).toBe('missed'));
  it('is shaken off by a cobra; a heat seeker is not', () => {
    for (const [w, why] of [['radar', 'missed'], ['heat', 'hit']] as const) {
      start(); const me = jet('p1', 'blue', at(0, Y, 0), N, w); jet('p2', 'red', at(0, Y, -900), N, 'heat', { jet: 'su35' });
      shoot(me); run(0.5); g.bus.emit({ t: 'cobra', by: 'p2' }); run(9);
      expect(all('gone')[0].why).toBe(why);
    }
  });
  it('hits ground targets and stops working when radar is off', () => {
    const p = flat(), me = jet('p1', 'blue', p.clone().add(at(0, 420, 1500)), at(0, -0.28, -1).normalize(), 'radar');
    target('t', 'truck', p.clone().setY(p.y + 2), { hull: 50 });
    const track = () => me.quat.copy(lookQuat(p.clone().sub(me.pos)));
    run(1.4, track); expect(me.lock).toMatchObject({ targetId: 't', progress: 1 });
    me.input.fire = true; run(4, track);
    expect(all('down')[0]).toMatchObject({ target: 't', by: 'p1' }); expect(g.targets.get('t')!.hull).toBe(0);
    combatRules(g).radar = false; g.targets.get('t')!.hull = 50; run(T); expect(me.lock.targetId).toBeNull();
  });
});
describe('bombs', () => {
  const drop = (w: WeaponId, lase: boolean, side: number, extra?: () => void) => {
    const p = flat(), me = jet('p1', 'blue', p.clone().add(at(side, 500, 2600)), N, w), t = target('t', 'bunker', p.clone(), { hull: 100, radius: 6 });
    extra?.(); let dropped = false;
    run(20, () => { me.input.use = lase; const aim = bombAim(g, me)!; if (!dropped && aim && aim.z < p.z + 25) me.input.fire = dropped = true; });
    expect(dropped).toBe(true); return t;
  };
  it('a laser bomb curves on to what you point at', () => { expect(drop('laser', true, 220).hull).toBe(0); expect(all('lase')[0]).toMatchObject({ target: 't', on: true }); });
  it('and on to what a wingman points at', () => expect(drop('laser', false, 220, () => { jet('p2', 'blue', flat().add(at(0, 600, 900)), N, 'heat', { local: false }).vel.set(0, 0, 0); g.bus.emit({ t: 'lase', by: 'p2', target: 't', on: true }, true); }).hull).toBe(0));
  it('but falls straight with no laser', () => { expect(drop('laser', false, 220).hull).toBe(100); expect(all('gone')[0].why).toBe('ground'); });
  it('the laser prefers a bunker to a gun beside it', () => {
    const me = jet('p1', 'blue', at(0, 500, 1800), at(0, -0.25, -1).normalize(), 'laser');
    target('gun-1', 'truck', at(90, LAND, 0)); target('hall', 'bunker', at(-150, LAND, 0));
    me.input.use = true; run(T);
    expect(all('lase')[0]).toMatchObject({ target: 'hall', on: true });
  });
  it('smashes through a treetop instead of going off up there', () => {
    start({ world: flatWorld([], { x: 0, z: 8, h: 20, r: 7 }) });
    expect(drop('laser', true, 60).hull).toBe(0);
    expect(all('boom').map((e) => e.boom.kind).slice(0, 2)).toEqual(['clip', 'blast']);
  });
  it('a bunker buster lands where bombAim says and breaks concrete a laser bomb cannot', () => {
    const p = flat(), block = (y: number) => ({ pos: [0, y, 0] as [number, number, number], size: [16, 6, 16] as [number, number, number], color: '#888', strength: 5, anchor: true });
    for (const [w, left] of [['laser', 1], ['bunker', 0]] as const) {
      start({ world: flatWorld([{ id: 'hall', x: p.x, y: p.y, z: p.z, yaw: 0, def: { id: 'hall', blocks: [block(3), block(9)] } }]) });
      drop(w, true, 0, () => target('hall', 'bunker', p.clone().setY(p.y + 6), { structure: 'hall', radius: 9 }));
      expect(world.standing('hall')).toBe(left);
      expect(all('down').filter((e) => e.target === 'hall').map((e) => e.by)).toEqual(left ? [] : ['p1']);
    }
  });
});
describe('long lance', () => {
  const go = (dist: number, turn = false) => { const me = jet('p1', 'blue', at(0, Y, 0), N, 'long'), foe = jet('p2', 'red', at(0, Y, -dist), E); const look = () => me.quat.copy(lookQuat(foe.pos.clone().sub(me.pos))); run(1.7, look); expect(me.lock.progress).toBeLessThan(1); run(0.6, look); if (me.lock.progress < 1) return 'no lock'; me.input.fire = true; run(24, () => { const m = [...g.shots.values()][0]; if (turn && m && m.pos.distanceTo(foe.pos) < 900) foe.input.aimY = 1; }); return all('gone')[0].why; };
  it('locks in 2 s and hits from 7 km', () => { expect(go(7000)).toBe('hit'); expect(all('hit')[0]).toMatchObject({ dmg: 75, weapon: 'long' }); });
  it('does not lock past 8 km', () => expect(go(9500)).toBe('no lock'));
  it('loses to a hard turn', () => expect(go(3000, true)).toBe('missed'));
});
describe('swarm pod', () => {
  it('opens one launch into seven that home in, each with its own end', () => {
    const me = jet('p1', 'blue', at(0, Y, 0), N, 'swarm'), foe = jet('p2', 'red', at(0, Y, -650), N);
    shoot(me); expect(me.ammo[0]).toBe(3); expect(all('fire')).toHaveLength(1); expect(g.shots.size).toBe(7);
    run(0.3); const [a, b] = [...g.shots.values()].slice(1); expect(a.pos.distanceTo(b.pos)).toBeGreaterThan(10);
    run(9); expect(new Set(all('gone').map((e) => e.id)).size).toBe(7); expect(all('gone')).toHaveLength(7);
    expect(all('hit').length).toBeGreaterThanOrEqual(5); expect(foe.hull).toBeLessThan(50);
  });
  it('one flare fools all seven', () => { const me = jet('p1', 'blue', at(0, Y, 0), N, 'swarm'), foe = jet('p2', 'red', at(0, Y, -650), N); shoot(me); run(1); foe.input.flare = true; run(8); expect(all('gone').map((e) => e.why)).toEqual(Array(7).fill('flare')); expect(foe.hull).toBe(100); });
  it('opens the same way on the other machine and does no harm there', () => {
    const me = jet('p1', 'blue', at(0, Y, -500), N); jet('p2', 'red', at(0, Y, 0), N, 'swarm', { local: false });
    g.bus.emit({ t: 'fire', by: 'p2', weapon: 'swarm', id: 'p2-m1', pos: [0, Y, 0], dir: [0, 0, -1], target: 'p1' }, true);
    expect([...g.shots.keys()]).toEqual([1, 2, 3, 4, 5, 6, 7].map((i) => `p2-m1.${i}`)); run(4); expect(me.hull).toBe(100); expect(all('hit')).toHaveLength(0);
  });
});
describe('rocket pod', () => {
  it('holding fire empties one pod of 19, and a tap sends three', () => {
    const me = jet('p1', 'blue', at(0, Y, 0), N, 'rocket');
    me.input.fire = me.input.fireHeld = true; run(4); expect(all('fire')).toHaveLength(19); expect(me.ammo[0]).toBe(3);
    me.input.fireHeld = false; me.input.fire = true; run(1); expect(all('fire')).toHaveLength(22); expect(me.ammo[0]).toBe(2);
    me.input.fire = true; run(1); expect(all('fire')).toHaveLength(25); expect(me.ammo[0]).toBe(2);
  });
  it('goes where the nose points, kills a truck and digs up the ground', () => {
    const me = jet('p1', 'blue', at(0, 330, 1100), at(0, -0.27, -1).normalize(), 'rocket'), t = target('t', 'truck', at(0, LAND + 2, 0));
    me.input.fire = me.input.fireHeld = true; run(5, (s) => me.quat.copy(lookQuat(s < 1.6 ? t.pos.clone().sub(me.pos) : at(0, 0.5, -1))));
    expect(t.hull).toBe(0); expect(all('down')).toHaveLength(1); expect(all('boom').length).toBeGreaterThan(10);
  });
  it('hits a jet it flies into', () => { const me = jet('p1', 'blue', at(0, Y, 0), N, 'rocket'); jet('p2', 'red', at(0, Y, -400), N); me.input.fire = me.input.fireHeld = true; run(4); expect(all('hit').length).toBeGreaterThan(2); });
});
describe('tank buster', () => {
  it('locks only on the ground, climbs, then dives on a truck', () => {
    const me = jet('p1', 'blue', at(0, 330, 2600), at(0, -0.1, -1).normalize(), 'tank'), t = target('t', 'truck', at(0, LAND + 2, 0), { hull: 80 }); jet('p2', 'red', at(0, 340, 1500), N);
    run(1.4, () => me.quat.copy(lookQuat(t.pos.clone().sub(me.pos)))); expect(me.lock).toMatchObject({ targetId: 't', progress: 1 });
    me.input.fire = true; let top = 0, steep = 0; run(14, () => { me.quat.copy(lookQuat(at(0, 0.3, -1))); const m = [...g.shots.values()][0]; if (m) { top = Math.max(top, m.pos.y); steep = -m.vel.y / m.vel.length(); } });
    expect(top).toBeGreaterThan(400); expect(steep).toBeGreaterThan(0.6); expect(all('gone')[0].why).toBe('hit'); expect(all('down')[0]).toMatchObject({ target: 't', weapon: 'tank' });
  });
  it('prefers a vehicle to the bunker beside it', () => { const me = jet('p1', 'blue', at(0, 330, 2000), at(0, -0.15, -1).normalize(), 'tank'); target('b', 'bunker', at(20, LAND, 0)); target('t', 'truck', at(-150, LAND, 0)); run(1); expect(me.lock.targetId).toBe('t'); });
});
describe('SAM killer', () => {
  it('locks on radars and SAM sites only, and kills one', () => {
    const me = jet('p1', 'blue', at(0, 330, 3500), at(0, -0.08, -1).normalize(), 'antirad'); target('tr', 'truck', at(0, LAND, 0)); target('sam-1', 'sam', at(300, LAND + 2, 0));
    run(0.8); expect(me.lock).toMatchObject({ targetId: 'sam-1', progress: 1 });
    me.input.fire = true; run(12, () => { me.input.aimY = 0.2; }); expect(all('down')[0]).toMatchObject({ target: 'sam-1', weapon: 'antirad' }); expect(g.targets.get('tr')!.hull).toBe(60);
  });
  it('fired at nothing finds a radar by itself, and another when that one dies', () => {
    const me = jet('p1', 'blue', at(0, 330, 3500), N, 'antirad'), far = target('far', 'radar', at(0, LAND, 9000)); me.input.fire = true; run(T); far.hull = 0; target('r1', 'radar', at(400, LAND + 2, 200)); target('r2', 'radar', at(300, LAND + 2, -900));
    run(1); expect([...g.shots.values()][0].target).toBe('r1'); g.targets.get('r1')!.hull = 0; run(12); expect(g.targets.get('r2')!.hull).toBe(0);
  });
  it('takes a ground gun when that is all there is, and a real radar first', () => {
    const me = jet('p1', 'blue', at(0, 330, 3500), at(0, -0.08, -1).normalize(), 'antirad'); target('gun-1', 'truck', at(0, LAND + 2, 0)); run(0.8); expect(me.lock).toMatchObject({ targetId: 'gun-1', progress: 1 });
    me.lock = { targetId: null, progress: 0 }; target('r1', 'radar', at(500, LAND + 2, 0)); run(0.8); expect(me.lock.targetId).toBe('r1');
  });
  it('stays on the rail when the match has no radars', () => {
    const me = jet('p1', 'blue', at(0, 330, 3500), N, 'antirad'); target('tr', 'truck', at(0, LAND, 0)); const n = me.ammo[0];
    expect(nothingToHear(g, me)).toBe(true); me.input.fire = true; run(0.5); expect(all('fire')).toHaveLength(0); expect(me.ammo[0]).toBe(n);
    target('sam-1', 'sam', at(0, LAND + 2, 9000)); expect(nothingToHear(g, me)).toBe(false); me.input.fire = true; run(0.5); expect(all('fire').filter((e) => e.weapon === 'antirad')).toHaveLength(1);
  });
});
describe('cruise missile', () => {
  /** A ridge 220 m high across the way. */
  const ridge = () => { const w = flatWorld(), h = (_x: number, z: number) => LAND + 220 * Math.max(0, 1 - Math.abs(z - 1800) / 500); const sweep = w.sweep; w.height = w.ground = h; w.sweep = (a, b, r) => (b.y < h(b.x, b.z) ? { pos: b.clone().setY(h(b.x, b.z)), normal: at(0, 1, 0), what: 'ground', dist: 0 } : sweep(a, b, r)); return w; };
  const launch = () => { const me = jet('p1', 'blue', at(0, 900, 5000), at(0, -0.17, -1).normalize(), 'cruise'); target('t', 'bunker', at(200, LAND + 2, 0), { hull: 150, radius: 8 }); run(1.4); expect(me.lock.progress).toBe(1); me.input.fire = true; run(T); me.input.aimY = 0.15; return me; };
  it('hugs the ground, goes over a ridge and hits', () => {
    start({ world: ridge() }); launch(); let low = 1e9, high = 0;
    run(40, () => { const m = [...g.shots.values()][0]; if (m && m.pos.z < 3200 && m.pos.z > 700) { const over = m.pos.y - world.height(m.pos.x, m.pos.z); low = Math.min(low, over); high = Math.max(high, over); } });
    expect(low).toBeGreaterThan(12); expect(high).toBeLessThan(150); expect(all('gone')[0].why).toBe('hit'); expect(g.targets.get('t')!.hull).toBe(0);
  });
  it('comes down over a tree in front of the target', () => {
    start({ world: flatWorld([], { x: 185, z: 380, h: 60, r: 30 }) }); launch(); run(40); expect(all('gone')[0].why).toBe('hit');
  });
  it('is steered by hand while its camera fills the screen, then finds its own way again', () => {
    launch(); run(1); g.ride = { x: 0, y: 0 }; run(1); expect(all('steer')).toHaveLength(0);
    const m = [...g.shots.values()][0]; g.ride = { x: 1, y: 0 }; run(2); expect(Math.atan2(m.vel.x, -m.vel.z)).toBeGreaterThan(1.3);
    expect(all('steer').length).toBeGreaterThan(7); g.ride = null; run(40); expect(all('gone')[0].why).toBe('hit');
  });
  it('levels off when you take hold of it in a dive, until you push up or down', () => {
    launch(); run(1); const m = [...g.shots.values()][0]; (m as unknown as { dir: Vector3 }).dir.set(0, -0.77, -0.64).normalize(); const from = m.pos.y;
    g.ride = { x: 1, y: 0 }; run(2); expect(Math.abs(m.vel.y)).toBeLessThan(2); expect(from - m.pos.y).toBeLessThan(150);
    g.ride = { x: 0, y: -1 }; run(0.5); expect(m.vel.y).toBeLessThan(-50); const dive = m.vel.y; g.ride = { x: 0, y: 0 }; run(0.5); expect(m.vel.y).toBeCloseTo(dive, 0);
  });
  it('flown by hand it hits what you fly it into', () => {
    launch(); target('other', 'truck', at(-500, LAND + 2, 2200)); const m = [...g.shots.values()][0];
    run(30, () => { if (!g.shots.size) { g.ride = null; return; } const d = at(-500, LAND + 2, 2200).sub(m.pos), yaw = Math.atan2(d.x, -d.z) - Math.atan2(m.vel.x, -m.vel.z), pitch = Math.atan2(d.y, Math.hypot(d.x, d.z)) - Math.asin(m.vel.y / m.vel.length()); g.ride = { x: Math.max(-1, Math.min(1, yaw * 4)), y: Math.max(-1, Math.min(1, pitch * 4)) }; });
    expect(all('down')[0]).toMatchObject({ target: 'other', weapon: 'cruise' }); expect(g.targets.get('t')!.hull).toBe(150);
  });
  it('the other machine follows where its owner says it is', () => {
    jet('p1', 'blue', at(0, Y, 900), N); jet('p2', 'red', at(0, Y, 0), N, 'cruise', { local: false });
    g.bus.emit({ t: 'fire', by: 'p2', weapon: 'cruise', id: 'p2-m1', pos: [0, Y, 0], dir: [0, 0, -1] }, true); run(1);
    g.bus.emit({ t: 'steer', id: 'p2-m1', pos: [500, 600, 0], dir: [1, 0, 0] }, true); run(1);
    const m = g.shots.get('p2-m1')!; expect(m.pos.x).toBeGreaterThan(690); expect(m.pos.y).toBeCloseTo(600, 0);
  });
  it('is cleared away when its owner leaves, in the air or in the ground', () => {
    const theirs = (dir: number[], y: number) => {
      start(); jet('p1', 'blue', at(0, Y, 900), N); jet('p2', 'red', at(0, Y, 0), N, 'cruise', { local: false });
      g.bus.emit({ t: 'fire', by: 'p2', weapon: 'cruise', id: 'p2-m1', pos: [0, y, 0], dir }, true); run(1);
    };
    const say = (dir: number[], y: number) => g.bus.emit({ t: 'steer', id: 'p2-m1', pos: [0, y, 0], dir }, true);
    theirs([0, 0, -1], Y); for (let i = 0; i < 6; i++) { say([0, 0, -1], Y); run(1); } expect(g.shots.has('p2-m1')).toBe(true); run(2); expect(g.shots.has('p2-m1')).toBe(false);
    theirs([0, 0, -1], Y); say([0, -1, 0], LAND + 100); run(0.4); expect(g.shots.has('p2-m1')).toBe(true); run(1.2); expect(g.shots.has('p2-m1')).toBe(false); expect(all('gone')).toHaveLength(0);
  });
});
describe('things on the ground', () => {
  const site = (alt: number) => { const p = flat(); target('sam-1', 'sam', p.clone().setY(p.y + 2)); const s = jet('p1', 'blue', p.clone().setY(world.height(p.x, p.z + 1500) + alt).add(at(0, 0, 1500)), N, 'heat', { local: false }); s.vel.set(0, 0, 0); s.local = true; return s; };
  /** Hold it at one height over whatever is below. */
  const hover = (s: JetState, sec: number) => run(sec, () => { s.speed = 0; s.vel.set(0, 0, 0); s.input.throttle = 0; });
  it('a SAM warns for 1.6 s, then fires at a jet above 90 m', () => {
    const s = site(300); hover(s, 1.2); expect(s.threat).toBe(true); expect(all('fire')).toHaveLength(0);
    hover(s, 1.2); expect(all('fire')[0]).toMatchObject({ weapon: 'sam', by: 'sam-1', target: 'p1' });
    hover(s, 6); expect(all('hit')[0]).toMatchObject({ target: 'p1', weapon: 'sam' });
  });
  it('but does not see one below it', () => { const s = site(60); hover(s, 5); expect(s.threat).toBe(false); expect(all('fire')).toHaveLength(0); });
  it('and a jet on the deck is left alone', () => { const s = site(300); s.onDeck = true; hover(s, 5); expect(all('fire')).toHaveLength(0); });
  it('rim guns shoot whatever comes close', () => { const p = flat(); target('gun-1', 'truck', p.clone().setY(p.y + 2)); const s = jet('p1', 'blue', p.clone().add(at(0, 120, 700)), N); run(5); expect(all('fire').length).toBeGreaterThan(5); expect(s.hull).toBeGreaterThan(40); });
  it('a mode may say what a gun can see; if it says nothing, guns see every jet', () => {
    const shots = (sight?: () => boolean) => { start(); expect(combatRules(g).sight).toBeUndefined(); if (sight) combatRules(g).sight = sight; const p = flat(); target('gun-1', 'truck', p.clone().setY(p.y + 2)); jet('p1', 'blue', p.clone().add(at(0, 120, 700)), N); run(5); return all('fire').length; };
    const free = shots(); expect(free).toBeGreaterThan(5); expect(shots(() => true)).toBe(free); expect(shots(() => false)).toBe(0);
  });
  it('only the host shoots', () => { start({ host: false }); const s = site(300); hover(s, 3); expect(s.threat).toBe(true); expect(all('fire')).toHaveLength(0); });
});
describe('online', () => {
  it('a remote missile is only a picture until its machine says it is gone', () => {
    const me = jet('p1', 'blue', at(0, Y, -900), N); jet('p2', 'red', at(0, Y, 0), N, 'heat', { local: false });
    g.bus.emit({ t: 'fire', by: 'p2', weapon: 'heat', id: 'p2-m1', pos: [0, Y, 0], dir: [0, 0, -1], target: 'p1' }, true);
    run(1); expect(g.shots.has('p2-m1')).toBe(true); expect(me.threat).toBe(true);
    run(5); expect(me.hull).toBe(100); expect(all('hit')).toHaveLength(0);
    g.bus.emit({ t: 'hit', target: 'p1', by: 'p2', dmg: 40, pos: [0, 0, 0], weapon: 'heat' }, true); g.bus.emit({ t: 'gone', id: 'p2-m1', why: 'hit', pos: [0, 0, 0] }, true);
    expect(me.hull).toBeLessThan(50); expect(g.shots.size).toBe(0);
  });
  it('the shooter never takes hull off a jet it does not own', () => { const me = jet('p1', 'blue', at(0, Y, 0), N), foe = jet('p2', 'red', at(0, Y, -300), N, 'heat', { local: false }); me.input.gun = true; run(3); expect(all('hit').length).toBeGreaterThan(20); expect(foe.hull).toBe(100); expect(all('down')).toHaveLength(0); });
});
describe('stores', () => {
  it('a mode can switch one gun off', () => { const me = jet('p1', 'blue', at(0, Y, 0), N); combatRules(g).noGun.add('p1'); me.input.gun = true; run(1); expect(all('fire')).toHaveLength(0); });
  it('reload a round every 9 s and a flare every 12 s, and stop when full', () => { const me = jet('p1', 'blue', at(0, Y, 0), N); me.input.fire = me.input.flare = true; run(0.5); expect(me.ammo[0]).toBe(3); expect(me.flares).toBe(2); run(9); expect(me.ammo[0]).toBe(4); run(3); expect(me.flares).toBe(3); });
  it('swap goes to the next station that is not empty', () => { const me = jet('p1', 'blue', at(0, Y, 0), N); me.ammo = [4, 0, 4, 4]; me.input.swap = true; run(T); expect(me.station).toBe(2); });
});
it('gives the same fight twice', () => {
  const fight = () => { start(); const a = jet('p1', 'blue', at(0, Y, 0), N), b = jet('p2', 'red', at(150, Y, -1000), E); run(9, (t) => { a.input.gun = t > 1; a.input.fire = t % 2 < T; b.input.aimX = Math.sin(t); b.input.flare = t % 3 < T; }); return JSON.stringify([log, a.pos, b.pos, a.hull, b.hull]); };
  expect(fight()).toBe(fight());
});
