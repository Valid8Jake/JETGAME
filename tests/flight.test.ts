import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Game, GameEvent, Input, JetId, Loadout } from '@/contracts';
import { JET_ORDER, newJet, resetJet, SPECS, stepJet } from '@/flight';
import { forwardOf } from '@/core/math';
import { blankInput } from '@/input/defaults';
import { SKINS } from '@/jets/skins';
/** Empty sky: enough of a Game for the flight model. */
function sky() {
  const events: GameEvent[] = [];
  const game = { world: { height: () => -1e6, sweep: () => null }, bus: { emit: (e: GameEvent) => events.push(e) }, settings: { autoLevel: true }, rules: { boostRefill: true, brake: true, groundAssist: true, wind: new Vector3(), holdInverted: false }, boom() {}, fx: {} } as unknown as Game;
  return { game, events };
}
const jet = (id: JetId, speed = SPECS[id].cruise) => { const l: Loadout = { jet: id, skin: SKINS.ghost, callsign: 'T', stations: ['heat', 'heat', 'radar', 'radar'] }, s = newJet('t', 'blue', l, true, false); resetJet(s, new Vector3(0, 1000, 0), new Quaternion(), speed); return s; };
const fly = (id: JetId, secs: number, input: Partial<Input>, speed?: number) => { const g = sky(), s = jet(id, speed); for (let i = 0; i < secs * 60; i++) stepJet(g.game, s, { ...blankInput(), ...input }, 1 / 60); return { s, ...g }; };
describe.each(JET_ORDER.filter((j) => !SPECS[j].heli))('%s', (id) => {
  it('cruises at the table speed, level', () => { const { s } = fly(id, 60, { throttle: 1 }); expect(s.speed / SPECS[id].cruise).toBeCloseTo(1, 1); expect(Math.abs(s.pos.y - 1000)).toBeLessThan(5); });
  it('reaches its boost speed', () => { const { s } = fly(id, 3, { throttle: 1, boost: true }); expect(s.speed / SPECS[id].boost).toBeGreaterThan(0.93); });
  it('turns at the table rate', () => {
    const g = sky(), s = jet(id), in1 = { ...blankInput(), throttle: 1, aimX: 1 }; let turned = 0; const a = new Vector3(), b = new Vector3();
    for (let i = 0; i < 240; i++) { forwardOf(s.quat, a); stepJet(g.game, s, in1, 1 / 60); forwardOf(s.quat, b); if (i >= 120) turned += (a.angleTo(b) * 180) / Math.PI; }
    expect(turned / 2 / SPECS[id].turn).toBeGreaterThan(0.9); expect(turned / 2 / SPECS[id].turn).toBeLessThan(1.1);
    expect(Math.abs(forwardOf(s.quat, a).y)).toBeLessThan(0.15);
  });
  it('never stops or goes backwards on the brake', () => { const { s } = fly(id, 20, { throttle: -1 }); expect(s.speed).toBeGreaterThan(20); expect(s.vel.z).toBeLessThan(0); });
});
it('cobras in exactly the four jets that can', () => {
  const can = JET_ORDER.filter((id) => fly(id, 0.5, { throttle: -1, aimY: 1 }, 200).events.some((e) => e.t === 'cobra'));
  expect(can.sort()).toEqual(JET_ORDER.filter((id) => SPECS[id].cobra).sort()); expect(can).toHaveLength(4);
});
it('comes out of a cobra slow and nose forward', () => { const g = sky(), s = jet('su35', 200); for (let i = 0; i < 240; i++) stepJet(g.game, s, { ...blankInput(), throttle: -1, aimY: i < 10 ? 1 : 0 }, 1 / 60); expect(s.cobra).toBe(0); expect(s.speed).toBeLessThan(120); expect(forwardOf(s.quat).z).toBeLessThan(-0.7); });
it('gives the same flight twice', () => { const a = fly('f22', 10, { throttle: 1, aimX: 0.6, aimY: 0.4, roll: 0.2 }).s, b = fly('f22', 10, { throttle: 1, aimX: 0.6, aimY: 0.4, roll: 0.2 }).s; expect(a.pos.toArray()).toEqual(b.pos.toArray()); });
it('loops all the way round when you hold the climb', () => { const g = sky(), s = jet('f16', 210); let low = 1, back = 0; for (let i = 0; i < 360; i++) { stepJet(g.game, s, { ...blankInput(), throttle: 1, aimY: 1 }, 1 / 60); const u = new Vector3(0, 1, 0).applyQuaternion(s.quat).y; low = Math.min(low, u); if (low < -0.9) back = Math.max(back, u); } expect(low).toBeLessThan(-0.9); expect(back).toBeGreaterThan(0.9); });
it('stays upside down through a turn when the rule says so', () => {
  const g = sky(), s = jet('f16'); g.game.rules.holdInverted = true;
  const up = () => new Vector3(0, 1, 0).applyQuaternion(s.quat).y, go = (n: number, o: Partial<Input>) => { let hi = -1; for (let i = 0; i < n; i++) { stepJet(g.game, s, { ...blankInput(), throttle: 1, ...o }, 1 / 60); hi = Math.max(hi, up()); } return hi; };
  go(70, { roll: 1 }); expect(go(120, {})).toBeLessThan(0.2); expect(up()).toBeLessThan(-0.98);
  for (const aimX of [1, -1]) { go(60, { aimX }); expect(go(120, { aimX })).toBeLessThan(-0.3); }
  go(180, { level: true }); expect(up()).toBeGreaterThan(0.9);
});
