/** On foot: rifle, pistol, hands, boots, grenades and the compound's siren. */
import { add, drive, env, fall, filt, finish, grains, lean, make, metal, noise, ring, shape, spread, tone, wide, type Buf } from '../dsp';
import type { Rng } from '@/core/noise';
import { crack, roar, rubble, thump } from './bangs';
import type { Recipes } from './types';
import { clunk } from './weapons';

/** One round: the snap, the push in the chest, the bolt, and the shot rolling off. */
function round(r: Rng, sec: number, o: { body: number; bright: number; bolt: number; tail: number }): [Buf, Buf] {
  const b = make(sec);
  add(b, env(filt(noise(0.12, r), 'hp', o.bright), 0.0002, 0.007), 1.1);
  add(b, env(tone(0.25, fall(o.body * 3.4, o.body, 55)), 0.0004, 0.03), 1.5);
  add(b, env(filt(noise(0.25, r), 'bp', fall(1500, 500, 25), 0.9), 0.0004, 0.028), 1.7);
  drive(b, 3);
  add(b, clunk(r, o.bolt, 0.012), 0.16, 0.034); add(b, clunk(r, o.bolt * 1.4, 0.01), 0.1, 0.062);
  return spread(b, wide(() => env(filt(noise(sec, r), 'lp', fall(3600, 500, 14), 0.7), 0.003, o.tail)), 0.5);
}
const cloth = (r: Rng, sec: number, hz = 1500): Buf => shape(filt(noise(sec, r), 'bp', hz, 0.7), (t) => Math.sin(Math.min(1, t / sec) * Math.PI) ** 2);
const click = (r: Rng, f: number): Buf => clunk(r, f, 0.012);
function boot(r: Rng, body: number, grit: [number, number], busy: number, soft: number): Buf {
  const b = make(0.32);
  add(b, env(tone(0.2, fall(body * 1.8, body, 40)), 0.002, 0.022), 0.45); add(b, env(filt(noise(0.2, r), 'lp', soft), 0.002, 0.02), 1.3);
  add(b, shape(grains(0.32, r, busy, grit, [0.002, 0.007], 1.6), (t) => Math.min(1, t / 0.02) * Math.exp(-t * 17)), 0.55); add(b, env(filt(noise(0.2, r), 'lp', soft * 1.3), 0.004, 0.015), 0.45, 0.075);
  return b;
}
const groan = (r: Rng, sec: number, from: number, to: number): Buf => { const v = tone(sec, (t) => from + (to - from) * Math.min(1, t / sec) + 4 * Math.sin(t * 40), 'saw'); add(v, noise(sec, r), 0.5); return shape(add(filt(v.slice(), 'bp', 560, 5), filt(v.slice(), 'bp', 1050, 6), 0.5), (t) => Math.min(1, t / 0.03) * Math.exp(-t * (3.5 / sec))); };

