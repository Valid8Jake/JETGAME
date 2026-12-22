import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createSim, plainLoadout } from '@/ai';
import type { Input, Pilot } from '@/contracts';
import { blankInput } from '@/input/defaults';
import { standHeight } from '@/jets';
import { HELI_STAND, isLanded } from './hover';
/** A Black Hawk over dry, fairly level ground, flown by a script. */
function heli(alt: number, speed: number) {
  const hand: Input = { ...blankInput(), throttle: 0 }, pilot: Pilot = { think(_g, _s, _dt, out) { Object.assign(out, hand); } };
  const sim = createSim({ map: 'islands', seed: 7 }), s = sim.add({ id: 'h', team: 'blue', loadout: plainLoadout('uh60') }, pilot), w = sim.game.world, n = new Vector3();
  let at: [number, number] | null = null;
  for (let i = 0; i < 9000 && !at; i++) {
    const x = (i % 95) * 60 - 2850, z = Math.floor(i / 95) * 60 - 2850, h = w.ground(x, z), clear = (dx: number) => !w.sweep(new Vector3(x + dx, h + alt, z), new Vector3(x + dx, h + 3, z), 2.5);
    if (h > (w.water ?? -99) + 6 && w.normal(x, z, n).y > 0.97 && clear(0) && clear(2) && clear(-2)) at = [x, z];
  }
  if (!at) throw new Error('nowhere to land');
  sim.game.respawn('h', new Vector3(at[0], w.ground(...at) + alt, at[1]), new Quaternion(), speed);
  return { sim, s, hand, run: (sec: number) => { for (let i = 0; i < sec * 60; i++) sim.tick(); } };
}
describe('Black Hawk', () => {
  it('knows its own wheels', () => expect(HELI_STAND).toBe(standHeight('uh60')));
  it('hovers level and still off the gas', () => {
    const { s, run } = heli(40, 10); run(12);
    const y = s.pos.y; run(3);
    expect(s.alive).toBe(true); expect(s.speed).toBeLessThan(1); expect(Math.abs(s.pos.y - y)).toBeLessThan(0.1);
    expect(new Vector3(0, 1, 0).applyQuaternion(s.quat).y).toBeGreaterThan(0.99);
  });
  it('turns on the spot, right for right, at a useful rate', () => {
    const { s, hand, run } = heli(40, 0), nose = () => { const f = new Vector3(0, 0, -1).applyQuaternion(s.quat); return Math.atan2(f.x, -f.z); };
    run(1); hand.aimX = 1; run(1);
    const from = nose(); run(1);
    const degrees = (((nose() - from) * 180) / Math.PI + 360) % 360;
    expect(degrees).toBeGreaterThan(50); expect(degrees).toBeLessThan(80); expect(s.speed).toBeLessThan(1);
  });
  it('sinks, lands unhurt, stays put and takes off again', () => {
    const { sim, s, hand, run } = heli(25, 0);
    hand.aimY = -1; run(10);
    expect(isLanded(s)).toBe(true); expect(s.alive).toBe(true); expect(s.hull).toBe(100);
    expect(s.pos.y - sim.game.world.height(s.pos.x, s.pos.z)).toBeCloseTo(HELI_STAND, 0);
    hand.aimY = 0; const y = s.pos.y; run(5); expect(s.pos.y).toBeCloseTo(y, 5);
    hand.throttle = 1; hand.aimY = 0.4; run(5);
    expect(isLanded(s)).toBe(false); expect(s.pos.y).toBeGreaterThan(y + 6); expect(s.hull).toBe(100);
  });
  it('drops back to a hover when the ground under it goes', () => {
    const { sim, s, hand, run } = heli(15, 0); hand.aimY = -1; run(6); expect(isLanded(s)).toBe(true);
    hand.aimY = 0; sim.game.boom({ kind: 'blast', x: s.pos.x, y: s.pos.y - 2, z: s.pos.z, radius: 16, dig: 1, power: 3, by: 't' }); run(0.1);
    expect(isLanded(s)).toBe(false); expect(s.alive).toBe(true);
  });
  it('flies as before with the gas on', () => {
    const { s, hand, run } = heli(150, 60); hand.throttle = 1; hand.aimY = 0.1; run(4);
    expect(s.speed).toBeGreaterThan(55);
  });
});
