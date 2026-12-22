/** Engines, wind and the pilot. Loops here are cut seamless by bank.ts, so they only need to be steady. */
import { add, drive, env, fall, filt, finish, gain, grains, make, metal, noise, pan, ring, shape, spread, tone, wide, type Buf } from '../dsp';
import type { Rng } from '@/core/noise';
import type { Recipes } from './types';
import { tear } from './bangs';
const L = 4.5;
/** The crackle of a real burner: slow noise with its rises sharpened into little shocks. */
export function crackle(r: Rng, sec: number): Buf {
  const n = filt(noise(sec, r), 'lp', 520, 0.8), o = make(sec);
  let p = 0;
  for (let i = 0; i < n.length; i++) { const d = (n[i] - p) * 60; p = n[i]; o[i] = n[i] * 1.4 + (d > 0 ? d * d * 0.9 : d * 0.12); }
  return drive(filt(o, 'hp', 60), 1.6);
}
/** Compressor whine: blade tones that beat slowly against each other, with a thread of air. */
function whine(r: Rng, sec: number): Buf {
  const b = make(sec);
  // Whole cycles in the finished loop, so the join is silent.
  const lock = (f: number) => Math.round(f * (sec - 0.5)) / (sec - 0.5);
  for (const [f, a] of [[1180, 1], [1187, 0.7], [1770, 0.4], [1779, 0.3], [2360, 0.38], [2950, 0.16], [3540, 0.13], [590, 0.4]]) add(b, tone(sec, lock(f * r.range(0.998, 1.002)), 'sine', r.next()), a);
  add(b, filt(noise(sec, r), 'bp', 1180, 9), 2.2); add(b, filt(noise(sec, r), 'bp', 2360, 12), 1.4);
  return b;
}
const pass = (r: Rng): [Buf, Buf] => {
  const sec = 2.4, mid = 0.8, side = r.next() < 0.5 ? 1 : -1, dop = (t: number) => 1 - 0.3 * Math.tanh((t - mid) * 7), loud = (t: number) => 1 / (1 + ((t - mid) * (t < mid ? 5.5 : 2.6)) ** 2), f = r.range(900, 1300);
  const b = shape(filt(crackle(r, sec), 'lp', (t) => 500 + 6000 * loud(t), 0.7), loud);
  add(b, shape(filt(noise(sec, r), 'bp', (t) => 1500 * dop(t), 1.2), loud), 1.2);
  add(b, shape(tone(sec, (t) => f * dop(t), 'tri'), (t) => loud(t) ** 1.5), 0.22);
  add(b, shape(filt(noise(sec, r), 'bp', (t) => 600 + 2600 * Math.min(1, t / mid) ** 2, 2.2), (t) => (t < mid ? (t / mid) ** 3 : Math.exp(-(t - mid) * 14))), 0.7);
  return pan(b, (t) => side * 0.85 * Math.tanh((t - mid) * 5));
};
export const jet: Recipes = {
  'engine.rumble': (r) => wide(() => { const n = add(filt(noise(L, r), 'lp', 95, 1.1), filt(noise(L, r), 'bp', 62, 3), 1.2); return drive(gain(n, 5), 1.1); }),
  'engine.body': (r) => wide(() => { const n = noise(L, r), b = make(L); for (const [f, q, a] of [[190, 2.2, 1.2], [340, 2.5, 1], [620, 2, 0.7], [1100, 1.4, 0.4]]) add(b, filt(n.slice(), 'bp', f, q), a); return drive(b, 1.8); }),
  'engine.whine': (r) => { const a = whine(r, L); return [a, add(gain(a.slice(), 0.75), whine(r, L), 0.4)]; },
  'engine.burner': (r) => wide(() => crackle(r, L)),
  // Four blades, 13 slaps a second, 52 in the loop. Each blade has its own slap, so you hear the turn and not a drum machine.
  'engine.rotor': (r) => {
    const beat = 1 / 13, blade = [1, 0.86, 0.95, 0.8].map((g) => gain(add(add(env(tone(0.16, fall(118, 46, 26)), 0.005, 0.03), env(filt(noise(0.16, r), 'bp', 360, 1), 0.004, 0.018), 2.6), env(filt(noise(0.16, r), 'bp', 1300, 1.2), 0.003, 0.008), 1.3), g));
    const b = make(L), pulse = (t: number) => 0.35 + 0.65 * Math.exp(-(t % beat) * 24);
    for (let i = 0; i * beat < L; i++) add(b, blade[i % 4], 1.5, i * beat);
    drive(b, 1.5);
    // Tail rotor and gearbox, on whole cycles.
    add(b, filt(add(tone(L, 94, 'saw'), tone(L, 188, 'saw'), 0.4), 'lp', 700), 0.16); add(b, add(tone(L, 1450), tone(L, 1452.5), 0.7), 0.035);
    return spread(b, wide(() => shape(filt(noise(L, r), 'bp', 620, 0.6), pulse)), 0.4);
  },
  'jet.boostEnd': (r) => finish(wide(() => shape(filt(noise(0.8, r), 'bp', fall(1300, 240, 6), 0.8), (t) => Math.min(1, t / 0.02) * Math.exp(-t * 6)))),
  'jet.brake': (r) => { const f = 13; return wide(() => shape(add(filt(noise(L, r), 'lp', 300), filt(noise(L, r), 'bp', 780, 1.2), 0.7), (t) => 0.6 + 0.4 * Math.sin(t * 6.2832 * f))); },
  'jet.cobra': (r) => finish(wide(() => shape(add(filt(noise(1.8, r), 'bp', (t) => 300 + 1500 * Math.sin(Math.min(1, t / 1.7) * Math.PI) ** 2, 0.9), filt(noise(1.8, r), 'lp', 180), 1.4), (t) => Math.sin(Math.min(1, t / 1.8) * Math.PI) * (0.7 + 0.3 * Math.sin(t * 70))))),
  'jet.creak': (r) => finish(env(filt(tear(0.55, r, r.range(260, 480)), 'lp', 2600), 0.03, 0.18)),
  'jet.breath': (r, k) => {
    // In through the mask, a valve click, out. Grunting against the G.
    const sec = 1.15, inn = shape(filt(noise(sec, r), 'bp', (t) => 900 + 900 * t, 1.6), (t) => (t < 0.34 ? Math.sin((t / 0.34) * Math.PI) : 0));
    const out = shape(filt(noise(sec, r), 'bp', 620 + k * 40, 1.3), (t) => (t > 0.48 ? Math.min(1, (t - 0.48) * 30) * Math.exp(-(t - 0.48) * 6) : 0));
    return finish(add(add(inn, out, 1.3), env(filt(noise(0.03, r), 'bp', 2400, 3), 0.0005, 0.003), 0.7, 0.4));
  },
  'jet.spawn': (r) => finish(wide(() => shape(filt(noise(1.3, r), 'bp', (t) => 260 + 1500 * t, 1), (t) => Math.sin(Math.min(1, t / 1.3) * Math.PI) ** 2))),
  'jet.gear': (r) => { const b = shape(add(filt(noise(1.6, r), 'bp', 420, 3), tone(1.6, 118, 'saw'), 0.14), (t) => (t < 1.15 ? 0.35 : 0)); add(b, ring(0.5, metal(r, 130, 7, 0.09)), 0.8, 0.02); add(b, ring(0.5, metal(r, 95, 8, 0.12)), 1, 1.15); return finish(drive(b, 1.6)); },
  'wind.air': (r) => wide(() => add(filt(noise(L, r), 'bp', 750, 0.6), filt(noise(L, r), 'bp', 2100, 0.8), 0.4)),
  'wind.ground': (r) => wide(() => add(drive(filt(noise(L, r), 'lp', 260, 0.9), 2), filt(grains(L, r, 90, [700, 2600], [0.01, 0.04]), 'lp', 2400), 0.35)),
  'deck.wind': (r) => wide(() => shape(filt(noise(6.5, r), 'bp', (t) => 480 + 170 * Math.sin(t * 1.3) + 90 * Math.sin(t * 3.1), 0.8), (t) => 0.7 + 0.3 * Math.sin(t * 1.7))),
  'jet.pass': (r) => finish(pass(r)),
  'ground.spool': (r) => {
    // Six seconds from still to idle: starter whirr, light-off, two tones climbing.
    const sec = 6, up = (t: number) => 0.12 + 0.88 * (1 - Math.exp(-t * 0.7)), b = make(sec);
    for (const [f, a] of [[1180, 0.5], [1190, 0.35], [2370, 0.16]]) add(b, shape(tone(sec, (t) => f * up(t)), (t) => Math.min(1, t * 0.8)), a);
    add(b, shape(filt(noise(sec, r), 'lp', (t) => 160 + 900 * up(t)), (t) => Math.min(1, (t / 3.2) ** 2)), 1.2);
    add(b, env(filt(noise(1.2, r), 'lp', 260), 0.03, 0.3), 2.4, 1.7);
    return finish(spread(shape(b, (t) => Math.min(1, (sec - t) * 1.2)), wide(() => shape(filt(noise(sec, r), 'bp', (t) => 500 + 800 * up(t), 0.8), (t) => 0.4 * Math.min(1, t / 3) * Math.min(1, (sec - t) * 1.2)))));
  },
  'deck.catapult': (r) => {
    const sec = 3, b = make(sec);
    add(b, ring(1, metal(r, 74, 10, 0.2)), 1); add(b, env(tone(1.6, fall(70, 30, 5)), 0.002, 0.4), 1.4);
    const steam = wide(() => shape(filt(noise(sec, r), 'bp', (t) => 700 + 1700 * Math.min(1, t / 1.6), 0.6), (t) => Math.min(1, t / 0.08) * (t < 1.7 ? 0.7 + 0.3 * t : 1.2 * Math.exp(-(t - 1.7) * 4))));
    add(b, shape(crackle(r, sec), (t) => Math.min(1, t / 0.3) * Math.exp(-Math.max(0, t - 1.6) * 2)), 0.6);
    add(b, ring(1.2, metal(r, 58, 11, 0.24)), 1.1, 1.68);
    return finish(spread(drive(b, 1.8), steam, 0.7), 0.95);
  },
  'deck.hook': (r) => {
    const sec = 2.6, b = ring(sec, metal(r, 88, 12, 0.35));
    add(b, env(tone(1, fall(80, 36, 9)), 0.002, 0.2), 1.6);
    add(b, shape(filt(tone(sec, (t) => 230 - 60 * t, 'saw'), 'bp', (t) => 900 - 240 * t, 3), (t) => Math.min(1, t / 0.05) * Math.exp(-t * 1.5)), 0.8);
    return finish(spread(drive(b, 1.7), wide(() => add(shape(filt(noise(sec, r), 'bp', 2400, 1.6), (t) => Math.exp(-t * 2)), tear(sec, r, 300), 0.12)), 0.5), 0.95);
  },
  'deck.bolter': (r) => finish(spread(env(tear(1.3, r, 420), 0.004, 0.25), wide(() => env(grains(1.3, r, 160, [2500, 7500], [0.002, 0.008], 3), 0.004, 0.35)), 1)),
  'deck.net': (r) => { const b = env(tear(2.4, r, 130), 0.04, 0.8); add(b, env(tone(1.5, fall(75, 34, 5)), 0.003, 0.35), 1.6); return finish(spread(b, wide(() => { const n = make(2.4); for (let i = 0; i < 12; i++) add(n, ring(0.5, metal(r, r.range(180, 420), 4, 0.09)), 0.3, r.next() * 1.1); return n; }), 0.7)); },
};
