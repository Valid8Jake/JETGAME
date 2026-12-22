import { Group, Mesh, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { JetId, Shot } from '@/contracts';
import { bestView, poseAt } from '@/camera/replay';
import { chaseUp, rollToward } from '@/camera';
import { flightOf, flightShots, middleOf, pickShot } from '@/camera/missile';
import { createFlashLimit } from '@/fx/flash';
import { createMoment, FROZEN, KILL, worldSpeed, type Cue } from '@/fx/moment';
import { pickEnding } from '@/fx/kill';
import { skillLines } from '@/fx/names';
import { cutJet, ENDINGS } from '@/fx/wreck';

describe('the kill, spec 6c', () => {
  it.each([30, 60, 120, 144])('hits every beat within two frames at %i fps', (fps) => {
    const m = createMoment(), at = new Map<Cue, number>(); let t = 0;
    for (const c of m.step(0)) at.set(c, 0);
    while (!m.done) { t += 1 / fps; for (const c of m.step(1 / fps)) at.set(c, t); }
    for (const [c, want] of Object.entries(KILL)) { const off = at.get(c as Cue)! - want; expect(off).toBeGreaterThan(-1e-4); expect(off).toBeLessThan(2 / fps); }
  });
  it('freezes, runs at 35%, and is back to normal by 1.2 s', () => {
    expect(worldSpeed(0, true)).toBe(FROZEN); expect(worldSpeed(0.3, true)).toBe(0.35); expect(worldSpeed(0.95, true)).toBeGreaterThan(0.35); expect(worldSpeed(1.2, true)).toBe(1);
    expect(worldSpeed(0.3, false)).toBe(1);
  });
  it('never ends the same way twice in a row', () => {
    for (const w of ['gun', 'radar', 'crash']) { let last = null as ReturnType<typeof pickEnding> | null; for (let i = 0; i < 200; i++) { const e = pickEnding(w, last, (i * 0.377) % 1); expect(ENDINGS).toContain(e); expect(e).not.toBe(last); last = e; } }
  });
  it.each(['f22', 'f15', 'f16', 'f18', 'typhoon', 'su35', 'su57'] as JetId[])('cuts the %s into 6 to 9 real pieces, whichever way it ends', (jet) => {
    for (const e of ENDINGS) {
      const { pieces, whole } = cutJet({ jet, callsign: '', stations: ['heat', 'heat', 'heat', 'heat'], skin: { pattern: 'plain', main: '#888888', second: '#444444', tips: '#ffffff' } }, e);
      expect(pieces.length, e).toBeGreaterThanOrEqual(6); expect(pieces.length, e).toBeLessThanOrEqual(9);
      for (const p of pieces) { expect(p).toBeInstanceOf(Group); let n = 0; p.traverse((o) => { if (o instanceof Mesh) n += o.geometry.attributes.position.count; }); expect(n).toBeGreaterThan(0); }
      expect(whole.children.length).toBe(pieces.length);
    }
  });
  it('allows at most three flashes in any second', () => {
    let t = 0; const l = createFlashLimit(() => t), seen: [number, number][] = [];
    for (let i = 0; i < 400; i++) { t += 0.09; const n = i % 5 === 0 ? 2 : 1; if (l.ask(n)) seen.push([t, n]); }
    for (const [a] of seen) expect(seen.filter(([b]) => b >= a && b < a + 1).reduce((s, [, n]) => s + n, 0)).toBeLessThanOrEqual(3);
  });
  it('names skill', () => {
    const f = { cobraAgo: 99, missilesFired: 1, roundsLeft: 3, savedMate: false };
    expect(skillLines({ weapon: 'radar', dist: 2400 }, f)).toEqual([]);
    expect(skillLines({ weapon: 'gun', dist: 200 }, { ...f, missilesFired: 0, cobraAgo: 1 })).toEqual(['Cobra kill', 'Guns only']);
    expect(skillLines({ weapon: 'long', dist: 5200 }, { ...f, roundsLeft: 0, savedMate: true })).toEqual(['Long shot', 'Last bullet', 'Saved your mate']);
  });
});
describe('cameras', () => {
  it('rolls right over with the jet and never jumps', () => {
    const ahead = new Vector3(0, 0, -1), up = new Vector3(0, 1, 0), want = new Vector3(), was = up.clone();
    for (let i = 0; i <= 400; i++) {
      const a = (Math.min(i, 180) / 180) * Math.PI;
      chaseUp(new Vector3(Math.sin(a), Math.cos(a), 0), want); expect(want.length()).toBeCloseTo(1);
      rollToward(up, want, ahead, 1 - Math.exp(-3.5 / 60)); expect(up.angleTo(was)).toBeLessThan(0.15); was.copy(up);
    }
    expect(up.y).toBeLessThan(-0.95);
  });
  it('follows my newest missile with a target, never gun rounds or theirs', () => {
    const s = (id: string, by: string, weapon: string, target?: string): Shot => ({ id, by, weapon, target, pos: new Vector3(), vel: new Vector3() });
    expect(pickShot([s('a', 'p1', 'heat', 'x'), s('b', 'p1', 'laser'), s('c', 'p2', 'heat', 'y'), s('d', 'p1', 'gun', 'x')], 'p1')?.id).toBe('a');
    expect(pickShot([s('a', 'p1', 'heat', 'x'), s('b', 'p1', 'radar', 'x')], 'p1')?.id).toBe('b');
    expect(pickShot([s('b', 'p1', 'laser')], 'p1')?.id).toBe('b');
    expect(pickShot([s('a', 'p1', 'heat', 'x'), s('r', 'p1', 'rocket')], 'p1')?.id).toBe('a');
    expect(pickShot([s('r', 'p1', 'rocket')], 'p1')).toBeNull();
    expect(pickShot([], 'p1')).toBeNull();
  });
  it('watches a swarm as one group', () => {
    const s = (n: number, x: number): Shot => ({ id: `q.${n}`, by: 'p1', weapon: 'swarm', target: 'e', pos: new Vector3(x, 0, 0), vel: new Vector3(0, 0, -340) });
    const all = [s(1, -6), s(2, 0), s(3, 6), { ...s(1, 50), id: 'z.1' }], mine = flightShots(all, flightOf('q.3', 'swarm')), p = new Vector3(), v = new Vector3();
    expect(mine).toHaveLength(3); expect(middleOf(mine, p, v)).toBe(6); expect(p.x).toBe(0); expect(v.z).toBe(-340);
    expect(flightOf('p1.7', 'heat')).toBe('p1.7');
  });
  it('replays the tape and picks a clear view', () => {
    const pose = (t: number, x: number) => ({ t, pos: new Vector3(x, 0, 0), quat: new Quaternion() }), p = new Vector3(), q = new Quaternion();
    expect(poseAt([pose(1, 0), pose(2, 10)], 1.5, p, q)).toBe(true); expect(p.x).toBeCloseTo(5);
    expect(poseAt([pose(1, 0)], 3, p, q)).toBe(false);
    const kill = new Vector3(0, 100, 0), hit = { pos: kill, normal: kill, what: 'ground' as const, dist: 1 };
    const v = bestView({ height: () => 0, sweep: (a) => (a.x < 0 ? hit : null) }, kill, new Vector3(0, 0, -1));
    expect(v.x).toBeGreaterThan(-20);
  });
});