export const foot: Recipes = {
  'fire.rifle': (r) => finish(lean(round(r, 0.55, { body: 82, bright: 1900, bolt: 1250, tail: 0.09 }), 0.5)),
  'fire.pistol': (r) => finish(lean(round(r, 0.45, { body: 118, bright: 2500, bolt: 1700, tail: 0.06 }), 0.5)),
  // Pin and lever, then the arm.
  'fire.grenade': (r) => { const b = make(0.5); add(b, ring(0.3, metal(r, 2900, 5, 0.05)), 0.6); add(b, click(r, 1500), 0.6, 0.05); add(b, cloth(r, 0.26, 1000), 1.4, 0.1); return finish(b); },
  'fire.charge': (r) => { const b = make(0.75); add(b, thump(0.3, r, 130, 80, 0.03, 0.8), 0.8); add(b, clunk(r, 480, 0.03), 0.8); add(b, click(r, 1300), 0.6, 0.2); add(b, tone(0.06, 1760, 'tri'), 0.35, 0.36); add(b, tone(0.09, 2349.3, 'tri'), 0.35, 0.46); return finish(b); },
  'foot.out': (r) => { const b = make(0.4); add(b, click(r, 1500), 0.8); add(b, cloth(r, 0.2, 2400), 0.6, 0.04); add(b, clunk(r, 700, 0.02), 0.6, 0.12); return finish(b); },
  'foot.in': (r) => { const b = make(0.45); add(b, cloth(r, 0.14, 2200), 0.5); add(b, clunk(r, 560, 0.022), 0.7, 0.1); add(b, clunk(r, 900, 0.018), 1, 0.17); return finish(b); },
  'foot.bolt': (r) => { const b = make(0.4), slide = (sec: number) => env(filt(noise(sec, r), 'bp', 3100, 1.5), 0.004, sec / 3); add(b, slide(0.09), 0.8); add(b, click(r, 1150), 0.8, 0.07); add(b, slide(0.06), 0.8, 0.15); add(b, clunk(r, 820, 0.02), 1.2, 0.19); return finish(b); },
  'foot.empty': (r) => finish(click(r, r.range(1500, 1750))),
  'foot.draw': (r) => { const b = make(0.4); add(b, cloth(r, 0.24, 1300), 1); add(b, clunk(r, 760, 0.018), 0.5, 0.16); add(b, click(r, 1400), 0.35, 0.23); return finish(b); },
  'foot.windup': (r) => finish(add(cloth(r, 0.24, 1100), ring(0.24, metal(r, 2600, 4, 0.03)), 0.18)),
  'foot.bounce': (r) => finish(add(ring(0.3, metal(r, r.range(820, 1100), 6, 0.035)), env(filt(noise(0.1, r), 'lp', 900), 0.0008, 0.012), 1.1)),
  'foot.beep': () => finish(shape(add(tone(0.08, 1975.5, 'tri'), tone(0.08, 3951), 0.25), (t) => Math.min(1, t * 900) * (t < 0.055 ? 1 : Math.exp(-(t - 0.055) * 220)))),
  // Close, in a small space: a slap with walls round it, bits, and dust settling.
  'foot.bang': (r) => { const sec = 2.2, b = thump(sec, r, 112, 46, 0.2, 0.85); add(b, crack(r), 0.8); add(b, roar(sec, r, 5200, 260, 0.2), 0.6); for (const at of [0.021, 0.043, 0.078]) add(b, crack(r), 0.25, at); return finish(lean(spread(drive(b, 1.6), wide(() => add(rubble(r, sec, 110, [400, 4200], [0.004, 0.022], 0.3), roar(sec, r, 2600, 200, 0.4), 0.9)), 0.7), 0.5), 0.95); },
  'foot.hurt': (r) => { const b = thump(0.45, r, 150, 70, 0.04, 0.8); add(b, cloth(r, 0.12, 900), 0.6); add(b, groan(r, 0.3, 150, 105), 0.5, 0.04); return finish(b); },
  'foot.down': (r) => { const b = make(1.3); add(b, thump(0.5, r, 140, 60, 0.07, 0.8), 0.9); add(b, groan(r, 0.6, 140, 78), 0.5, 0.05); add(b, thump(0.5, r, 95, 48, 0.09, 0.8), 1, 0.5); add(b, cloth(r, 0.4, 800), 0.6, 0.45); add(b, clunk(r, 520, 0.03), 0.5, 0.62); return finish(b); },
  'foot.up': (r) => { const b = make(0.9); add(b, cloth(r, 0.4, 1000), 1); add(b, clunk(r, 640, 0.02), 0.5, 0.3); add(b, cloth(r, 0.3, 1500), 0.8, 0.4); add(b, boot(r, 85, [600, 2600], 200, 900), 0.8, 0.58); return finish(b); },
  'foot.step': (r) => finish(boot(r, 92, [1200, 4200], 160, 1100)),
  'foot.step.sand': (r) => finish(boot(r, 70, [900, 5200], 700, 620)),
  'foot.step.snow': (r) => finish(boot(r, 66, [700, 2400], 900, 500)),
  // A round going past your head: the crack of it, then the air closing.
  'foot.snap': (r) => finish(add(env(filt(noise(0.2, r), 'hp', 2600), 0.0002, 0.004), env(filt(noise(0.2, r), 'bp', fall(3400, 900, 14), 3), 0.004, 0.04), 0.7)),
  'break.glass': (r) => finish(wide(() => { const sec = 1.1, b = env(filt(noise(sec, r), 'hp', 3200), 0.0004, 0.03); for (let i = 0; i < 16; i++) add(b, ring(0.35, metal(r, r.range(2300, 6200), 4, r.range(0.02, 0.06))), r.range(0.1, 0.4), i < 4 ? r.next() * 0.03 : r.next() ** 1.6 * 0.8); return add(b, grains(sec, r, (t) => 90 * Math.exp(-t * 4), [3500, 9000], [0.001, 0.006], 3), 0.5); })),
  /** A hand-cranked siren on a pole: winds up, wavers, runs down. */
  'raid.alarm': (r) => {
    const sec = 9, hz = (d: number) => (t: number) => { const up = 1 - Math.exp(-t * 1.5), down = t > 6.4 ? Math.exp(-(t - 6.4) * 0.55) : 1; return d * (210 + 330 * up * down + 48 * Math.sin(t * 2.1) * up * down); };
    const b = add(tone(sec, hz(1), 'square'), tone(sec, hz(1.5), 'square', 0.3), 0.6);
    return finish(spread(shape(filt(filt(b, 'lp', 2100), 'hp', 260), (t) => Math.min(1, t / 0.8) * Math.min(1, (sec - t) / 2.2)), wide(() => shape(filt(noise(sec, r), 'bp', 900, 1), (t) => 0.12 * Math.min(1, t) * Math.min(1, (sec - t) / 2))), 1));
  },
  'raid.file': (r) => { const b = make(0.8); add(b, cloth(r, 0.3, 3000), 1); add(b, cloth(r, 0.2, 2200), 0.8, 0.25); add(b, clunk(r, 620, 0.025), 0.7, 0.45); return finish(b); },
  'raid.board': (r) => { const b = make(0.7); add(b, ring(0.6, metal(r, 150, 8, 0.09)), 0.9); add(b, thump(0.4, r, 110, 60, 0.05, 0.8), 0.8); add(b, clunk(r, 420, 0.04), 0.5, 0.2); return finish(b); },
};
