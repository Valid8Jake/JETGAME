/** Guns, missiles, bombs and what the cockpit says about them. */
import { add, drive, env, fall, filt, finish, gain, grains, make, metal, noise, ring, shape, spread, sweep, tone, wide, type Buf } from '../dsp';
import type { Rng } from '@/core/noise';
import type { Recipes } from './types';
export const clunk = (r: Rng, f: number, d = 0.05) => { const b = ring(0.4, metal(r, f, 7, d)); add(b, env(filt(noise(0.05, r), 'bp', 1900, 1), 0.0003, 0.006), 0.8); return drive(b, 2); };
/** The gun: rounds too close together to count, so it tears. */
export function burr(r: Rng, sec: number, rate: number): Buf {
  const b = make(sec);
  const shots = Array.from({ length: 6 }, () => { const s = env(filt(noise(0.05, r), 'lp', r.range(2600, 4200)), 0.0003, 0.007); add(s, env(tone(0.05, fall(330, 95, 80)), 0.0003, 0.012), 1.2); return s; });
  for (let t = 0; t < sec; t += 1 / rate) add(b, shots[r.int(6)], r.range(0.75, 1), t + r.next() * 0.0011);
  add(b, filt(noise(sec, r), 'bp', 480, 0.9), 0.35);
  return drive(b, 2.8);
}
/** Motor lights and it is gone: a slap, then a rush that falls in pitch and drifts away. */
function whoosh(r: Rng, sec: number, o: { delay?: number; low?: number; high?: number; stay?: number; rail?: number; weight?: number }): [Buf, Buf] {
  const { delay = 0.05, low = 260, high = 3400, stay = 0.35, rail = 420, weight = 0.6 } = o;
  const mid = make(sec);
  if (rail) add(mid, clunk(r, rail), 0.7);
  add(mid, env(filt(noise(0.2, r), 'hp', 700), 0.0005, 0.02), 1.1, delay);
  add(mid, env(tone(0.7, fall(120, 46, 9)), 0.002, 0.14), weight * 1.5, delay);
  const rush = () => { const n = filt(noise(sec, r), 'lp', (t) => low + (high - low) * Math.exp(-Math.max(0, t - delay) / stay), 1.1); return shape(add(n, filt(n.slice(), 'bp', 900, 1), 0.5), (t) => (t < delay ? 0 : Math.min(1, (t - delay) / 0.012) * (0.25 * Math.exp(-(t - delay) * 1.4) + Math.exp(-(t - delay) / stay)) * (1 + 0.2 * Math.sin(t * 88)))); };
  return spread(drive(mid, 1.6), [drive(rush(), 2.4), drive(rush(), 2.4)], 0.8);
}
const release = (r: Rng, heavy: number): Buf => { const b = clunk(r, 210 - heavy * 90, 0.06 + heavy * 0.06); add(b, clunk(r, 330 - heavy * 120), 0.7, 0.07); return b; };

