/** A pretend dogfight for the lab page and the checks: real sound code, no game needed. */
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { Game, GameEvent, JetState, Settings, Shot, Sound } from '@/contracts';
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
