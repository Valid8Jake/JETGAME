/** A pretend dogfight for the lab page and the checks: real sound code, no game needed. */
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { Game, GameEvent, JetState, Settings, Shot, Soldier, Sound } from '@/contracts';
import { newJet } from '@/flight';
import { lookQuat } from '@/core/math';
import { createBus } from '@/engine/bus';

export const SCENE_LENGTH = 44;
export function createScene(sound: Sound, settings: Settings, o: { mode?: string; map?: string; jet?: JetState['loadout']['jet'] } = {}) {
  const bus = createBus(), cam = new PerspectiveCamera(), jets = new Map<string, JetState>(), shots = new Map<string, Shot>();
  const loadout = (jet: JetState['loadout']['jet']): JetState['loadout'] => ({ jet, callsign: 'Lab', skin: { pattern: 'plain', main: '#888', second: '#666', tips: '#fff' }, stations: ['heat', 'radar', 'heat', 'laser'] });
  const me = newJet('p1', 'blue', loadout(o.jet ?? 'f22'), true, false), foe = newJet('p2', 'red', loadout('su35'), true, true);
  jets.set('p1', me); jets.set('p2', foe);
  const g = { phase: 'play', settings, sound, shots, soldiers: new Map(), me, jets, targets: new Map(), bus, time: 0, isHost: true, online: false, timeScale: 1, setup: { mode: o.mode ?? 'duel', map: o.map ?? 'islands', seed: 1, players: [], me: 'p1' }, world: { map: o.map ?? 'islands', height: () => 0 } } as unknown as Game;
  me.pos.set(0, 300, 0); me.speed = 200; foe.pos.set(200, 300, -5000); foe.speed = 210;
  const dir = new Vector3(0, 0, -1), aim = new Vector3(), fired = new Set<number>();
  let t = 0;
  const once = (at: number, f: () => void) => { if (t >= at && !fired.has(at)) { fired.add(at); f(); } };
  const say = (e: GameEvent) => bus.emit(e);
  const near = (x: number, y: number, z: number) => me.pos.clone().add(new Vector3(x, y, z));
  return {
    game: g, cam, get time() { return t; },
    step(dt: number) {
      t += dt; g.time += dt;
      const i = me.input;
      i.throttle = t < 3 ? 0 : 1; i.boost = (t > 5 && t < 8) || (t > 25 && t < 28.5); me.boost = i.boost ? Math.max(5, me.boost - 28 * dt) : Math.min(100, me.boost + 14 * dt);
      const want = i.boost ? 340 : i.throttle ? 210 : 120;
      me.speed += (want - me.speed) * dt * 1.2; me.vel.copy(dir).multiplyScalar(me.speed); me.pos.addScaledVector(me.vel, dt);
      me.pos.y = t > 9 && t < 12.5 ? 300 - 285 * Math.sin(((t - 9) / 3.5) * Math.PI) ** 0.5 : 300;
      me.g = (t > 14 && t < 17.5) || (t > 28 && t < 31) ? 7.5 : 1.2;
      foe.alive = !(t > 22.4 && t < 24) && !(t > 34.6);
      foe.input.boost = true; foe.boost = 60;
      // First pass head-on at 12 s, then ahead of you, weaving.
      if (t < 12.6) foe.pos.copy(me.pos).add(aim.set(35, 8, -(12 - t) * 420)); else foe.pos.copy(me.pos).add(aim.set(120 * Math.sin(t * 0.9), 40 * Math.sin(t * 1.3), -260 - 120 * Math.sin(t * 0.5)));
      foe.vel.copy(dir).multiplyScalar(t < 12.6 ? -220 : 215); foe.quat.copy(lookQuat(foe.vel));
      for (const j of [me, foe]) j.viewPos.copy(j.pos), j.viewQuat.copy(j === me ? new Quaternion() : j.quat);
      cam.position.copy(me.pos).add(aim.set(0, 4, 17));
      // Guns at 18 s.
      if ((t > 18 && t < 19.6) || (t > 21 && t < 22.4)) { i.gun = true; say({ t: 'fire', by: 'p1', weapon: 'gun', id: 'g', pos: me.pos.toArray(), dir: [0, 0, -1] }); if (Math.floor(t * 14) !== Math.floor((t - dt) * 14)) { foe.hull = Math.max(3, foe.hull - 3.2); say({ t: 'hit', target: 'p2', by: 'p1', dmg: 2, pos: foe.pos.toArray() }); } } else i.gun = false;
      once(22.4, () => say({ t: 'down', target: 'p2', by: 'p1', weapon: 'gun', dist: 300, pos: foe.pos.toArray(), streak: 1 }));
      // It shoots back: warning, flares, a miss.
      once(26, () => { me.threat = true; shots.set('m1', { id: 'm1', weapon: 'heat', by: 'p2', target: 'p1', pos: near(0, 0, 1800), vel: new Vector3() }); say({ t: 'fire', by: 'p2', weapon: 'heat', id: 'm1', pos: near(0, 0, 900).toArray(), dir: [0, 0, -1], target: 'p1' }); });
      const m = shots.get('m1'); if (m) m.pos.copy(near(20, 5, Math.max(15, 1800 - (t - 26) * 560)));
      once(28.4, () => say({ t: 'flare', by: 'p1' }));
      once(29.2, () => { me.threat = false; say({ t: 'gone', id: 'm1', why: 'flare', pos: near(20, 5, 30).toArray() }); shots.delete('m1'); });
      // Lock, launch, second kill.
      me.lock.targetId = t > 31 && t < 33.4 ? 'p2' : null; me.lock.progress = Math.min(1, (t - 31) / 1.6);
      once(33.4, () => say({ t: 'fire', by: 'p1', weapon: 'heat', id: 'm2', pos: me.pos.toArray(), dir: [0, 0, -1], target: 'p2' }));
      once(34.6, () => say({ t: 'down', target: 'p2', by: 'p1', weapon: 'heat', dist: 400, pos: foe.pos.toArray(), streak: 2 }));
      // Something large falls over.
      once(37.5, () => { const p = near(60, -200, -500); say({ t: 'broken', boom: { seq: 1, kind: 'blast', x: p.x, y: p.y, z: p.z, radius: 24, dig: 1, power: 3, by: 'p1' }, broken: { trees: [{ x: p.x, y: p.y, z: p.z, height: 12, color: '#b54' }, { x: p.x + 20, y: p.y, z: p.z, height: 9, color: '#b54' }], blocks: Array.from({ length: 30 }, (_, k) => ({ structure: 'bridge-1', index: k, pos: p.clone(), size: [8, 6, 5] as [number, number, number], color: '#8a8a90', fell: k > 6 })), ground: true, water: false } }); });
      once(41, () => say({ t: 'end', result: 'win', stats: {} }));
      sound.update(dt, g, cam);
    },
  };
}

