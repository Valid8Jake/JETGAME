import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { JetState, Profile } from '@/contracts';
import { lookQuat } from '@/core/math';
import { bestOf, courseMap, courseOf, isOpen, LEVELS, levelOf, medalFor, medalOf } from '@/trials';
import { ghostAt, Recorder } from '@/trials/ghost';
import { record } from '@/trials/records';
import { Run } from '@/trials/run';
import { maps } from '@/world';

const flat = { height: () => 0 };
const jet = (pos: Vector3, dir = new Vector3(0, 0, -1)) => ({ pos: pos.clone(), quat: lookQuat(dir), vel: dir.clone().multiplyScalar(200), speed: 200, hull: 100, boost: 50, alive: true }) as unknown as JetState;
/** Carry a jet along the course from one gate to the next, `off` metres to the side of gate `wide`. */
function fly(n: number, o: { wide?: number; turn?: (q: Quaternion, gate: number) => void; upTo?: number } = {}) {
  const c = courseOf(levelOf(n)), run = new Run(c, flat), me = jet(c.line.at(c.start)), seen: string[] = [], from = new Vector3(), to = new Vector3();
  run.sync(me);
  for (let i = 0; i < (o.upTo ?? c.gates.length) && !run.done; i++) {
    const g = c.gates[i];
    from.copy(me.pos); to.copy(g.pos).addScaledVector(g.dir, 3);
    if (o.wide === i) to.add(new Vector3(-g.dir.z, 0, g.dir.x).multiplyScalar(g.radius + 15));
    const steps = Math.ceil(from.distanceTo(to) / 4);
    for (let k = 1; k <= steps && !run.done; k++) {
      me.pos.lerpVectors(from, to, k / steps); me.quat.copy(lookQuat(g.dir)); o.turn?.(me.quat, i);
      for (const e of run.tick(me, 1 / 60)) seen.push(e.t);
    }
  }
  return { run, me, seen, c };
}

describe('the 20 levels', () => {
  it('match the design: names, lengths and gates', () => {
    expect(LEVELS).toHaveLength(20);
    expect(LEVELS.map((l) => l.n)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    for (const l of LEVELS) {
      const legs = l.legs.map((_, i) => courseOf(l, i));
      expect(legs.reduce((s, c) => s + c.gates.length, 0), l.name).toBe(l.gates);
      expect(legs.reduce((s, c) => s + c.end - c.start, 0) / 1000, l.name).toBeCloseTo(l.km, 1);
      expect(l.medals.purple).toBeLessThanOrEqual(l.medals.gold);
      expect(l.medals.gold).toBeLessThan(l.medals.silver);
      expect(l.medals.silver).toBeLessThan(l.medals.bronze);
      expect(courseMap(l)).toMatch(/^M[\d.]+ [\d.]+L/);
    }
  });
  it('has every gate in order along the line, the right way round', () => {
    for (const l of LEVELS) l.legs.forEach((_, i) => {
      const c = courseOf(l, i);
      c.gates.forEach((g, k) => {
        if (k) expect(g.s).toBeGreaterThan(c.gates[k - 1].s + 100);
        expect(g.dir.dot(c.line.dir(g.s))).toBeGreaterThan(0.99);
        expect(g.pos.distanceTo(c.line.at(g.s))).toBeLessThan(45);
      });
    });
  });
});

describe('a run', () => {
  it('through every gate finishes with no penalty', () => {
    const { run, seen } = fly(1);
    expect(seen.filter((t) => t === 'gate')).toHaveLength(10);
    expect(seen.at(-1)).toBe('finish');
    expect(run.penalty).toBe(0);
    expect(run.times).toHaveLength(10);
  });
  it('past a gate costs 3 seconds on the first 16 levels', () => {
    const { run, seen } = fly(1, { wide: 4 });
    expect(seen.filter((t) => t === 'missed')).toHaveLength(1);
    expect(seen.at(-1)).toBe('finish');
    expect(run.time - run.t).toBe(3);
  });
  it('past a gate is over on the last four', () => {
    const { run, seen } = fly(17, { wide: 3 });
    expect(seen.slice(-2)).toEqual(['missed', 'failed']);
    expect(run.ok).toBe(false);
  });
  it('upside down only counts upside down', () => {
    expect(fly(14, { upTo: 3 }).seen).toEqual(['missed', 'missed', 'missed']);
    const over = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI);
    expect(fly(14, { upTo: 3, turn: (q) => q.multiply(over) }).seen).toEqual(['gate', 'gate', 'gate']);
  });
  it('needs wings lined up with a slot', () => {
    expect(fly(19, { upTo: 1 }).seen).toEqual(['missed', 'failed']);
    const c = courseOf(levelOf(19));
    expect(fly(19, { upTo: 4, turn: (q, i) => q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -c.gates[i].roll!)) }).seen).toEqual(['gate', 'gate', 'gate', 'gate']);
  });
  it('ends at one touch on level 19 and 20', () => {
    for (const n of [19, 20]) { const c = courseOf(levelOf(n)), run = new Run(c, flat), me = jet(c.line.at(c.start)); run.sync(me); me.hull = 90; expect(run.tick(me, 1 / 60)).toEqual([{ t: 'failed', why: 'touched' }]); }
  });
  it('is caught by the avalanche if it stands still', () => {
    const c = courseOf(levelOf(18)), run = new Run(c, flat), me = jet(c.line.at(c.start));
    run.sync(me);
    let why = '';
    for (let i = 0; i < 60 * 30 && !why; i++) for (const e of run.tick(me, 1 / 60)) if (e.t === 'failed') why = e.why;
    expect(why).toBe('avalanche');
  });
  it('draws missiles above 100 ft, and only there', () => {
    const c = courseOf(levelOf(10)), at = (h: number) => { const run = new Run(c, flat), me = jet(c.line.at(c.start).setY(h)); run.sync(me); const out: string[] = []; for (let i = 0; i < 120; i++) out.push(...run.tick(me, 1 / 60).map((e) => e.t)); return out; };
    expect(at(25)).toEqual([]);
    expect(at(60)).toContain('launch');
  });
  it('fills boost only at the gates on Last Drop', () => { const { me } = fly(16, { upTo: 1 }); expect(me.boost).toBeGreaterThan(70); });
  it('takes either way at the split', () => {
    const c = courseOf(levelOf(9)), forks = c.gates.filter((g) => g.alt);
    expect(forks.length).toBeGreaterThan(3);
    expect(c.cut!.line.length).toBeLessThan(c.line.length - 900);
  });
});

