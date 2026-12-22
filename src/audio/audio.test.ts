import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { bake, fileOf, jobs, RECIPES, resample, takesOf } from './bank';
import { peak, SR, type Buf } from './dsp';
import { ALIAS, metaOf, SOUNDS, step } from './ids';
import type { Game, GameEvent } from '@/contracts';
import { Ears, stuff } from './listen';
import { moodOf } from './music/player';
import { BATTLE, CALL, DRIVE, DRUMS, ROAD, TUNE } from './music/score';

const chans = (id: string, k = 0) => { const t = bake(id, k); return (Array.isArray(t) ? t : [t]) as Buf[]; };
describe('sound', () => {
  it('has a recipe for every id, and every alias leads somewhere', () => {
    for (const id of Object.keys(SOUNDS)) { if (metaOf(id)!.file) expect(fileOf(id), id).toBeTypeOf('string'); else expect(RECIPES[id], id).toBeTypeOf('function'); }
    for (const to of Object.values(ALIAS)) expect(metaOf(to), to).toBeDefined();
  });
  it('bakes every take clean: no gaps in the maths, no clipping, no silence, no click at either end', () => {
    for (const [id, k] of jobs()) for (const c of chans(id, k)) {
      let bad = 0; for (const v of c) if (!Number.isFinite(v)) bad++;
      expect(bad, id).toBe(0);
      if (id.startsWith('space.')) continue;
      const p = peak(c);
      expect(p, id).toBeLessThanOrEqual(1);
      expect(p, id).toBeGreaterThan(0.1);
      if (!metaOf(id)?.loop) { expect(Math.abs(c[0]), `${id} start`).toBeLessThan(0.02); expect(Math.abs(c[c.length - 1]), `${id} end`).toBeLessThan(0.02); }
    }
  }, 120000);
  it('loops without a join', () => {
    for (const id of Object.keys(SOUNDS).filter((x) => metaOf(x)!.loop)) for (const c of chans(id)) {
      let most = 0; for (let i = 1; i < c.length; i++) most = Math.max(most, Math.abs(c[i] - c[i - 1]));
      expect(Math.abs(c[0] - c[c.length - 1]), id).toBeLessThanOrEqual(most * 1.05);
    }
  }, 60000);
  it('gives the same samples twice, and different ones for each take', () => {
    expect(chans('kill.boom', 2)[0]).toEqual(chans('kill.boom', 2)[0]);
    expect(takesOf('kill.boom')).toBeGreaterThanOrEqual(5);
    expect(chans('kill.boom', 1)[0].slice(500, 600)).not.toEqual(chans('kill.boom', 2)[0].slice(500, 600));
    expect(chans('kill.tick')[0].length).toBeLessThan(SR * 0.12);
  });
  it('makes the echo the same length and shape at any sample rate', () => {
    const wave = Float32Array.from({ length: 4410 }, (_, i) => Math.sin(i / 40));
    for (const rate of [44100, 48000, 96000]) {
      const out = resample(wave, 44100, rate);
      expect(out.length).toBe(rate / 10);
      for (let i = 0; i < out.length - 3; i += 97) expect(out[i]).toBeCloseTo(Math.sin((i * 44100) / rate / 40), 3);
    }
  });
  it('writes whole bars', () => {
    expect([ROAD.length, TUNE.length, BATTLE.length, CALL.length]).toEqual([16, 16, 16, 16]);
    expect(DRIVE.length).toBe(16);
    for (const d of Object.values(DRUMS)) for (const row of Object.values(d)) expect(row.length).toBe(16);
    for (const bar of [...TUNE, ...CALL]) for (const [s, , l] of bar) expect(s + l).toBeLessThanOrEqual(16);
    expect(step(5)).toBeCloseTo(2);
  });
  it('knows the strike stages and what things are made of', () => {
    expect(['launch', 'coast', 'river', 'dam', 'break', 'weather', 'home'].map(moodOf)).toEqual(['cruise', 'cruise', 'cruise', 'hold', 'fight', 'fight', 'home']);
    const block = (structure: string, color: string, size: [number, number, number]) => stuff({ structure, color, size, index: 0, pos: null as never, fell: false });
    expect(block('dam', '#8f8f98', [12, 8, 9])).toBe('concrete');
    expect(block('jetty-2', '#9a6b3f', [3, 0.4, 1])).toBe('wood');
    expect(block('house', '#ffe08a', [1.2, 1.4, 0.12])).toBe('glass');
  });
  /** A desk that only writes down what it is asked to play. */
  const listen = () => {
    const played: { id: string; pos: boolean }[] = [];
    let hear = (_: GameEvent) => {};
    const desk = { now: 100, ear: new Vector3(), play: (id: string, o?: { pos?: Vector3 }) => void played.push({ id, pos: !!o?.pos }), hold() {}, duck() {}, duckBelow() {}, fade: () => 1, side: () => 0 };
    const foot = { id: 'p1-foot', pos: new Vector3(), riding: null, alive: true, health: 100 };
    const g = { me: { id: 'p1', pos: new Vector3() }, setup: { me: 'p1' }, jets: new Map(), targets: new Map(), shots: new Map(), soldiers: new Map([['p1-foot', foot]]), bus: { on: (f: typeof hear) => { hear = f; return () => {}; } } } as unknown as Game;
    new Ears(desk as never, { lift() {}, stage() {}, set() {}, hush() {} } as never).attach(g);
    return { say: (e: GameEvent) => { played.length = 0; hear(e); return played.map((x) => x.id); }, played };
  };
  const shot = (by: string, weapon: string, pos = [0, 0, 0], dir = [0, 0, -1]) => ({ t: 'fire', by, weapon, id: 'x', pos, dir }) as GameEvent;
  it('plays each shot on foot once: guns here, grenades and charges by src/foot', () => {
    const { say, played } = listen();
    expect(say(shot('p1-foot', 'rifle'))).toEqual(['fire.rifle', 'real.rifle']); expect(played[0].pos).toBe(false);
    expect(say(shot('p1-foot', 'grenade'))).toEqual([]); expect(say(shot('p1-foot', 'charge'))).toEqual([]);
    // A guard's round: placed in the world, and heard going past only if it does.
    expect(say(shot('guard-1', 'rifle', [0, 0, 30]))).toEqual(['fire.rifle', 'real.rifle', 'foot.snap']); expect(played[0].pos).toBe(true);
    expect(say(shot('guard-1', 'rifle', [0, 0, 30], [1, 0, 0]))).toEqual(['fire.rifle', 'real.rifle']);
    const boom = { t: 'broken', boom: { seq: 1, kind: 'blast', x: 0, y: 0, z: -9, radius: 3, dig: 0, power: 2, by: 'p1-foot' }, broken: { trees: [], blocks: [], ground: true, water: false } } as unknown as GameEvent;
    expect(say(boom)).toEqual([]);
  });
  it('gives a missile its push and roll, and brings the dam down once', () => {
    const { say } = listen();
    expect(say(shot('p1', 'heat'))).toEqual(['fire.heat', 'launch.hit', 'launch.tail', 'real.rocket']);
    const dam = { t: 'broken', boom: { seq: 1, kind: 'blast', x: 0, y: 0, z: -900, radius: 14, dig: 1, power: 5, by: 'p1' }, broken: { trees: [], blocks: Array.from({ length: 6 }, (_, index) => ({ structure: 'dam', index, pos: new Vector3(), size: [14, 14, 10], color: '#8f8f98', fell: true })), ground: false, water: false } } as unknown as GameEvent;
    expect(say(dam)).toContain('dam.flood');
    expect(say(dam)).not.toContain('dam.flood');
  });
});
