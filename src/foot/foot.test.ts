import { Scene, Vector3 } from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Boom, FootInput, Game, GameEvent, Hit, Soldier, StructurePlacement, World } from '@/contracts';
import { createBus } from '@/engine/bus';
import { blankFoot } from '@/input/defaults';
import { newSoldier } from '@/raid/soldier';
import type { Foot, RaidSite, Usable } from '@/raid/types';
import { createStructures } from '@/world/structures';
import { CHARGE, createFoot, GRENADE, GUNS } from './index';
import { newLook, stepLook } from './look';

// There is no page in these tests, so the read-outs are left out.
vi.mock('./hud', () => ({ createFootHud: () => ({ root: { remove() {} }, mark() {}, note() {}, hurt() {}, frame() {} }) }));

const T = 1 / 60, LAND = 30;
/** Flat land, with a slope that starts at x = 60, and real blocks. */
function yard(blocks: StructurePlacement[]): World {
  const land = (x: number) => LAND + Math.max(0, x - 60) * 2, built = createStructures(blocks, land);
  return {
    scene: new Scene(), map: 'compound', water: null, height: land, ground: land, near: built.near, standing: built.standing, look: { fog: '#ffffff' },
    normal: (x: number, _z: number, out: Vector3) => (x > 60 ? out.set(-2, 1, 0).normalize() : out.set(0, 1, 0)),
    sweep(a: Vector3, b: Vector3, r: number): Hit | null {
      const len = a.distanceTo(b), k = b.y - r * 0.6 < LAND ? Math.max(0, Math.min(1, (a.y - r * 0.6 - LAND) / Math.max(1e-6, a.y - b.y))) : 2;
      const ground: Hit | null = k <= 1 ? { pos: a.clone().lerp(b, k).setY(LAND), normal: new Vector3(0, 1, 0), what: 'ground', dist: len * k } : null;
      return built.sweep(a, b, r, ground ? ground.dist : Infinity) ?? ground;
    },
    apply(b: Boom) { const out = { trees: [], blocks: [], ground: b.dig > 0, water: false }; built.apply(b, out.blocks); return out; },
  } as unknown as World;
}
const block = (id: string, x: number, y: number, z: number, size: [number, number, number], strength = 3, yaw = 0): StructurePlacement => ({ id, x, y: LAND + y, z, yaw, def: { id, blocks: [{ pos: [0, size[1] / 2, 0], size, color: '#888888', strength, anchor: true }] } });
let g: Game, foot: Foot, me: Soldier, log: GameEvent[], uses: Usable[];
function start(blocks: StructurePlacement[] = [], at = { x: 0, y: LAND, z: 0, yaw: 0 }) {
  const world = yard(blocks), bus = createBus(), no = () => {}; log = []; uses = [];
  let seq = 0;
  g = {
    settings: { aimHelp: 1, shake: 7 }, world, bus, soldiers: new Map(), targets: new Map(), jets: new Map(), booms: [], time: 0, isHost: true, sound: { play: no, loop: no },
    fx: { puff: no, explosion: no, ring: no, chunks: no, shake: no, flash: no },
    boom(b: Omit<Boom, 'seq'>) { const boom = { ...b, seq: ++seq }; bus.emit({ t: 'boom', boom }); bus.emit({ t: 'broken', boom, broken: world.apply(boom) }); },
  } as unknown as Game;
  bus.on((e) => { log.push(e); if (e.t === 'hit') { const s = g.soldiers.get(e.target); if (s && s !== me && s.alive && (s.health -= e.dmg) <= 0) s.alive = false; } });
  foot = createFoot(g, { site: {} as RaidSite, uses: () => uses });
  me = foot.spawn('p1-foot', at);
}
const run = (sec: number, i: Partial<FootInput> = {}, each?: () => void) => { for (let n = Math.round(sec / T); n > 0; n--) { foot.tick(T, { ...blankFoot(), ...i }); each?.(); } };
const tap = (i: Partial<FootInput>) => { run(T, i); run(T); };
const person = (id: string, team: 'red' | 'blue', x: number, z: number) => { const s = newSoldier({ id, team, kind: team === 'red' ? 'guard' : 'mate', at: { x, y: LAND, z, yaw: 0 }, local: true }); g.soldiers.set(id, s); return s; };
const all = <K extends GameEvent['t']>(t: K) => log.filter((e) => e.t === t) as Extract<GameEvent, { t: K }>[];
const pace = () => Math.hypot(me.vel.x, me.vel.z);
beforeEach(() => start());

