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
describe('flying by stick', () => {
  const D = Math.PI / 180, axis = (s: { quat: Quaternion }, x: number, y: number, z: number) => new Vector3(x, y, z).applyQuaternion(s.quat);
  const bank = (s: { quat: Quaternion }) => Math.atan2(-axis(s, 1, 0, 0).y, axis(s, 0, 1, 0).y) / D;
  const run = (steps: [number, Partial<Input>][], id: JetId = 'f22', each?: (b: number) => void) => { const g = sky(), s = jet(id); for (const [secs, o] of steps) for (let i = 0; i < secs * 60; i++) { stepJet(g.game, s, { ...blankInput(), throttle: 1, stick: true, ...o }, 1 / 60); each?.(bank(s)); } return s; };
  it('keeps the bank and the climb you leave it in', () => {
    const a = run([[0.4, { roll: 1 }], [0.8, {}]]), b = run([[0.4, { roll: 1 }], [4, {}]]);
    expect(bank(a)).toBeGreaterThan(40); expect(Math.abs(bank(b) - bank(a))).toBeLessThan(5);
    const c = run([[0.4, { aimY: 1 }], [0.8, {}]]), d = run([[0.4, { aimY: 1 }], [4, {}]]);
    expect(axis(c, 0, 0, -1).y).toBeGreaterThan(0.35); expect(Math.abs(axis(d, 0, 0, -1).y - axis(c, 0, 0, -1).y)).toBeLessThan(0.05);
  });
  it('never rolls back past where the stick was let go', () => { let top = 0, back = 0; run([[0.4, { roll: 1 }], [2, {}]], 'f22', (b) => { top = Math.max(top, b); back = Math.max(back, top - b); }); expect(back).toBeLessThan(3); });
  it('starts and stops rolling without a jerk', () => {
    const at: number[] = [0]; run([[0.5, { roll: 1 }], [0.7, {}]], 'f22', (b) => at.push(b));
    const rate = at.slice(1).map((b, i) => (b - at[i]) * 60), jump = rate.slice(1).map((r, i) => Math.abs(r - rate[i]));
    expect(Math.max(...rate)).toBeGreaterThan(150); expect(Math.max(...jump)).toBeLessThan(26); expect(rate[0]).toBeLessThan(12);
  });
  it('turns toward the low wing, either way up', () => { for (const [secs, way] of [[0.4, 1], [0.8, 1], [0.4, -1]] as const) { const s = run([[secs, { roll: way }], [3, {}]]); expect(Math.sign(axis(s, 0, 0, -1).x)).toBe(way); } });
  it.each(JET_ORDER.filter((j) => !SPECS[j].heli))('%s never turns faster than automatic steering', (id) => {
    const g = sky(), s = jet(id), a = new Vector3(), b = new Vector3(); let most = 0;
    for (let i = 0; i < 600; i++) { const p = i < 200 ? 1 : i < 400 ? 0.5 : 0; forwardOf(s.quat, a); stepJet(g.game, s, { ...blankInput(), throttle: 1, stick: true, roll: i < 30 ? 0.8 : 0, aimY: p }, 1 / 60); forwardOf(s.quat, b); most = Math.max(most, (a.angleTo(b) * 60) / D); }
    expect(most / SPECS[id].turn).toBeLessThan(1.02); expect(most / SPECS[id].turn).toBeGreaterThan(0.95);
  });
  it('levels when asked, and trims out only a tiny bank', () => { expect(Math.abs(bank(run([[0.4, { roll: 1 }], [3, { level: true }]])))).toBeLessThan(3); expect(Math.abs(bank(run([[0.2, { roll: 0.15 }], [5, {}]])))).toBeLessThan(1); });
  it('gives the same flight twice', () => { const go = () => run([[1, { roll: 0.7, aimY: 0.6, aimX: 0.3 }], [3, { aimY: 0.4 }]]).pos.toArray(); expect(go()).toEqual(go()); });
});
