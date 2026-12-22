/** Menus, trials, hangar and medals: real switches, each with a soft note of D minor behind it. */
import { add, drive, env, fall, filt, finish, grains, make, metal, noise, pan, ring, shape, spread, sweep, tone, wide, type Buf } from '../dsp';
import type { Rng } from '@/core/noise';
import type { Recipes } from './types';
const D = 293.66;
export const hz = (semi: number) => D * 2 ** (semi / 12);
const N = [0, 3, 5, 7, 10, 12];
/** Spring, contact, housing. size 0 tiny .. 1 a big guarded switch. */
function click(r: Rng, size: number, sec = 0.25): Buf {
  const b = ring(sec, metal(r, 1900 - size * 1250, 6, 0.008 + size * 0.022));
  add(b, env(filt(noise(0.03, r), 'bp', 4200 - size * 2300, 0.9), 0.0002, 0.0022 + size * 0.003), 1.4);
  add(b, env(tone(0.12, fall(420 - size * 240, 150 - size * 70, 40)), 0.0004, 0.008 + size * 0.026), size * 1.5);
  return drive(b, 1.8);
}
const twoStep = (r: Rng, size: number, gap: number, sec = 0.3) => add(click(r, size * 0.6, sec), click(r, size, sec), 1, gap);
export const soft = (f: number, sec: number, d: number): Buf => add(env(tone(sec, f, 'tri'), 0.004, d), env(tone(sec, f * 2), 0.003, d * 0.5), 0.25);
const bell = (f: number, sec: number, d: number): Buf => ring(sec, [[f, 1, d], [f * 2, 0.45, d * 0.6], [f * 3.01, 0.22, d * 0.3], [f * 4.2, 0.12, d * 0.12]]);
/** Brass-like swell for medals and endings. */
export function horn(f: number, sec: number, hold: number, bright: number): Buf {
  const b = add(add(tone(sec, f * 0.997, 'saw'), tone(sec, f * 1.003, 'saw', 0.4)), tone(sec, f / 2, 'saw', 0.2), 0.5);
  filt(b, 'lp', (t) => 260 + bright * Math.min(1, t / 0.07) * Math.exp(-t * 1.1), 0.8);
  return shape(b, (t) => Math.min(1, t / 0.03) * (t < hold ? 1 : Math.exp(-(t - hold) * 3.2)));
}
function chord(sec: number, notes: number[], o: { bright?: number; bells?: boolean; hold?: number; roll?: number }): [Buf, Buf] {
  const out: [Buf, Buf] = [make(sec), make(sec)];
  notes.forEach((n, i) => { const p = pan(horn(hz(n), sec, o.hold ?? 0.5, o.bright ?? 2600), ((i % 3) - 1) * 0.5); add(out[0], p[0], 0.4, i * (o.roll ?? 0)); add(out[1], p[1], 0.4, i * (o.roll ?? 0)); if (o.bells) { const q = pan(bell(hz(n + 12), sec, 0.6), ((i % 3) - 1) * -0.6); add(out[0], q[0], 0.3, i * 0.05); add(out[1], q[1], 0.3, i * 0.05); } });
  return out;
}
const join = (sec: number, ...parts: [[Buf, Buf], number, number?][]): [Buf, Buf] => { const o: [Buf, Buf] = [make(sec), make(sec)]; for (const [p, at, g] of parts) { add(o[0], p[0], g ?? 1, at); add(o[1], p[1], g ?? 1, at); } return o; };
const drum = (r: Rng, sec: number, f = 78): Buf => drive(add(env(tone(sec, fall(f * 1.7, f * 0.55, 14)), 0.001, 0.22), env(filt(noise(sec, r), 'lp', 900), 0.001, 0.05), 0.7), 2);
const boot = (r: Rng, body: number, grit: [number, number], many: number, sec = 0.32) => { const b = make(sec); for (const [at, g] of [[0, 1], [0.085, 0.65]]) { add(b, env(tone(0.15, fall(body * 1.8, body, 40)), 0.001, 0.022), g, at); add(b, grains(0.12, r, many, grit, [0.002, 0.008]), 0.5 * g, at); } return b; };
const latch = (r: Rng, f: number, d: number) => drive(ring(0.7, metal(r, f, 9, d)), 1.7);