describe('moving', () => {
  it('walks at 4.5 and sprints at 7, starting and stopping softly but soon', () => {
    run(T, { moveY: 1 }); expect(pace()).toBeLessThan(1.5);
    run(0.6, { moveY: 1 }); expect(pace()).toBeCloseTo(4.5, 1); expect(me.pos.z).toBeLessThan(-1.5);
    run(1, { moveY: 1, sprint: true }); expect(pace()).toBeCloseTo(7, 1);
    run(0.5); expect(pace()).toBeLessThan(0.05);
  });
  it('is no faster on a slant, and half a push is half the pace', () => { run(1, { moveX: 1, moveY: 1 }); expect(pace()).toBeCloseTo(4.5, 1); run(1, { moveY: 0.5 }); expect(pace()).toBeCloseTo(2.25, 1); });
  it('is stopped by walls at any angle, slides along them, and never gets through at a sprint', () => {
    for (const yaw of [0, 0.4, 0.8, 1.2]) {
      start([block('wall', 0, 0, -4, [20, 3, 0.2], 3, yaw * 0.5)], { x: 0, y: LAND, z: 0, yaw: 0 });
      run(3, { moveY: 1, sprint: true });
      const w = yaw * 0.5, away = (me.pos.x - 0) * Math.sin(w) + (me.pos.z + 4) * Math.cos(w);
      expect(away).toBeGreaterThan(0.4); if (yaw) expect(Math.abs(me.pos.x)).toBeGreaterThan(0.4);
    }
  });
  it('steps up stairs without jumping but needs a jump for a crate', () => {
    start([0, 1, 2, 3].map((k) => block(`s${k}`, 0, 0, -2 - k * 0.4, [3, 0.25 * (k + 1), 0.4]))); run(0.75, { moveY: 1 }); expect(me.pos.y).toBeGreaterThan(LAND + 0.7);
    start([block('crate', 0, 0, -2.5, [2, 0.8, 2])]); run(1.5, { moveY: 1 }); expect(me.pos.y).toBe(LAND);
    run(T, { moveY: 1, jump: true }); run(0.7, { moveY: 1 }); expect(me.pos.y).toBeCloseTo(LAND + 0.8, 2);
  });
  it('jumps under a metre, lands, and bumps its head', () => {
    let top = 0; run(T, { jump: true }); run(1, {}, () => { top = Math.max(top, me.pos.y - LAND); }); expect(top).toBeGreaterThan(0.7); expect(top).toBeLessThan(1); expect(me.pos.y).toBe(LAND); expect(me.onGround).toBe(true);
    start([block('roof', 0, 2, 0, [4, 0.3, 4])]); top = 0; run(T, { jump: true }); run(0.5, {}, () => { top = Math.max(top, me.pos.y - LAND); }); expect(top).toBeLessThan(0.22);
  });
  it('crouches on a tap or a hold, fits under low things and only stands where there is room', () => {
    tap({ crouch: true }); run(0.5); expect(me.crouch).toBe(true); tap({ crouch: true }); run(0.5); expect(me.crouch).toBe(false);
    run(0.6, { crouch: true }); expect(me.crouch).toBe(true); run(0.5); expect(me.crouch).toBe(false);
    start([block('beam', 0, 1.4, -4, [6, 1, 3])]); run(2, { moveY: 1 }); expect(me.pos.z).toBeGreaterThan(-2.3);
    tap({ crouch: true }); run(1, { moveY: 1 }); expect(me.pos.z).toBeLessThan(-2.6); tap({ crouch: true }); run(0.5); expect(me.crouch).toBe(true);
  });
  it('does not climb a cliff', () => { start([], { x: 58, y: LAND, z: 0, yaw: -Math.PI / 2 }); run(3, { moveY: 1, sprint: true }); expect(me.pos.y).toBeLessThan(LAND + 1); });
  it('falls when the floor is blown away', () => { start([block('deck', 0, 0, 0, [6, 4, 6], 2)], { x: 0, y: LAND + 4, z: 0, yaw: 0 }); run(0.2); expect(me.pos.y).toBeCloseTo(LAND + 4); g.boom({ kind: 'blast', x: 0, y: LAND + 2, z: 0, radius: 3, dig: 0, power: 2, by: 'x' }); run(1.5); expect(me.pos.y).toBe(LAND); });
  it('gives the same answer twice', () => { const go = () => { start([block('c', 1, 0, -3, [2, 1, 2])]); person('guard-1', 'red', 0, -20); run(1, { moveY: 1, sprint: true }); run(1, { shoot: true, lookX: 0.4, moveX: 1 }); return [...me.pos.toArray(), me.yaw, me.pitch, me.ammo, log.length]; }; expect(go()).toEqual(go()); });
});