/** The big moments one after another, with room to hear each: two launches, a fly-past, the gun, boost, a building, a kill, and the dam. */
export const MOMENTS_LENGTH = 40;
export function createMoments(sound: Sound, settings: Settings) {
  const s = createScene(sound, settings, { map: 'snow', mode: 'free' }), g = s.game, me = g.me, foe = g.jets.get('p2')!, fired = new Set<number>(), aim = new Vector3();
  me.input.throttle = 0.4; me.speed = 200; me.g = 1; foe.alive = false; foe.team = 'blue'; me.boost = 100;
  let t = 0;
  const once = (at: number, f: () => void) => { if (t >= at && !fired.has(at)) { fired.add(at); f(); } }, off = (x: number, y: number, z: number) => me.pos.clone().add(aim.set(x, y, z));
  const shoot = (id: string, weapon: 'heat' | 'radar') => { g.shots.set(id, { id, weapon, by: 'p1', pos: me.pos.clone(), vel: new Vector3(0, 0, -600) }); g.bus.emit({ t: 'fire', by: 'p1', weapon, id, pos: me.pos.toArray(), dir: [0, 0, -1] }); };
  const wreck = (structure: string, p: Vector3, radius: number, n: number, size: [number, number, number]) => g.bus.emit({ t: 'broken', boom: { seq: 1, kind: 'blast', x: p.x, y: p.y, z: p.z, radius, dig: 1, power: 5, by: 'p1' }, broken: { trees: [], blocks: Array.from({ length: n }, (_, k) => ({ structure, index: k, pos: p.clone(), size, color: '#8a8a90', fell: k > n / 3 })), ground: true, water: false } });
  return {
    game: g, cam: s.cam, get time() { return t; },
    step(dt: number) {
      t += dt; g.time += dt;
      me.input.boost = t > 14.5 && t < 17; me.speed += ((me.input.boost ? 320 : 200) - me.speed) * dt * 1.2; me.vel.set(0, 0, -me.speed); me.pos.addScaledVector(me.vel, dt);
      for (const m of g.shots.values()) { m.pos.addScaledVector(m.vel, dt); if (m.pos.distanceTo(me.pos) > 1400) g.shots.delete(m.id); }
      // Head on, thirty metres to the right.
      foe.alive = t > 5.5 && t < 11; foe.vel.set(0, 0, 240); foe.pos.copy(me.pos).add(aim.set(30, 6, (t - 8) * 440)); foe.input.boost = true; foe.boost = 50;
      for (const j of [me, foe]) j.viewPos.copy(j.pos), j.viewQuat.copy(j === me ? new Quaternion() : lookQuat(foe.vel));
      s.cam.position.copy(me.pos).add(aim.set(0, 4, 17));
      once(1.5, () => shoot('a', 'heat')); once(4, () => shoot('b', 'radar'));
      if (t > 11 && t < 12.3) g.bus.emit({ t: 'fire', by: 'p1', weapon: 'gun', id: 'g', pos: me.pos.toArray(), dir: [0, 0, -1] });
      once(19, () => wreck('hall-1', off(90, -60, -420), 22, 24, [6, 4, 5]));
      once(23.5, () => g.bus.emit({ t: 'down', target: 'p2', by: 'p1', weapon: 'heat', dist: 300, pos: off(0, 0, -300).toArray(), streak: 1 }));
      once(29, () => wreck('dam', off(-120, -80, -620), 14, 12, [14, 14, 10]));
      sound.update(dt, g, s.cam);
    },
  };
}
/** On foot in the compound: walking, the rifle, a guard shooting back, glass, a reload, a grenade, the siren and the helicopter coming in. */
export const RAID_LENGTH = 30;
export function createRaid(sound: Sound, settings: Settings) {
  const s = createScene(sound, settings, { map: 'compound', mode: 'raid', jet: 'uh60' }), g = s.game, me = g.me, fired = new Set<number>(), aim = new Vector3();
  const man = (id: string, x: number, z: number): Soldier => ({ id, pos: new Vector3(x, 0, z), vel: new Vector3(), viewPos: new Vector3(), yaw: 0, viewYaw: 0, pitch: 0, health: 100, weapon: 'rifle', alive: true, inside: null, riding: null, crouch: false, down: 0 } as unknown as Soldier);
  const you = man('p1-foot', 0, 0), guard = man('guard-1', 9, -16); g.soldiers.set(you.id, you); g.soldiers.set(guard.id, guard); g.jets.delete('p2'); me.speed = 0; me.pos.set(300, 60, 200); me.input.throttle = 0.5;
  let t = 0, next = 0, pace = 0;
  const once = (at: number, f: () => void) => { if (t >= at && !fired.has(at)) { fired.add(at); f(); } }, say = (id: string, pos?: Vector3, gain = 1) => sound.play(id, { pos, gain });
  const shot = (by: Soldier, to: Vector3) => { const p = by.pos.clone().setY(1.5); g.bus.emit({ t: 'fire', by: by.id, weapon: by.weapon as 'rifle', id: 'r', pos: p.toArray(), dir: to.clone().sub(p).normalize().toArray() }); };
  const burst = (from: number, to: number, f: () => void, gap: number) => { if (t > from && t < to && t >= next) { next = t + gap; f(); } };
  return {
    game: g, cam: s.cam, get time() { return t; },
    step(dt: number) {
      t += dt; g.time += dt;
      if (t < 5 || (t > 14 && t < 17)) { you.pos.z -= 3.4 * dt; pace += 3.4 * dt; if (pace > 0.95) { pace = 0; say('foot.step', undefined, 0.65); } }
      you.inside = t > 14 && t < 22 ? 'hall' : null;
      if (t < 6) guard.pos.x -= 1.6 * dt;
      s.cam.position.copy(you.pos).setY(1.6); s.cam.updateMatrixWorld();
      burst(6, 6.7, () => shot(you, guard.pos), 0.1); burst(7.6, 8.2, () => shot(guard, s.cam.position), 0.16); burst(9, 9.35, () => shot(you, guard.pos), 0.1);
      once(9.3, () => { g.bus.emit({ t: 'fell', target: 'guard-1', by: 'p1-foot', weapon: 'rifle', head: true, pos: guard.pos.toArray() }); guard.alive = false; });
      once(9.31, () => g.bus.emit({ t: 'broken', boom: { seq: 2, kind: 'blast', x: 3, y: 1, z: you.pos.z - 6, radius: 0.3, dig: 0, power: 1, by: 'p1-foot' }, broken: { trees: [], blocks: [{ structure: 'house', index: 1, pos: new Vector3(3, 1, you.pos.z - 6), size: [1, 1.2, 0.12], color: '#ffe08a', fell: false }], ground: false, water: false } }));
      once(10.4, () => say('foot.out')); once(11.4, () => say('foot.in')); once(12.1, () => say('foot.bolt'));
      once(13, () => g.bus.emit({ t: 'raid', do: 'alarm', id: '', by: '' }));
      burst(17.6, 17.9, () => { you.weapon = 'pistol'; shot(you, aim.set(0, 1.5, -100)); }, 0.18);
      once(18.8, () => say('foot.windup')); once(19.2, () => say('fire.grenade')); once(20.1, () => say('foot.bounce', you.pos.clone().add(aim.set(2, 0, -9)))); once(20.5, () => say('foot.bounce', you.pos.clone().add(aim.set(2, 0, -10)), 0.5));
      once(21.4, () => say('foot.bang', you.pos.clone().add(aim.set(2, 0, -11))));
      const k = Math.min(1, Math.max(0, (t - 20) / 8)); me.pos.set(300 * (1 - k) + 14, 60 * (1 - k) + 3, 200 * (1 - k) - 20); me.viewPos.copy(me.pos); me.vel.set(0, 0, 0); me.speed = 40;
      once(28.6, () => g.bus.emit({ t: 'raid', do: 'in', id: 'p1-foot', by: 'p1-foot' }));
      sound.update(dt, g, s.cam);
    },
  };
}
