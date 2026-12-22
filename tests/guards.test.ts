import { afterEach, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import type { Bus, Game, GameEvent, Settings, Soldier } from '@/contracts';
import { createGuards, createTestLevel, PICKUP } from '@/ai/foot';

const DT = 1 / 60;
function setup(o: { posts?: string[]; difficulty?: Settings['difficulty']; seed?: number } = {}) {
  const world = createTestLevel(), ears = new Set<(e: GameEvent, r: boolean) => void>(), said: GameEvent[] = [];
  const bus: Bus = { emit: (e, r = false) => { said.push(e); for (const f of [...ears]) f(e, r); }, on: (f) => { ears.add(f); return () => ears.delete(f); } };
  const g = {
    world, bus, soldiers: new Map(), shots: new Map(), time: 0, booms: [], settings: { difficulty: o.difficulty ?? 'normal' }, setup: { seed: o.seed ?? 5 }, isHost: true,
    boom(b: object) { const boom = { ...b, seq: g.booms.length + 1 } as Game['booms'][0]; g.booms.push(boom); bus.emit({ t: 'boom', boom }); bus.emit({ t: 'broken', boom, broken: world.apply(boom) }); },
  } as unknown as Game;
  const squad = createGuards(g);
  for (const p of world.posts) if (!o.posts || o.posts.includes(p.id)) squad.add(p);
  squad.prepare();
  const player = (x: number, y: number, z: number): Soldier => {
    const s: Soldier = { id: 'p1-foot', team: 'blue', pos: new Vector3(x, y, z), yaw: 0, pitch: 0, vel: new Vector3(), health: 100, weapon: 'rifle', ammo: 30, spare: 90, grenades: 2, charges: 1, crouch: false, aiming: false, alive: true, inside: null };
    g.soldiers.set(s.id, s);
    return s;
  };
  const run = (sec: number, each?: () => boolean | void) => { for (let i = 0; i < sec * 60; i++) { squad.tick(DT); (g as { time: number }).time += DT; if (each?.() === false) return i * DT; } return sec; };
  const count = (t: string, by?: string) => said.filter((e) => e.t === (t as GameEvent['t']) && (!by || (e as { by?: string }).by === by)).length;
  const shootAt = (id: string, dmg = 26) => bus.emit({ t: 'hit', target: id, by: 'p1-foot', dmg, pos: [0, 0, 0], weapon: 'rifle' });
  return { g, squad, world, player, run, count, said, shootAt, s: (id: string) => g.soldiers.get(id)! };
}
let t: ReturnType<typeof setup>;
afterEach(() => { t.squad.dispose(); t.world.dispose(); });

describe('guards', () => {
  it('walk their round without walking through anything', () => {
    t = setup({ posts: ['yard-1'] });
    const s = t.s('yard-1'), far = new Set<number>();
    t.run(60, () => { far.add(Math.round(s.pos.x / 6)); expect(s.pos.y).toBeLessThan(0.05); });
    expect(far.size).toBeGreaterThan(3); expect(t.count('fire')).toBe(0);
  });
  it('do not see through walls', () => {
    t = setup({ posts: ['yard-2'] });
    t.player(0, 0, -30); t.run(10);
    expect(t.squad.state('yard-2')).toBe('patrol');
  });
  it('spot, take their time over the first round, then shoot from cover', () => {
    t = setup({ posts: ['yard-2', 'yard-3'] });
    const p = t.player(0, 0, 6);
    let seen = -1, shot = -1;
    t.run(20, () => {
      if (seen < 0 && ['yard-2', 'yard-3'].some((i) => t.squad.state(i) === 'fight')) seen = t.g.time;
      if (shot < 0 && t.count('fire')) shot = t.g.time;
      p.health = 100;
    });
    expect(seen).toBeGreaterThan(0.3); expect(shot - seen).toBeGreaterThan(0.8);
    expect(t.count('fire')).toBeGreaterThan(8); expect(t.count('hit')).toBeGreaterThan(0);
    // Hidden for a good part of it.
    const eye = new Vector3(0, 1.6, 6); let low = 0, n = 0;
    t.run(10, () => { for (const i of ['yard-2', 'yard-3']) { n++; if (t.world.sweep(eye, t.s(i).pos.clone().setY(0.9), 0.05)?.what === 'block') low++; } });
    expect(low / n).toBeGreaterThan(0.3);
  });
  it('spot a crouched player later than a standing one', () => {
    const when = (crouch: boolean) => { t = setup({ posts: ['yard-2'] }); t.player(2, 0, 10).crouch = crouch; return t.run(30, () => t.squad.state('yard-2') !== 'fight'); };
    const up = when(false), down = when(true);
    expect(down).toBeGreaterThan(up);
  });
  it('search where they last saw someone, then go back', () => {
    t = setup({ posts: ['yard-2'] });
    const p = t.player(0, 0, 4);
    t.run(6, () => t.squad.state('yard-2') !== 'fight');
    p.pos.set(-60, 0, 60); p.health = 100;
    const states = new Set<string>();
    t.run(60, () => { states.add(t.squad.state('yard-2')!); });
    expect([...states]).toEqual(['fight', 'search', 'patrol']);
    expect(t.s('yard-2').pos.distanceTo(new Vector3(3, 0, -14))).toBeLessThan(1.5);
  });
  it('find new cover when theirs is blown away', () => {
    t = setup({ posts: ['yard-2'] });
    const p = t.player(0, 0, 6), g1 = t.squad.debug.guards.get('yard-2')!;
    t.run(20, () => { p.health = 100; return !(g1.hiding && ['hide', 'peek'].includes(g1.sub)); });
    const was = g1.hiding!.clone();
    // The crates only, not the guard.
    t.g.boom({ kind: 'clip', x: was.x, y: 0.5, z: was.z, radius: 3, dig: 0, power: 2, by: 'x' });
    t.run(1.5, () => { p.health = 100; });
    expect(g1.s.alive).toBe(true);
    expect(g1.hiding === null || g1.hiding.distanceTo(was) > 0.5).toBe(true);
  });
  it('see through a hole in the wall', () => {
    t = setup({ posts: ['room-1'] });
    t.player(4, 0, -38); t.run(6);
    expect(t.squad.state('room-1')).toBe('patrol');
    t.g.boom({ kind: 'clip', x: 4, y: 1.5, z: -27, radius: 2, dig: 0, power: 2, by: 'x' });
    t.run(8);
    expect(t.squad.state('room-1')).toBe('fight');
  });
  it('the tower guard comes down with the tower', () => {
    t = setup({ posts: ['tower-1'] });
    t.run(1); expect(t.s('tower-1').pos.y).toBeCloseTo(6.3, 1);
    for (const x of [16.4, 19.6]) for (const z of [-15.6, -12.4]) t.g.boom({ kind: 'clip', x, y: 2, z, radius: 0.5, dig: 0, power: 2, by: 'x' });
    t.run(3);
    expect(t.world.standing('tower')).toBeLessThan(0.5); expect(t.s('tower-1').pos.y).toBeLessThan(0.1);
  });
  it('go down for good, once', () => {
    t = setup({ posts: ['yard-2'] }); t.player(0, 0, 30);
    for (let i = 0; i < 5; i++) t.shootAt('yard-2');
    expect(t.s('yard-2').alive).toBe(false); expect(t.count('fell')).toBe(1); expect(t.squad.left()).toBe(0);
  });
  it('the target stays in the office, shoots back and takes more', () => {
    t = setup({ posts: ['target'] });
    const p = t.player(-3, 3.4, -25), s = t.s('target');
    t.run(12, () => { p.health = 100; expect(s.pos.y).toBeGreaterThan(3); });
    expect(t.count('fire', 'target')).toBeGreaterThan(2);
    for (let i = 0; i < 4; i++) t.shootAt('target');
    expect(s.alive).toBe(true);
    for (let i = 0; i < 4; i++) t.shootAt('target');
    expect(s.alive).toBe(false);
  });
  it('no more than two shoot at one player at once on normal', () => {
    t = setup({ difficulty: 'normal' });
    const p = t.player(0, 0, 4); let most = 0;
    t.run(20, () => { p.health = 100; const now = t.g.time, by = new Set(t.said.slice(-60).filter((e) => e.t === 'fire' && Number((e as { at?: number }).at ?? now) === now).map((e) => (e as { by: string }).by)); void by; most = Math.max(most, [...t.squad.debug.guards.values()].filter((q) => q.me.bursting && q.sub !== 'hide').length); });
    expect(most).toBeLessThanOrEqual(2); expect(most).toBeGreaterThan(0);
  });
  it('the same start gives the same fight', () => {
    const go = () => { t = setup({ seed: 9 }); t.player(1, 0, 5); t.run(15); return JSON.stringify(t.said) + [...t.g.soldiers.values()].map((s) => s.pos.toArray()).join(); };
    expect(go()).toBe(go());
  });
});
describe('partner', () => {
  it('follows upstairs', () => {
    t = setup({ posts: [] });
    const p = t.player(2, 3.4, -20); t.squad.addMate('mate', new Vector3(0, 0, 5), 0, { do: 'follow', who: p.id });
    t.run(20);
    expect(t.s('mate').pos.distanceTo(p.pos)).toBeLessThan(4.5);
  });
  it('holds fire until someone makes a noise, then helps', () => {
    t = setup({ posts: ['yard-2'] });
    const p = t.player(-14, 0, 14); p.crouch = true;
    t.squad.addMate('mate', new Vector3(-13, 0, 15), 0, { do: 'follow', who: p.id });
    t.run(3); expect(t.count('fire', 'mate')).toBe(0);
    t.g.bus.emit({ t: 'fire', by: p.id, weapon: 'rifle', id: 'a', pos: [-14, 1, 14], dir: [0, 1, 0] });
    t.run(25, () => { p.health = 100; }); expect(t.count('fire', 'mate')).toBeGreaterThan(2);
  });
  it('comes to pick you up', () => {
    t = setup({ posts: [] });
    const p = t.player(8, 0, -5); t.squad.addMate('mate', new Vector3(-8, 0, 10), 0, { do: 'follow', who: p.id });
    p.alive = false;
    expect(t.run(20, () => t.squad.helping('mate') < PICKUP)).toBeLessThan(10);
  });
});
