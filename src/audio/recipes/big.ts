/**
 * The extra layers under the big moments. Each moment is a build-up, a hit, low end, debris and a tail;
 * the hits are in bangs.ts and weapons.ts, and listen.ts and engines.ts put the layers in order.
 */
import { add, drive, env, fall, filt, finish, gain, grains, lean, make, metal, noise, ring, shape, spread, sweep, tone, wide, type Buf } from '../dsp';
import type { Rng } from '@/core/noise';
import { crack, roar, rubble, tear, thump, water, whistle } from './bangs';
import { crackle } from './jet';
import type { Recipes } from './types';
import { burr, clunk } from './weapons';

/** Air pulled in towards a bang: swells, then stops dead on its last sample but one. */
const suck = (r: Rng, sec: number, top: number): [Buf, Buf] => wide(() => shape(add(filt(noise(sec, r), 'bp', sweep(260, top, sec), 0.9), filt(noise(sec, r), 'lp', 300), 0.5), (t) => (t / sec) ** 2.4));
/** A weight dropping away under the bang. The overtone is there for speakers that cannot play the bottom. */
const drop = (sec: number, from: number, to: number, decay: number): Buf => drive(add(env(tone(sec, fall(from, to, 2.6)), 0.006, decay), env(tone(sec, fall(from * 2, to * 2, 3), 'tri'), 0.006, decay * 0.6), 0.4), 1.7);
/** Pieces coming down round you: taps, clanks and the odd one going past. */
function fallout(r: Rng, sec: number, busy: number, plates: number, past: number): [Buf, Buf] {
  const o = wide(() => {
    const b = shape(grains(sec, r, (t) => busy * Math.min(1, t * 3) * Math.exp(-t * (3 / sec)), [420, 5200], [0.004, 0.022], 1.8), (t) => Math.min(1, t * 4) * Math.exp(-t * (1.6 / sec)));
    for (let i = 0; i < plates; i++) add(b, ring(0.5, metal(r, r.range(380, 1500), 5, r.range(0.05, 0.14))), r.range(0.08, 0.26), r.range(0.1, 0.75) * sec);
    return b;
  });
  for (let i = 0; i < past; i++) { const w = whistle(r, r.range(0.5, 0.9)), at = r.range(0, 0.45) * sec; add(o[0], w[0], 0.4, at); add(o[1], w[1], 0.4, at); }
  return o;
}
/** What is left of a bang after a mile of country: slow rolls, never the same twice. */
const rolls = (r: Rng, sec: number, open: number, n: number): [Buf, Buf] => wide(() => {
  const b = filt(noise(sec, r), 'lp', fall(open, 130, 2.6 / sec), 0.7), at = Array.from({ length: n }, (_, i) => (i + r.range(0.1, 0.9)) * (sec / n) * 0.8);
  return shape(b, (t) => { let a = 0.25 * Math.exp(-t * (2.4 / sec)); for (const x of at) if (t > x) a += Math.min(1, (t - x) / 0.05) * Math.exp(-(t - x) * 4) * Math.exp(-x * (1.7 / sec)); return a * Math.min(1, t / 0.03) * Math.min(1, (sec - t) * 3); });
});