describe('looking', () => {
  const look = (i: Partial<FootInput>, sec: number, l = newLook()) => { for (let n = 0; n < sec / T; n++) stepLook(l, { ...blankFoot(), ...i }, new Vector3(), 0, 0, [], T); return l; };
  it('stays where the stick leaves it', () => { const l = look({ lookX: 0.7, lookY: 0.4 }, 0.5), y = l.yaw, p = l.pitch; look({}, 0.2, l); const y2 = l.yaw, p2 = l.pitch; expect(Math.abs(y2 - y)).toBeLessThan(0.08); look({}, 2, l); expect(l.yaw).toBeCloseTo(y2, 3); expect(l.pitch).toBeCloseTo(p2, 3); expect(Math.sign(p2)).toBe(Math.sign(p)); });
  it('is fine near the middle and fast at the edge', () => { const a = Math.abs(look({ lookX: 0.2 }, 1).yaw), b = look({ lookX: 1 }, 0.5).rx; expect(a).toBeLessThan(0.2); expect(b).toBeGreaterThan(3.5); });
  it('right is right, up is up, and a mouse moves it exactly', () => { const l = look({ turnX: 0.1, turnY: 0.05 }, T); expect(l.yaw).toBeCloseTo(-0.1); expect(l.pitch).toBeCloseTo(0.05); });
});

describe('guns', () => {
  it('fires ten a second, empties, reloads by itself and counts the rounds', () => {
    run(1, { shoot: true }); expect(all('fire').length).toBeGreaterThanOrEqual(10); expect(all('fire').length).toBeLessThanOrEqual(11);
    run(2.2, { shoot: true }); expect(all('fire')).toHaveLength(30); expect(me.reload).toBeGreaterThan(0);
    run(GUNS.rifle.reload + 0.1); expect(me.ammo).toBe(30); expect(me.spare).toBe(90); expect(me.reload).toBe(0);
  });
  it('drops a guard in the sights, and says who was hit', () => { const s = person('guard-1', 'red', 0, -25); run(0.4, { aim: true }); run(0.6, { aim: true, shoot: true }); expect(s.alive).toBe(false); expect(all('hit')[0]).toMatchObject({ target: 'guard-1', by: 'p1-foot', weapon: 'rifle' }); });
  it('never hits a friend or through a wall', () => { person('mate-foot', 'blue', 0, -5); start([block('wall', 0, 0, -6, [8, 3, 0.4])]); person('guard-1', 'red', 0, -12); person('mate-foot', 'blue', 0, -3); run(1, { aim: true, shoot: true }); expect(all('hit')).toHaveLength(0); });
  it('the pistol needs a pull for each round', () => { run(T, { pick: 2 }); run(0.4); run(1, { shoot: true }); expect(all('fire')).toHaveLength(1); for (let n = 0; n < 3; n++) { run(0.1); run(0.1, { shoot: true }); } expect(all('fire')).toHaveLength(4); });
  it('cannot shoot while sprinting, and stops sprinting to shoot', () => { run(T, { sprint: true, moveY: 1 }); run(0.5, { moveY: 1 }); expect(pace()).toBeGreaterThan(5.5); run(0.1, { moveY: 1, shoot: true }); expect(all('fire')).toHaveLength(0); run(0.3, { moveY: 1, shoot: true }); expect(all('fire').length).toBeGreaterThan(0); });
  it('glass breaks with one round, brick with none', () => { start([block('glass', 0, 1, -4, [2, 2, 0.1], 1), block('brick', 0, 0, -8, [4, 4, 0.4], 2)]); run(0.3, { aim: true }); run(0.5, { aim: true, shoot: true }); expect(g.world.standing('glass')).toBe(0); expect(g.world.standing('brick')).toBe(1); });
});