describe('records', () => {
  const book = () => ({ trials: {} }) as Pick<Profile, 'trials'>;
  const done = (time: number) => ({ time, jet: 'f16' as const, splits: [time], ghosts: [[1, 2, 3, 4]] });
  it('three bronzes open the next row, two do not', () => {
    const p = book();
    expect(isOpen(p, LEVELS[4])).toBe(false);
    for (const l of LEVELS.slice(0, 2)) record(p, l, done(l.medals.bronze));
    expect(isOpen(p, LEVELS[4])).toBe(false);
    record(p, LEVELS[2], done(LEVELS[2].medals.bronze + 1));
    expect(isOpen(p, LEVELS[4])).toBe(false);
    record(p, LEVELS[2], done(LEVELS[2].medals.gold));
    expect(isOpen(p, LEVELS[4])).toBe(true);
    expect(isOpen(p, LEVELS[8])).toBe(false);
  });
  it('keep the faster run', () => {
    const p = book(), l = LEVELS[0];
    expect(record(p, l, done(50))).toEqual({ best: true, before: null });
    expect(record(p, l, done(60))).toEqual({ best: false, before: 50 });
    expect(bestOf(p, l)).toBe(50);
    expect(record(p, l, done(l.medals.purple)).best).toBe(true);
    expect(medalOf(p, l)).toBe('purple');
    expect(medalFor(l, l.medals.bronze + 0.01)).toBeNull();
  });
});

it('a ghost plays back where it was flown', () => {
  const tape = new Recorder(), me = jet(new Vector3()), pos = new Vector3(), quat = new Quaternion(), way = (t: number) => new Vector3(300 * Math.sin(t * 0.6), 50 + 5 * t, -200 * t);
  for (let t = 0; t < 10; t += 1 / 60) { me.pos.copy(way(t)); tape.add(t, me); }
  for (const t of [0.5, 3.33, 7.91]) { expect(ghostAt(tape.data, t, pos, quat)).toBe(true); expect(pos.distanceTo(way(t))).toBeLessThan(2.5); }
  expect(ghostAt(tape.data, 11, pos, quat)).toBe(false);
});

// If this fails, a map or the flight model moved. Run `node src/trials/prove.mjs` to fly every level again and save new times.
describe('the saved test run', () => {
  const files = import.meta.glob('../src/trials/runs/*.json', { eager: true }) as Record<string, { default: { time: number; gates: number[]; ghost: number[] }[] }>;
  it.each(LEVELS.map((l) => [l.name, l] as const))('still goes through every gate of %s, clear of the ground', (_name, l) => {
    const legs = files[`../src/trials/runs/${l.id}.json`].default, pos = new Vector3(), quat = new Quaternion();
    expect(legs).toHaveLength(l.legs.length);
    expect(legs.reduce((s, x) => s + x.time, 0)).toBeCloseTo(l.ace, 1);
    legs.forEach((run, i) => {
      const c = courseOf(l, i), base = maps.get(c.spec.map).create(c.spec).base;
      expect(run.gates).toHaveLength(c.gates.length);
      c.gates.forEach((g, k) => {
        if (!ghostAt(run.ghost, run.gates[k], pos, quat)) return;
        // The tape keeps five points a second, so allow it a few metres.
        const room = (g.roll === undefined ? g.radius : 18) + 4;
        expect(Math.min(pos.distanceTo(g.pos), g.alt ? pos.distanceTo(g.alt.pos) : 1e9), `gate ${k + 1}`).toBeLessThan(room);
      });
      for (let t = 0; t < run.time; t += 0.2) if (ghostAt(run.ghost, t, pos, quat)) expect(pos.y - base(pos.x, pos.z), `${t.toFixed(1)} s`).toBeGreaterThan(1);
    });
  });
});