export const big: Recipes = {
  /* Kills. */
  'kill.suck': (r) => finish(suck(r, 0.13, 3200), 0.9, 0.006),
  'kill.sub': () => finish(drop(1.7, 82, 29, 0.5)),
  'kill.debris': (r) => finish(fallout(r, 2.8, 70, 7, 3)),
  /* Explosions. */
  'boom.suck': (r) => finish(suck(r, 0.2, 1700), 0.9, 0.008),
  'boom.debris': (r) => finish(fallout(r, 2.4, 80, 3, 1)),
  'boom.tail': (r) => finish(rolls(r, 4, 900, 5)),
  /* Launches: the push off the rail, then the motor rolling away across the country. */
  'launch.hit': (r) => { const sec = 0.9, b = thump(sec, r, 118, 44, 0.15, 0.8); add(b, crack(r), 0.55); return finish(lean(spread(b, wide(() => env(filt(noise(sec, r), 'bp', fall(2600, 500, 8), 0.7), 0.002, 0.11)), 0.9), 0.6)); },
  'launch.tail': (r) => finish(wide(() => { const sec = 3; return shape(filt(crackle(r, sec), 'lp', fall(3000, 260, 1.5), 0.7), (t) => Math.min(1, t / 0.12) * Math.exp(-t * 1.25) * Math.min(1, (sec - t) * 3) * (0.8 + 0.2 * Math.sin(t * 9))); })),
  'missile.motor': (r) => wide(() => add(crackle(r, 2.5), filt(noise(2.5, r), 'bp', 1500, 0.8), 0.7)),
  /** A small turbojet: a buzz on whole cycles, so the join is silent, and its jet noise. */
  'cruise.motor': (r) => wide(() => { const b = make(2.5); for (const [f, a] of [[310, 0.8], [312, 0.6], [930, 0.3], [2480, 0.25], [2483, 0.2]]) add(b, tone(2.5, f, f < 400 ? 'saw' : 'sine', r.next()), a); return add(filt(b, 'lp', 3400), filt(noise(2.5, r), 'bp', 700, 0.7), 0.8); }),
  'bomb.fall': (r) => wide(() => add(filt(noise(3, r), 'bp', 980, 7), filt(noise(3, r), 'bp', 600, 0.7), 0.35)),
  /* The gun: weight under the tearing, and the report coming back off the country. */
  'gun.low': (r) => { const sec = 2.5, b = make(sec), hits = Array.from({ length: 4 }, () => add(env(tone(0.06, fall(210, 70, 60)), 0.0006, 0.016), env(filt(noise(0.06, r), 'bp', 420, 1.2), 0.0006, 0.01), 0.8)); for (let t = 0, i = 0; t < sec; t = ++i / 48) add(b, hits[r.int(4)], r.range(0.8, 1), t); return drive(b, 1.8); },
  'gun.heavy': (r) => { const a = burr(r, 2.5, 65), low = make(2.5); for (let t = 0, i = 0; t < 2.5; t = ++i / 65) add(low, env(tone(0.05, fall(150, 58, 45)), 0.0008, 0.02), r.range(0.8, 1), t); filt(a, 'lp', 2300); add(a, low, 1.3); drive(a, 1.6); return [a, add(gain(a.slice(), 0.85), filt(burr(r, 2.5, 65), 'lp', 1700), 0.4)]; },
  // Seven a second, so each one is its own punch, with the breech slamming after it.
  'gun.cannon': (r) => { const sec = 0.6, b = thump(sec, r, 128, 52, 0.075, 0.9); add(b, crack(r), 0.7); add(b, clunk(r, 340, 0.03), 0.22, 0.045); return finish(lean(spread(drive(b, 1.5), wide(() => env(filt(noise(sec, r), 'lp', fall(3200, 400, 9)), 0.002, 0.1)), 0.7), 0.5)); },
  'gun.tail': (r) => finish(wide(() => shape(filt(add(rolls(r, 2.4, 1500, 4)[0], filt(burr(r, 2.4, 98), 'lp', 1100), 0.3), 'hp', 80), (t) => Math.exp(-t * 1.7)))),
  /* Boost. */
  'boost.rise': (r) => finish(spread(shape(tone(0.4, sweep(300, 1500, 0.3), 'tri'), (t) => 0.22 * Math.min(1, t / 0.2) * Math.exp(-Math.max(0, t - 0.22) * 16)), suck(r, 0.4, 3600).map((b) => shape(b, (t) => (t < 0.2 ? 6 : 6 * Math.exp(-(t - 0.2) * 22)))) as [Buf, Buf], 1)),
  'boost.sub': () => finish(drop(1.3, 74, 33, 0.36)),
  'boost.tail': (r) => finish(wide(() => shape(filt(crackle(r, 2.6), 'lp', fall(2600, 300, 1.6)), (t) => Math.min(1, t / 0.05) * Math.exp(-t * 1.6) * Math.min(1, (2.6 - t) * 3)))),
  /* Another jet going past: the slam and torn air it leaves behind. Its loudest point is at the start. */
  'pass.wake': (r) => finish(lean(spread(thump(2, r, 88, 38, 0.2, 0.7), wide(() => add(roar(2, r, 4200, 240, 0.5), rolls(r, 2, 700, 3)[0], 0.8)), 1), 0.5)),
  /* The dam. Concrete strains, cracks, comes down in slabs, and then the river does. */
  'dam.crack': (r) => { const sec = 1.8, b = make(sec); for (let i = 0; i < 7; i++) { const at = i ? r.next() ** 1.5 * 1.1 : 0; add(b, crack(r), r.range(0.4, 1), at); add(b, env(tone(0.5, fall(r.range(700, 1300), 120, 26)), 0.0005, 0.05), 0.6, at); } add(b, thump(sec, r, 90, 40, 0.22, 0.8), 1); return finish(lean(spread(drive(b, 1.7), rolls(r, sec, 1800, 3), 0.8))); },
  'dam.groan': (r) => { const sec = 3.2, b = shape(tear(sec, r, 72), (t) => Math.min(1, t / 0.5) * Math.exp(-Math.max(0, t - 1.4) * 1.5)); add(b, shape(filt(tone(sec, (t) => 58 - 7 * t + 2 * Math.sin(t * 11), 'saw'), 'lp', 420), (t) => Math.sin(Math.min(1, t / sec) * Math.PI)), 0.8); return finish(spread(b, wide(() => shape(filt(tear(sec, r, 110), 'lp', 900), (t) => 0.5 * Math.min(1, t) * Math.exp(-t * 0.8))), 0.7)); },
  'dam.slabs': (r) => {
    const sec = 5.5, b = shape(rubble(r, sec, 50, [90, 700], [0.02, 0.09], 1.2), (t) => Math.min(1, (sec - t) * 1.5));
    for (let i = 0; i < 9; i++) add(b, thump(1.4, r, r.range(58, 86), r.range(28, 38), r.range(0.2, 0.42), 0.8), r.range(0.5, 1), i * 0.42 * r.range(0.8, 1.15));
    return finish(lean(spread(drive(b, 1.7), wide(() => add(rubble(r, sec, 90, [260, 2600], [0.006, 0.04], 1), rolls(r, sec, 900, 6)[0], 0.9)), 1.2), 0.5), 0.95);
  },
  'dam.flood': (r) => {
    const sec = 9, up = (t: number) => Math.min(1, t / 1.6) ** 2 * Math.min(1, (sec - t) / 4.5) ** 1.4;
    const low = shape(drive(filt(noise(sec, r), 'lp', (t) => 130 + 50 * Math.sin(t * 2.3), 0.9), 3), up);
    return finish(spread(low, wide(() => { const b = shape(add(filt(noise(sec, r), 'lp', (t) => 700 + 1500 * up(t), 0.6), filt(noise(sec, r), 'bp', 2700, 0.6), 0.35), (t) => up(t) * (0.8 + 0.2 * Math.sin(t * r.range(2, 2.4)))); for (let i = 0; i < 3; i++) add(b, water(r, 2.2, 0.8)[0], 0.3, 1 + i * r.range(1, 1.7)); return b; }), 0.9), 0.95);
  },
  /* The Black Hawk going by keeps its rotor, so it only needs a wash on the ground. */
  'rotor.wash': (r) => wide(() => shape(filt(noise(4.5, r), 'bp', (t) => 620 + 160 * Math.sin((t * 6.2832) / 4), 0.6), (t) => 0.7 + 0.3 * Math.sin((t * 6.2832 * 3) / 4))),
  /** The A-10's fans moan. Whole cycles in four seconds, so it loops. */
  'engine.howl': (r) => { const b = make(4.5); for (const [f, a] of [[262, 1], [262.5, 0.8], [393, 0.45], [524.25, 0.35], [786, 0.14]]) add(b, tone(4.5, f, 'tri', r.next()), a); shape(b, (t) => 0.75 + 0.25 * Math.sin((t * 6.2832 * 5) / 4)); return [b, add(gain(b.slice(), 0.8), tone(4.5, 392.5, 'tri', r.next()), 0.3)]; },
};