describe('explosives', () => {
  it('a grenade bounces, goes off once, hurts those in the open and not those behind a wall', () => {
    start([block('wall', 4, 0, -14, [0.5, 4, 8])]); const open = person('guard-1', 'red', -1, -17), safe = person('guard-2', 'red', 6, -15);
    run(T, { grenade: true }); run(GRENADE.windup + GRENADE.fuse + 0.3);
    expect(me.grenades).toBe(1); expect(all('boom')).toHaveLength(1); expect(open.health).toBeLessThan(60); expect(safe.health).toBeGreaterThan(75); expect(me.health).toBe(100);
  });
  it('the charge goes on a wall within reach and opens it', () => {
    start([block('wall', 0, 0, -2, [3, 3, 0.4])]); run(T, { pick: 4 }); run(0.4); run(T, { shoot: true }); expect(me.charges).toBe(0); expect(me.weapon).toBe('rifle');
    run(CHARGE.fuse - 0.2, { moveY: -1 }); expect(g.world.standing('wall')).toBe(1); run(0.4); expect(g.world.standing('wall')).toBe(0);
  });
  it('the charge sticks when aimed at the gap between two doors', () => { start([block('a', -0.81, 0, -2, [1.6, 3, 0.1]), block('b', 0.81, 0, -2, [1.6, 3, 0.1])]); run(T, { pick: 4 }); run(0.4); run(T, { shoot: true }); expect(me.charges).toBe(0); expect(all('fire')[0].dir[2]).toBeGreaterThan(0.7); });
  it('the charge is kept when there is nothing to put it on', () => { run(T, { pick: 4 }); run(0.4); run(T, { shoot: true }); expect(me.charges).toBe(1); });
});

describe('health', () => {
  it('takes rounds, but no more than it started with', () => { foot.rounds(30); expect(me.spare).toBe(120); me.ammo = 0; run(0.1, { shoot: true }); run(4); run(0.1, { reload: true }); run(3); const left = me.spare; expect(left).toBeLessThan(120); foot.rounds(5); expect(me.spare).toBe(Math.min(120, left + 5)); });
  const hurt = (dmg: number) => g.bus.emit({ t: 'hit', target: 'p1-foot', by: 'guard-1', dmg, pos: [0, LAND, -5], weapon: 'rifle' });
  it('refills after 5 s out of fire', () => { hurt(60); run(4.8); expect(me.health).toBe(40); run(2.4); expect(me.health).toBe(100); });
  it('goes down once, cannot act, and gets up when a partner helps', () => {
    hurt(70); hurt(70); hurt(70); expect(all('fell')).toHaveLength(1); expect(all('down')).toHaveLength(0); expect(me.alive).toBe(false);
    run(1, { moveY: 1, shoot: true }); expect(all('fire')).toHaveLength(0); expect(Math.abs(me.pos.z)).toBeLessThan(0.01); expect(me.down).toBeCloseTo(1, 1);
    g.bus.emit({ t: 'raid', do: 'pickup', id: 'p1-foot', by: 'mate-foot' }); expect(me.alive).toBe(true); expect(me.health).toBe(50); expect(me.down).toBe(0);
    hurt(10); expect(me.health).toBe(50); run(2.1); hurt(10); expect(me.health).toBe(40);
  });
  it('picks a partner up by holding use for 3 s, and letting go starts again', () => {
    const m = person('mate-foot', 'blue', 0, -1.5); m.alive = false; m.down = 2;
    run(T); expect(foot.prompt()).toContain('Pick up');
    run(2, { use: true }); run(0.1); run(2.5, { use: true }); expect(all('raid')).toHaveLength(0); run(0.6, { use: true }); expect(all('raid')).toEqual([{ t: 'raid', do: 'pickup', id: 'mate-foot', by: 'p1-foot' }]);
  });
  it('uses the door in front once for each press', () => {
    let n = 0; uses = [{ id: 'door', pos: [0, LAND + 1.2, -1.6], reach: 2.5, label: 'Breach', hold: 0, done: () => { n++; } }];
    run(T); expect(foot.prompt()).toContain('Breach'); run(1, { use: true }); expect(n).toBe(1); run(T); run(0.1, { use: true }); expect(n).toBe(2);
    foot.spawn('p1-foot', { x: 0, y: LAND, z: 0, yaw: Math.PI }); run(T); expect(foot.prompt()).toBe('');
  });
});