export const ui: Recipes = {
  'menu.move': (r) => finish(add(click(r, 0.05, 0.2), soft(D * 2, 0.2, 0.045), 0.3)),
  'menu.pick': (r, k) => finish(add(twoStep(r, 0.55, 0.028, 0.5), soft(hz(N[k % 4]), 0.5, 0.13), 0.45)),
  'menu.back': (r, k) => finish(add(twoStep(r, 0.75, 0.034, 0.45), soft(hz(N[k % 4] - 12), 0.45, 0.12), 0.55)),
  'menu.denied': (r) => { const k = () => add(env(tone(0.16, fall(170, 92, 30)), 0.001, 0.035), env(filt(noise(0.05, r), 'lp', 700), 0.0005, 0.01), 0.8); const b = make(0.36); add(b, k()); add(b, k(), 0.85, 0.12); return finish(b); },
  'menu.tab': (r, k) => { const b = click(r, 0.3, 0.32); add(b, click(r, 0.15, 0.2), 0.5, 0.04); return finish(add(b, soft(hz(N[k] + 0), 0.32, 0.08), 0.4)); },
  'menu.slide': (r) => finish(add(click(r, 0.02, 0.12), soft(D, 0.12, 0.03), 0.35)),
  'menu.on': (r) => finish(add(add(twoStep(r, 0.4, 0.02, 0.4), soft(hz(5), 0.4, 0.05), 0.4), soft(hz(12), 0.3, 0.09), 0.45, 0.05)),
  'menu.off': (r) => finish(add(add(twoStep(r, 0.45, 0.02, 0.4), soft(hz(5), 0.4, 0.05), 0.4), soft(hz(0), 0.3, 0.09), 0.45, 0.05)),
  // "Press anything": the master switch, and the jet waking up behind it.
  'menu.wake': (r) => { const sec = 1.8, b = make(sec); add(b, latch(r, 190, 0.09), 1); add(b, drum(r, 0.9, 74), 1.1, 0.012); add(b, latch(r, 330, 0.05), 0.5, 0.09); return finish(join(sec, [spread(b, wide(() => shape(filt(noise(sec, r), 'bp', sweep(240, 1500, 1.2), 1.4), (t) => 0.12 * Math.sin(Math.min(1, t / 1.8) * Math.PI)))), 0], [chord(sec, [0, 7, 12], { bright: 900, hold: 0.5 }), 0.08, 0.35])); },
  'menu.pause': (r) => finish(add(add(twoStep(r, 0.8, 0.03, 0.6), soft(hz(7), 0.6, 0.12), 0.4), soft(hz(0), 0.5, 0.2), 0.5, 0.09)),
  'menu.resume': (r) => finish(add(add(twoStep(r, 0.6, 0.03, 0.6), soft(hz(0), 0.6, 0.1), 0.4), soft(hz(7), 0.5, 0.2), 0.5, 0.09)),

  'hangar.jet': (r) => { const sec = 1.8, b = make(sec); add(b, latch(r, 92, 0.22), 1, 0.3); add(b, drum(r, 0.8, 62), 1.2, 0.3); return finish(spread(b, wide(() => { const n = shape(filt(noise(sec, r), 'bp', sweep(1500, 300, 0.35), 1), (t) => (t < 0.33 ? (t / 0.33) ** 2 * 0.8 : 0)); for (let i = 0; i < 9; i++) add(n, ring(0.25, metal(r, r.range(1300, 2800), 4, 0.03)), 0.16 * Math.exp(-i * 0.22), 0.42 + i * r.range(0.07, 0.11)); return n; }))); },
  'hangar.skin': (r) => finish(wide(() => shape(filt(noise(0.62, r), 'bp', 5200, 0.9), (t) => Math.min(1, t / 0.02) * (t < 0.42 ? 0.8 + 0.2 * Math.sin(t * 60) : Math.exp(-(t - 0.42) * 30))))),
  'hangar.weapon': (r) => { const b = make(0.85); for (let i = 0; i < 4; i++) add(b, click(r, 0.25, 0.1), 0.45, i * 0.055); add(b, latch(r, r.range(240, 300), 0.07), 1, 0.27); add(b, drum(r, 0.4, 95), 0.5, 0.27); return finish(b); },
  'hangar.locked': (r) => { const b = make(0.5); add(b, latch(r, 520, 0.03), 0.7); add(b, latch(r, 470, 0.03), 0.6, 0.1); add(b, env(tone(0.2, 98, 'tri'), 0.002, 0.05), 0.9, 0.1); return finish(b); },
  'bind.done': (r) => finish(add(add(latch(r, 760, 0.03), soft(hz(7), 0.6, 0.08), 0.5), soft(hz(12), 0.5, 0.16), 0.6, 0.06)),
  'bind.clash': (r) => { const b = make(0.5), k = () => add(click(r, 0.8, 0.2), soft(hz(-5), 0.2, 0.06), 0.8); add(b, k()); add(b, k(), 1, 0.15); return finish(b); },
  'bind.swapped': (r) => { const b = make(0.5); add(b, latch(r, 700, 0.02), 0.8); add(b, soft(hz(5), 0.3, 0.07), 0.4); add(b, latch(r, 860, 0.02), 0.9, 0.09); add(b, soft(hz(10), 0.3, 0.1), 0.5, 0.09); return finish(b); },
  'lobby.join': (r) => { const b = make(1); add(b, env(filt(noise(0.09, r), 'bp', 1500, 1), 0.0005, 0.02), 1); add(b, soft(hz(0), 0.7, 0.12), 0.5, 0.08); add(b, bell(hz(7), 0.8, 0.22), 0.5, 0.17); return finish(b); },
  'lobby.ready': (r) => { const b = make(0.9); add(b, latch(r, 340, 0.05)); add(b, latch(r, 450, 0.05), 0.9, 0.11); add(b, soft(hz(12), 0.7, 0.2), 0.45, 0.12); return finish(b); },
  'lobby.start': (r) => finish(join(2.6, [spread(add(drum(r, 1.6, 58), latch(r, 82, 0.3), 0.4), wide(() => env(filt(noise(1.6, r), 'lp', 700), 0.004, 0.4)), 0.6), 0], [chord(2.6, [-24, -12, -5, 0], { bright: 1700, hold: 0.7 }), 0.02, 0.8]), 0.95),

  'trial.beep': () => finish(add(shape(tone(0.24, hz(0) * 2, 'tri'), (t) => Math.min(1, t * 300) * (t < 0.11 ? 1 : Math.exp(-(t - 0.11) * 40))), shape(tone(0.24, hz(0), 'square'), (t) => 0.16 * Math.exp(-t * 20)))),
  'trial.go': (r) => finish(join(1.7, [spread(drum(r, 1.2, 66), wide(() => env(filt(noise(1.2, r), 'bp', 1400, 0.6), 0.003, 0.18)), 0.5), 0], [chord(1.7, [-12, 0, 7, 12], { bright: 3200, hold: 0.4 }), 0, 0.9])),
  // At D; the listener climbs the scale, one step a gate.
  'trial.gate': (r) => finish(spread(add(bell(D, 1.2, 0.34), soft(D * 2, 1.2, 0.1), 0.35), wide(() => shape(filt(noise(1.2, r), 'bp', sweep(900, 3200, 0.16), 1.2), (t) => 0.3 * Math.min(1, t / 0.04) * Math.exp(-t * 14))))),
  'trial.miss': (r) => { const b = drum(r, 0.7, 70); add(b, env(tone(0.7, fall(hz(-12), hz(-15), 5), 'tri'), 0.004, 0.18), 0.9); add(b, env(tone(0.7, fall(hz(-11), hz(-14.3), 5), 'tri'), 0.004, 0.16), 0.7); return finish(b); },
  'trial.false': () => { const b = make(0.7); for (const t of [0, 0.2]) add(b, shape(filt(add(tone(0.17, hz(-12), 'square'), tone(0.17, hz(-11), 'square')), 'lp', 1300), (x) => Math.min(1, x * 200) * (x < 0.13 ? 1 : Math.exp(-(x - 0.13) * 120))), 1, t); return finish(b); },
  'trial.finish': (r) => finish(join(2.8, [chord(1, [-2, 5, 10], { bright: 2400, hold: 0.1 }), 0], [chord(2.6, [-12, 0, 7, 12, 14], { bright: 3300, hold: 0.8, bells: true }), 0.17], [spread(drum(r, 1, 62), wide(() => env(filt(noise(1.2, r), 'hp', 3000), 0.002, 0.35)), 0.35), 0.17, 0.8])),
  'trial.fail': (r) => finish(join(1.8, [chord(1.8, [-17, -5, 0, 1], { bright: 700, hold: 0.4 }), 0], [spread(drum(r, 0.9, 55), wide(() => make(0.1))), 0, 0.9])),
  // Tape running backwards into a click.
  'trial.restart': (r) => { const b = shape(add(filt(noise(0.5, r), 'bp', sweep(500, 4200, 0.36), 2.5), tone(0.5, sweep(180, 1100, 0.36), 'tri'), 0.35), (t) => (t < 0.36 ? (t / 0.36) ** 2 : 0)); return finish(add(b, twoStep(r, 0.5, 0.02, 0.12), 1, 0.36)); },
  'trial.gust': (r) => finish(wide(() => { const f = r.range(3, 5); return shape(filt(noise(2.2, r), 'bp', (t) => 350 + 1100 * Math.sin(Math.min(1, t / 2.2) * Math.PI) ** 2 + 90 * Math.sin(t * f * 6), 1.3), (t) => Math.sin(Math.min(1, t / 2.2) * Math.PI) ** 1.5 * (0.8 + 0.2 * Math.sin(t * f * 5))); })),
  'trial.alarm': () => { const b = make(0.5); for (const [t, f] of [[0, 988], [0.16, 784]]) add(b, shape(filt(tone(0.15, f, 'square'), 'lp', 3400), (x) => Math.min(1, x * 300) * (x < 0.12 ? 1 : Math.exp(-(x - 0.12) * 160))), 1, t); return finish(b); },
  'trial.avalanche': (r) => wide(() => add(add(drive(filt(noise(6.5, r), 'lp', (t) => 170 + 40 * Math.sin(t * 2.3)), 4), grains(6.5, r, 90, [120, 900], [0.01, 0.05]), 0.7), filt(noise(6.5, r), 'bp', 2400, 0.6), 0.18)),
  'trial.lap': () => { const b = make(1.5); [0, 7, 12, 15].forEach((n, i) => add(b, bell(hz(n), 1.1, 0.3), 0.8, i * 0.085)); return finish(b); },
  'trial.ahead': () => finish(add(add(make(0.6), soft(hz(7), 0.4, 0.09)), soft(hz(12), 0.4, 0.16), 1, 0.08)),
  'trial.behind': () => finish(add(add(make(0.6), soft(hz(3), 0.4, 0.09)), soft(hz(-2), 0.4, 0.16), 1, 0.08)),
  'medal.bronze': (r) => finish(join(1.6, [chord(1.6, [0, 7], { bright: 1400, hold: 0.3 }), 0], [spread(latch(r, 420, 0.1), wide(() => make(0.1))), 0, 0.5])),
  'medal.silver': (r) => finish(join(2, [chord(1.8, [-2, 5, 10], { bright: 1700, hold: 0.12 }), 0], [chord(1.8, [0, 7, 12], { bright: 2000, hold: 0.4, bells: true }), 0.2], [spread(latch(r, 480, 0.12), wide(() => make(0.1))), 0.2, 0.4])),
  'medal.gold': (r) => finish(join(2.8, [chord(1, [-4, 0, 8], { bright: 2000, hold: 0.12 }), 0], [chord(1, [-2, 2, 10], { bright: 2300, hold: 0.12 }), 0.2], [chord(2.4, [0, 4, 7, 12], { bright: 2900, hold: 0.7, bells: true }), 0.4], [spread(drum(r, 0.9), wide(() => make(0.1))), 0.4, 0.7])),
  'medal.purple': (r) => finish(join(4, [chord(1, [-4, 0, 8], { bright: 2300, hold: 0.12 }), 0], [chord(1, [-2, 2, 10], { bright: 2600, hold: 0.12 }), 0.2], [chord(1, [1, 5, 13], { bright: 2800, hold: 0.12 }), 0.4], [chord(3.2, [-12, 0, 4, 7, 12, 16], { bright: 3600, hold: 1.2, bells: true }), 0.6], [spread(drum(r, 1.2, 60), wide(() => env(filt(noise(1.2, r), 'hp', 3000), 0.002, 0.45)), 0.35), 0.6, 0.9])),
  'unlock': (r) => finish(join(3, [spread(latch(r, 70, 0.4), wide(() => shape(filt(noise(2.4, r), 'lp', sweep(180, 700, 1.6), 1.2), (t) => 0.7 * Math.sin(Math.min(1, t / 2.2) * Math.PI) ** 2))), 0], [spread(drum(r, 1, 55), wide(() => make(0.1))), 1.35, 0.9], [chord(1.6, [0, 7, 12, 14], { bright: 2200, hold: 0.4, bells: true }), 1.35, 0.8])),
  // B flat, C, then home to D major. Losing plays the same road, softer, and stops short of home.
  'win': (r) => finish(join(5, [chord(1.4, [-16, -4, 0, 8], { bright: 2600, hold: 0.45 }), 0], [chord(1.4, [-14, -2, 2, 10], { bright: 2900, hold: 0.45 }), 0.52], [chord(3.9, [-12, 0, 4, 7, 12, 16], { bright: 3600, hold: 1.7, bells: true }), 1.04], [spread(drum(r, 1.2, 60), wide(() => env(filt(noise(1.6, r), 'hp', 2600), 0.002, 0.5)), 0.4), 1.04, 0.9])),
  'lose': () => finish(join(4.6, [chord(1.4, [-16, -4, 0, 8], { bright: 800, hold: 0.45 }), 0], [chord(1.4, [-14, -2, 2, 10], { bright: 800, hold: 0.45 }), 0.6], [chord(3.4, [-19, -7, 0, 2, 5], { bright: 700, hold: 1.1 }), 1.2])),

  'ground.boot.concrete': (r) => finish(boot(r, r.range(85, 110), [1200, 4200], 500)),
  'ground.boot.snow': (r) => finish(shape(add(grains(0.36, r, 700, [900, 3400], [0.002, 0.007]), filt(noise(0.36, r), 'lp', 420), 0.6), (t) => Math.sin(Math.min(1, t / 0.3) * Math.PI) ** 0.7 * (t < 0.3 ? 1 : 0))),
  'ground.boot.steel': (r) => { const b = boot(r, r.range(110, 140), [1800, 5200], 260, 0.7); return finish(add(b, ring(0.7, metal(r, r.range(150, 190), 8, 0.11)), 0.4)); },
  'ground.ladder': (r) => finish(add(ring(0.6, metal(r, r.range(270, 350), 7, 0.09)), boot(r, 130, [1500, 4500], 200), 0.8)),
  'ground.harness': (r) => { const b = make(0.7); add(b, shape(filt(noise(0.3, r), 'bp', 1500, 1), (t) => 0.4 * Math.sin((t / 0.3) * Math.PI))); add(b, latch(r, 620, 0.025), 1, 0.27); add(b, latch(r, 820, 0.02), 0.7, 0.33); return finish(b); },
  'ground.canopy': (r) => { const sec = 2.6, b = shape(add(filt(noise(sec, r), 'bp', 380, 2.5), tone(sec, (t) => 96 + 22 * t, 'saw'), 0.12), (t) => (t < 1.7 ? 0.4 : 0)); add(b, latch(r, 105, 0.13), 1.1, 1.72); add(b, drum(r, 0.6, 60), 1, 1.72); add(b, shape(filt(noise(0.8, r), 'hp', 1500), (t) => 0.5 * Math.exp(-t * 7)), 1, 1.82); return finish(b); },
  'ground.switch': (r) => finish(twoStep(r, r.range(0.25, 0.5), r.range(0.018, 0.03))),
  'ground.engine': (r) => wide(() => { const b = filt(noise(4.5, r), 'bp', 420, 1.2); for (const f of [1180, 1188, 2364]) add(b, tone(4.5, f, 'sine', r.next()), f > 2000 ? 0.05 : 0.14); return add(b, filt(noise(4.5, r), 'lp', 120), 1.4); }),
  'ground.light': (r) => { const sec = 1.6, b = env(filt(noise(sec, r), 'lp', fall(900, 160, 3)), 0.05, 0.36); add(b, env(tone(sec, fall(92, 40, 5)), 0.01, 0.25), 0.7); return finish(spread(drive(b, 2), wide(() => env(filt(noise(sec, r), 'bp', 600, 0.8), 0.08, 0.4)), 0.6)); },
  'ground.crew': (r) => wide(() => { const b = make(6.5); add(b, filt(noise(6.5, r), 'lp', 240), 0.5); for (let i = 0; i < 7; i++) add(b, ring(0.5, metal(r, r.range(300, 1100), 6, 0.07)), r.range(0.05, 0.2), r.next() * 5.4 + 0.5); return filt(b, 'lp', 1800); }),
  'ground.trolley': (r) => finish(wide(() => shape(add(grains(2.2, r, 38, [240, 1100], [0.01, 0.03]), filt(noise(2.2, r), 'lp', 160), 1), (t) => Math.sin(Math.min(1, t / 2.2) * Math.PI)))),
  'ground.arm': (r) => { const b = latch(r, r.range(150, 190), 0.1); add(b, latch(r, 390, 0.04), 0.7, 0.13); add(b, drum(r, 0.4, 80), 0.6); return finish(b); },
};
