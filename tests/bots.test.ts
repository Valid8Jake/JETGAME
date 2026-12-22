import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createPilot, createSim, flyCourse } from '@/ai';
import type { LevelSpec } from '@/contracts';
import { lookQuat } from '@/core/math';
import { noise2 } from '@/core/noise';
import { plainLoadout } from '@/ai/sim';
const winding = (seed: number, n: number, gap: number, wide: number) => Array.from({ length: n }, (_, i) => new Vector3((noise2(i * 0.8, seed, 3) - 0.5) * wide * 2, 70 + 20 * noise2(i * 0.5, seed, 9), -i * gap));

describe('route flying', () => {
  it.each([1, 2, 3, 4, 5])('flies canyon %i end to end without a scratch', (seed) => {
    const route = winding(seed, 20, 500, 500), level: LevelSpec = { map: 'canyon', seed, route, routeWidth: 55 };
    for (const skill of ['easy', 'normal', 'ace'] as const) {
      const sim = createSim(level), jet = sim.add({ id: 'bot', team: 'blue', loadout: plainLoadout('f22') }, createPilot(skill)), end = route[route.length - 1];
      let hits = 0, t = 0;
      sim.game.bus.on((e) => { if (e.t === 'hit') hits++; });
      sim.game.respawn('bot', route[0].clone(), lookQuat(route[1].clone().sub(route[0])), 200);
      while (t++ < 7200 && jet.alive && jet.pos.distanceTo(end) > 80) sim.tick();
      expect([skill, hits, jet.alive, jet.pos.distanceTo(end) <= 80]).toEqual([skill, 0, true, true]);
    }
  }, 60000);
  it('threads gates 22 m wide, and gives the same time twice', () => {
    const pts = winding(11, 14, 480, 450), level: LevelSpec = { map: 'canyon', seed: 9, route: pts, routeWidth: 45 };
    const run = () => flyCourse(level, pts.map((pos) => ({ pos, radius: 11 })), { tries: 5 });
    const a = run();
    expect(a.finished).toBe(true);
    expect(run()).toEqual(a);
  }, 60000);
  it('goes through gates inverted when told to', () => {
    const pts = winding(11, 14, 480, 450), up: number[] = [];
    flyCourse({ map: 'canyon', seed: 9, route: pts, routeWidth: 45 }, pts.map((pos) => ({ pos, radius: 25, roll: Math.PI })), { tries: 1, onGate: (n, _g, me) => { if (n) up.push(new Vector3(0, 1, 0).applyQuaternion(me.quat).y); } });
    expect(up).toHaveLength(13);
    expect(Math.max(...up)).toBeLessThan(-0.7);
  }, 60000);
});
