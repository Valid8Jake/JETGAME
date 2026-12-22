/** Our own band, plus the echo of each map. Pitched instruments are baked on D and moved by playback speed. */
import { add, drive, env, fall, filt, finish, gain, grains, make, metal, noise, ring, shape, tone, wide, type Buf } from '../dsp';
import type { Rng } from '@/core/noise';
import type { Recipes } from './types';
import { horn } from './ui';
const D2 = 73.416, D3 = 146.83, D4 = 293.66, D5 = 587.33;
const saws = (sec: number, f: number, r: Rng, cents: number[]): Buf => { const b = make(sec); for (const c of cents) add(b, tone(sec, f * 2 ** (c / 1200), 'saw', r.next()), 1 / Math.sqrt(cents.length)); return b; };
const pad = (r: Rng, f: number, open: number) => wide(() => shape(filt(add(saws(4.2, f, r, [-9, -3, 4, 10]), tone(4.2, f / 2, 'tri'), 0.5), 'lp', (t) => 320 + open * (0.6 + 0.4 * Math.sin(t * 1.5)), 0.8), (t) => Math.min(1, t / 0.35) * (t < 2.3 ? 1 : Math.exp(-(t - 2.3) * 2.4))));
/** Impulse response: `slaps` are hard late echoes, `soft` closes the top down. */
const space = (r: Rng, sec: number, decay: number, bright: number, slaps: [number, number][]) => {
  const t = wide(() => { const n = filt(noise(sec, r), 'lp', (x) => 300 + bright * Math.exp(-x * 2.2), 0.6); shape(n, (x) => 0.35 * Math.min(1, x / 0.03) * Math.exp(-x / decay)); for (const [w, g] of slaps) add(n, env(filt(noise(0.09, r), 'lp', bright), 0.001, 0.012), g, w * r.range(0.94, 1.06)); return n; });
  // Same energy whatever the map, so an echo setting means the same everywhere.
  for (const c of t) { let e = 0; for (const v of c) e += v * v; gain(c, 1 / Math.sqrt(e)); }
  return t;
};
export const music: Recipes = {
  'mus.kick': (r) => finish(drive(add(env(tone(0.45, fall(170, 47, 34)), 0.001, 0.11), env(filt(noise(0.05, r), 'lp', 3200), 0.0003, 0.004), 0.5), 2)),
  'mus.snare': (r) => { const b = env(tone(0.4, fall(260, 178, 40), 'tri'), 0.0008, 0.06); add(b, env(filt(filt(noise(0.4, r), 'hp', 900), 'lp', 7800), 0.0008, 0.085), 0.9); return finish(drive(b, 1.8)); },
  'mus.rim': (r) => finish(add(ring(0.12, [[820, 1, 0.012], [1730, 0.6, 0.007]]), env(filt(noise(0.03, r), 'hp', 2500), 0.0003, 0.003), 0.5)),
  'mus.hat': (r) => finish(env(filt(noise(0.1, r), 'hp', 7200, 0.9), 0.0006, 0.018)),
  'mus.open': (r) => finish(env(filt(noise(0.4, r), 'hp', 6400, 0.9), 0.001, 0.1)),
  'mus.shaker': (r) => finish(shape(filt(noise(0.12, r), 'bp', 6200, 1), (t) => Math.sin(Math.min(1, t / 0.1) * Math.PI) ** 2)),
  'mus.tom': (r) => finish(drive(add(env(tone(0.7, fall(150, 86, 16)), 0.001, 0.17), env(filt(noise(0.2, r), 'lp', 1500), 0.0006, 0.022), 0.6), 1.8)),
  'mus.crash': (r) => finish(wide(() => add(env(filt(noise(2.4, r), 'hp', 3800), 0.001, 0.55), ring(2.4, metal(r, 2700, 9, 0.5)), 0.05))),
  'mus.bass': (r) => finish(shape(filt(add(saws(1.1, D2, r, [-4, 4]), tone(1.1, D2), 1), 'lp', (t) => 170 + 900 * Math.exp(-t * 9), 1.1), (t) => Math.min(1, t / 0.004) * (t < 0.5 ? 1 - t * 0.6 : 0.7 * Math.exp(-(t - 0.5) * 7)))),
  'mus.grit': (r) => finish(drive(shape(filt(add(saws(0.5, D2, r, [-7, 0, 7]), tone(0.5, D2, 'square'), 0.5), 'lp', (t) => 260 + 2300 * Math.exp(-t * 17), 1.6), (t) => Math.min(1, t / 0.002) * Math.exp(-t * 7)), 2.4)),
  'mus.pluck': (r) => finish(env(filt(add(saws(0.9, D4, r, [-6, 6]), tone(0.9, D4 * 2, 'tri'), 0.3), 'lp', (t) => 380 + 3400 * Math.exp(-t * 13), 1), 0.002, 0.16)),
  'mus.padLow': (r) => finish(pad(r, D3, 700), 0.7), 'mus.pad': (r) => finish(pad(r, D4, 1500), 0.7),
  'mus.lead': (r) => { const sec = 3, vib = (f: number) => (t: number) => f * (1 + 0.005 * Math.min(1, Math.max(0, t - 0.25) * 3) * Math.sin(t * 34)); const b = add(add(tone(sec, vib(D4), 'saw'), tone(sec, vib(D4 * 1.004), 'square', r.next()), 0.5), tone(sec, vib(D4 / 2), 'tri'), 0.6); return finish(shape(filt(b, 'lp', (t) => 500 + 1900 * Math.min(1, t / 0.06) * (0.5 + 0.5 * Math.exp(-t * 2)), 0.9), (t) => Math.min(1, t / 0.02) * Math.min(1, (sec - t) * 4))); },
  'mus.horn': () => finish(wide(() => horn(D4, 2.6, 1.4, 2700))),
  'mus.low': () => finish(wide(() => horn(D3, 1.6, 0.4, 1700))),
  'mus.bow': (r) => finish(shape(filt(filt(saws(0.35, D4, r, [-11, -4, 3, 9]), 'lp', 3300), 'hp', 230), (t) => Math.min(1, t / 0.012) * Math.exp(-Math.max(0, t - 0.05) * 15))),
  'mus.bell': () => finish(ring(1.8, [[D5, 1, 0.5], [D5 * 2, 0.35, 0.3], [D5 * 3.01, 0.2, 0.14], [D5 * 4.1, 0.1, 0.05]])),
  'mus.drone': (r) => finish(wide(() => shape(filt(saws(9, D2, r, [-6, 0, 7]), 'lp', (t) => 150 + 90 * Math.sin(t * 0.7), 1.2), (t) => Math.min(1, t / 1.2) * Math.min(1, (9 - t) / 1.4)))),
  'mus.rise': (r) => finish(wide(() => shape(add(filt(noise(2.2, r), 'bp', (t) => 500 + 5200 * (t / 2.2) ** 2, 1.2), grains(2.2, r, 30, [3000, 7000], [0.004, 0.01]), 0.2), (t) => (t / 2.2) ** 2))),
  'space.hall': (r) => space(r, 2.2, 0.55, 5200, []),
  'space.islands': (r) => space(r, 4, 1.05, 2600, [[0.55, 0.5], [1.1, 0.3]]),
  'space.canyon': (r) => space(r, 3, 0.5, 5200, [[0.13, 1.6], [0.27, 1.2], [0.44, 0.9], [0.7, 0.6], [1.05, 0.4]]),
  // The compound: mud walls close by, then open desert.
  'space.compound': (r) => space(r, 2.2, 0.4, 3600, [[0.05, 1.3], [0.11, 0.9], [0.62, 0.35]]),
  'space.room': (r) => space(r, 0.6, 0.11, 4200, [[0.012, 1], [0.021, 0.8]]),
  'space.snow': (r) => space(r, 2.6, 0.7, 1300, [[0.6, 0.35]]),
};