export const weapons: Recipes = {
  'gun.fire': (r) => { const a = burr(r, 2.5, 98); return [a, add(gain(a.slice(), 0.8), burr(r, 2.5, 98), 0.35)]; },
  'gun.far': (r) => filt(burr(r, 2.5, 98), 'lp', 1500),
  'gun.burst': (r) => finish(shape(burr(r, 0.6, 98), (t) => (t < 0.42 ? 1 : Math.exp(-(t - 0.42) * 26)))),
  'gun.start': (r) => finish(shape(add(tone(0.18, sweep(180, 900, 0.14), 'saw'), filt(noise(0.18, r), 'bp', sweep(500, 2600, 0.14), 2), 1), (t) => t / 0.14 * Math.exp(-Math.max(0, t - 0.12) * 60))),
  // The rotor winds down and the last shot rolls away.
  'gun.stop': (r) => { const sec = 0.9, b = shape(add(tone(sec, sweep(780, 150, 0.6), 'saw'), filt(noise(sec, r), 'bp', sweep(2200, 400, 0.6), 3), 1.4), (t) => 0.3 * Math.exp(-t * 5)); add(b, env(filt(noise(sec, r), 'lp', fall(2600, 240, 9)), 0.001, 0.13), 1.3); return finish(b); },
  'gun.empty': (r) => { const b = clunk(r, r.range(900, 1100), 0.012); return finish(add(b, clunk(r, 700, 0.01), 0.6, 0.045)); },
  'gun.cases': (r) => finish(wide(() => { const b = make(1.1); for (let i = 0; i < 7; i++) add(b, ring(0.3, metal(r, r.range(2300, 4300), 4, 0.05)), r.range(0.3, 1), r.next() * 0.7); return b; })),
  'gun.ricochet': (r) => { const f = r.range(1700, 3100); return finish(env(add(tone(0.5, fall(f * 1.6, f * 0.55, 7)), filt(noise(0.5, r), 'bp', fall(f * 1.6, f * 0.55, 7), 8), 1), 0.0008, 0.1)); },
  // Tuned to D so a burst of hits climbing the scale stays musical.
  'hit.tick': (r) => { const b = ring(0.14, [[1174.7, 1, 0.022], [2349.3, 0.5, 0.012], [3950, 0.5, 0.006]]); add(b, env(filt(noise(0.03, r), 'hp', 2600), 0.0002, 0.003), 0.9); add(b, env(tone(0.08, fall(320, 150, 50)), 0.0004, 0.014), 0.9); return finish(drive(b, 2)); },
  'hit.me': (r) => { const b = ring(0.9, metal(r, r.range(130, 210), 10, 0.13)); add(b, env(tone(0.7, fall(130, 48, 14)), 0.001, 0.1), 1.4); add(b, env(filt(noise(0.2, r), 'bp', 1800, 0.8), 0.0004, 0.02), 1.2); return finish(spread(drive(b, 2.4), wide(() => env(grains(0.9, r, 50, [1200, 5000], [0.004, 0.02]), 0.01, 0.2)), 0.4)); },

  'fire.heat': (r) => finish(whoosh(r, 1.5, { rail: 620, high: 5200, stay: 0.22, weight: 0.4 })),
  'fire.radar': (r) => finish(whoosh(r, 1.9, { rail: 430, delay: 0.16, high: 3800, stay: 0.34, weight: 0.7 })),
  'fire.long': (r) => finish(whoosh(r, 2.6, { rail: 300, delay: 0.3, high: 3000, stay: 0.6, weight: 1 })),
  'fire.tank': (r) => finish(whoosh(r, 1.8, { rail: 520, delay: 0.1, high: 2600, stay: 0.4, weight: 0.7 })),
  'fire.antirad': (r) => finish(whoosh(r, 2, { rail: 470, delay: 0.12, high: 6200, stay: 0.32, weight: 0.8 })),
  'fire.cruise': (r) => finish(spread(add(gain(release(r, 0.6), 0.5), shape(add(tone(2.6, (t) => 240 + 500 * (1 - Math.exp(-t * 2)), 'saw'), noise(2.6, r), 0.5), (t) => (t < 0.35 ? 0 : 0.1 * Math.exp(-(t - 0.35) * 1.2)))), whoosh(r, 2.6, { rail: 0, delay: 0.4, high: 1800, stay: 0.8, weight: 0.5 }), 0.9)),
  'fire.rocket': (r) => finish(whoosh(r, 0.8, { rail: 0, delay: 0.002, high: 4600, stay: 0.12, weight: 0.5 })),
  'fire.swarm': (r) => { const o: [Buf, Buf] = [make(1.6), make(1.6)]; for (let i = 0; i < 7; i++) { const w = whoosh(r, 0.6, { rail: 900, delay: 0.004, high: r.range(3600, 6400), stay: 0.09, weight: 0.25 }), k = r.range(0.35, 1); add(o[0], w[0], k, i * 0.085); add(o[1], w[1], 1.35 - k, i * 0.085); } return finish(o); },
  'fire.laser': (r) => { const sec = 1.4, b = make(sec); add(b, release(r, 0.3), 0.5); return finish(spread(b, wide(() => shape(filt(noise(sec, r), 'bp', fall(1500, 420, 2.4), 2), (t) => 0.5 * Math.min(1, t / 0.15) * Math.exp(-t * 2.4))))); },
  'fire.bunker': (r) => { const sec = 1.8, b = make(sec); add(b, release(r, 1)); add(b, env(tone(0.8, fall(88, 38, 8)), 0.002, 0.16), 1.2, 0.07); add(b, env(filt(noise(1, r), 'lp', 300), 0.03, 0.25), 0.9, 0.09); return finish(drive(b, 1.6)); },
  'fire.sam': (r) => finish(whoosh(r, 2.4, { rail: 0, delay: 0.01, high: 2600, stay: 0.7, weight: 1.1 })),
  'missile.pass': (r) => { const sec = 1.1, m = 0.4, dop = (t: number) => 1 - 0.38 * Math.tanh((t - m) * 13), a = (t: number) => 1 / (1 + ((t - m) * 11) ** 2); return finish(wide(() => shape(add(filt(noise(sec, r), 'bp', (t) => 2300 * dop(t), 1.5), filt(noise(sec, r), 'lp', 500), 0.8), a))); },
  'flare': (r) => finish(wide(() => { const b = make(1.3); for (let i = 0; i < 4; i++) { const at = i * 0.1 + r.next() * 0.02; add(b, env(tone(0.2, fall(420, 120, 40)), 0.0006, 0.03), 0.9, at); add(b, shape(filt(noise(0.8, r), 'hp', 1700), (t) => 0.3 * Math.min(1, t / 0.02) * Math.exp(-t * 6)), 1, at); } return b; })),
  'weapon.swap': (r) => { const b = clunk(r, 780, 0.016); return finish(add(b, clunk(r, 520, 0.03), 1, 0.055)); },
  // Whole cycles in two seconds, so these loop without a join.
  'lase': () => shape(tone(2.5, 1760), (t) => 0.5 + 0.5 * Math.sin(t * 6.2832 * 14)),
  'warn.lock': (r) => { const b = tone(2.5, 196, 'saw'); shape(b, (t) => 0.55 + 0.45 * Math.sign(Math.sin(t * 6.2832 * 24))); add(b, noise(2.5, r), 0.16); return filt(b, 'bp', 760, 1.3); },
  'warn.locked': () => add(tone(2.5, 880, 'tri'), tone(2.5, 1760), 0.35),
  'warn.sample': () => { const b = make(0.7); for (const t of [0, 0.13, 0.26]) add(b, tone(0.07, 880, 'tri'), 0.8, t); return finish(add(b, tone(0.28, 1174.7, 'tri'), 1, 0.39)); },
  'warn.missile': () => { const b = shape(add(tone(0.12, 1318.5, 'square'), tone(0.12, 1976, 'square'), 0.45), (t) => (t < 0.085 ? 1 : Math.exp(-(t - 0.085) * 220))); return finish(filt(b, 'lp', 5200)); },
  'warn.low': () => finish(filt(add(shape(tone(0.62, (t) => 420 + 900 * ((t % 0.31) / 0.31) ** 1.5, 'square'), (t) => ((t % 0.31) < 0.25 ? 1 : 0)), make(0.62)), 'lp', 3000)),
  'warn.boost': () => { const b = make(0.5); for (let i = 0; i < 3; i++) add(b, env(tone(0.2, [587.3, 440, 293.7][i], 'tri'), 0.004, 0.07), 1, i * 0.1); return finish(b); },
  'warn.hull': () => { const b = make(0.6); for (const t of [0, 0.2]) add(b, shape(filt(tone(0.15, 311, 'saw'), 'lp', 1500), (x) => Math.min(1, x * 200) * (x < 0.12 ? 1 : Math.exp(-(x - 0.12) * 150))), 1, t); return finish(b); },
  'warn.seen': () => { const b = make(0.7); for (const t of [0, 0.16, 0.32]) add(b, env(add(tone(0.14, 740, 'square'), tone(0.14, 698, 'square'), 0.8), 0.002, 0.05), 1, t); return finish(filt(b, 'lp', 2600)); },
  'radio.click': (r) => finish(filt(add(env(noise(0.09, r), 0.0005, 0.018), env(tone(0.09, 1150, 'square'), 0.0005, 0.012), 0.4), 'bp', 1500, 1)),
  // Squelch opens, a breath of static under the words, squelch shuts. The voice is the text on screen.
  'radio.line': (r) => { const sec = 1.7, b = shape(filt(noise(sec, r), 'bp', 1700, 0.9), (t) => (t < 0.03 ? 1.4 : t > sec - 0.12 ? 1.2 : 0.1 + 0.05 * Math.sin(t * 31) * Math.sin(t * 12.7))); add(b, env(tone(0.1, 1060, 'square'), 0.001, 0.02), 0.5); add(b, env(tone(0.09, 720, 'square'), 0.001, 0.02), 0.4, sec - 0.1); return finish(filt(filt(drive(b, 2), 'hp', 420), 'lp', 3300)); },
};
