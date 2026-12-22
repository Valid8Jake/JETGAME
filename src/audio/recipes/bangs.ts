/** The kill, explosions and everything that breaks. */
import { add, drive, env, fall, filt, finish, gain, grains, lean, make, metal, noise, pan, ring, shape, spread, sweep, tone, wide, type Buf } from '../dsp';
import type { Recipes } from './types';
import type { Rng } from '@/core/noise';

/** The thump: a falling sine with a mid layer that small speakers can still play. */
export function thump(sec: number, r: Rng, from: number, to: number, decay: number, mid = 0.5): Buf {
  const b = env(tone(sec, fall(from, to, 9)), 0.002, decay);
  const m = env(filt(noise(sec, r), 'bp', fall(260, 120, 7), 1.1), 0.002, decay * 0.55);
  const knock = env(tone(sec, fall(from * 3.4, to * 3.2, 16), 'tri'), 0.001, decay * 0.3);
  return drive(add(add(b, m, mid * 2.2), knock, mid * 0.7), 2.2);
}
/** Fire and torn air: noise that starts bright and closes down, with a rough flutter. */
export function roar(sec: number, r: Rng, open: number, shut: number, decay: number): Buf {
  const f = r.range(11, 19), g = r.range(5, 9), n = filt(noise(sec, r), 'lp', fall(open, shut, 3.2 / decay), 0.6);
  shape(n, (t) => 1 + 0.35 * Math.sin(t * f * 6.28) * Math.sin(t * g * 6.28 + 1));
  return drive(env(filt(n, 'hp', 70), 0.004, decay), 2.6);
}
export const crack = (r: Rng, sec = 0.16): Buf => {
  const b = env(filt(noise(sec, r), 'hp', r.range(1300, 2000)), 0.0003, r.range(0.012, 0.02));
  add(b, env(filt(noise(sec, r), 'bp', r.range(2600, 4200), 1.4), 0.0003, 0.03), 0.9);
  add(b, env(tone(sec, fall(1900, 240, 90)), 0.0003, 0.02), 0.6);
  return drive(b, 3.5);
};
function blast(r: Rng, sec: number, size: number, bits: number): [Buf, Buf] {
  const mid = thump(sec, r, 95 - size * 34, 44 - size * 12, 0.16 + size * 0.3, 0.55);
  add(mid, crack(r), 0.5 - size * 0.15);
  add(mid, roar(sec, r, 5200 - size * 1800, 240, 0.2 + size * 0.42), 0.55);
  const side = wide(() => add(filt(roar(sec, r, 3000, 180, 0.28 + size * 0.6), 'lp', 2600), grains(sec, r, (t) => bits * Math.exp(-t * (2.6 - size)), [500, 3800], [0.004, 0.02]), 0.22));
  return spread(mid, side, 0.55);
}
/** Groaning, ripping metal: stick and slip through a set of ringing plates. */
export function tear(sec: number, r: Rng, base: number): Buf {
  const src = make(sec);
  for (let t = 0; t < sec; ) { src[Math.floor(t * 44100)] = r.range(0.4, 1); t += 1 / (r.range(60, 130) * (1 + 1.6 * Math.exp(-t * 4))); }
  add(src, filt(noise(sec, r), 'hp', 900), 0.09);
  const b = make(sec);
  for (let i = 0; i < 6; i++) { const f = base * (1 + i * r.range(0.5, 0.8)), w = r.range(3, 9), d = r.range(0.06, 0.2); add(b, filt(src.slice(), 'bp', (t) => f * (1 + d * Math.sin(t * w) - t * 0.18), 14), 1.8 / (1 + i * 0.2)); }
  return drive(b, 3);
}
/** A piece of the jet going past your ear. */
export function whistle(r: Rng, sec: number): [Buf, Buf] {
  const f = r.range(700, 1500), mid = r.range(0.35, 0.55) * sec, w = r.range(16, 34), side = r.next() < 0.5 ? 1 : -1;
  const hz = (t: number) => f * (1 - 0.28 * Math.tanh((t - mid) * 9)) * (1 + 0.03 * Math.sin(t * w));
  const b = add(filt(noise(sec, r), 'bp', hz, 9), tone(sec, hz), 0.16);
  shape(b, (t) => (0.35 + 0.65 * Math.abs(Math.sin(t * w * 0.5))) / (1 + ((t - mid) * 7) ** 2));
  return pan(b, (t) => side * Math.tanh((t - mid) * 6));
}
export function rubble(r: Rng, sec: number, busy: number, freq: [number, number], len: [number, number], swell = 0.12): Buf {
  const b = grains(sec, r, (t) => busy * Math.min(1, t / swell + 0.15) * Math.exp(-Math.max(0, t - swell) * (3.4 / sec)), freq, len, 1.6);
  return shape(b, (t) => Math.min(1, t / swell + 0.3) * Math.exp(-Math.max(0, t - swell) * (2.2 / sec)));
}
export const water = (r: Rng, sec: number, size: number) => {
  const mid = env(filt(noise(sec, r), 'lp', fall(3800, 500, 3), 0.7), 0.012, 0.18 + size * 0.3);
  add(mid, thump(sec, r, 80, 42, 0.12 + size * 0.2, 0.4), 0.4 + size * 0.3);
  // The column falling back down.
  const drops = wide(() => shape(add(grains(sec, r, 140 + size * 160, [900, 5200], [0.003, 0.012], 3), filt(noise(sec, r), 'bp', 2600, 0.6), 0.35), (t) => Math.min(1, t / (0.25 + size * 0.35)) ** 2 * Math.exp(-Math.max(0, t - 0.3 - size * 0.3) * (2.6 - size))));
  return spread(mid, drops, 0.6);
};

export const bangs: Recipes = {
  // Always the same: two hard clicks 3 ms apart and a tiny wooden body.
  'kill.tick': (r) => { const b = ring(0.09, [[2350, 1, 0.006], [3720, 0.7, 0.004], [1180, 0.8, 0.012], [310, 0.9, 0.014]]); add(b, env(filt(noise(0.02, r), 'hp', 3000), 0.0002, 0.0012), 1.6); return finish(drive(b, 2.5)); },
  'kill.crack': (r) => finish(crack(r, 0.2)),
  'kill.boom': (r) => {
    const sec = 2.2, b = env(tone(sec, fall(r.range(58, 64), r.range(30, 34), 5)), 0.002, 0.55);
    const mid = env(filt(noise(sec, r), 'bp', fall(250, 125, 6), 1.2), 0.002, 0.26);
    add(b, mid, 3.2); add(b, env(tone(sec, fall(230, 110, 14), 'tri'), 0.001, 0.12), 1.1);
    drive(b, 2.6);
    return finish(lean(spread(b, wide(() => roar(sec, r, r.range(3600, 5000), 210, 0.42)), 1.05), 0.6), 0.95);
  },
  'kill.break': (r) => {
    const sec = 1.9, mid = env(tear(sec, r, r.range(190, 330)), 0.05, 0.4), out = spread(gain(mid, 0.55), wide(() => rubble(r, sec, 34, [700, 5200], [0.006, 0.03])), 0.6);
    const bits = 3 + r.int(3);
    for (let i = 0; i < bits; i++) { const w = whistle(r, r.range(0.5, 0.9)), at = 0.1 + i * r.range(0.14, 0.24); add(out[0], w[0], 0.5, at); add(out[1], w[1], 0.5, at); }
    add(out[0], ring(0.7, metal(r, r.range(500, 900), 6, 0.14)), 0.14, r.range(0.2, 0.5)); add(out[1], ring(0.7, metal(r, r.range(500, 900), 6, 0.14)), 0.14, r.range(0.2, 0.6));
    return finish(out);
  },
  // Two notes a fifth apart, warm bell over a soft triangle. Pitched up the scale by the caller.
  'kill.chime': () => {
    const note = (f: number) => add(ring(1.3, [[f, 1, 0.42], [f * 2, 0.42, 0.26], [f * 3.01, 0.2, 0.12], [f * 5.4, 0.12, 0.03]]), env(tone(1.3, f / 2, 'tri'), 0.004, 0.25), 0.4);
    const b = make(1.5); add(b, note(440), 0.8); add(b, note(587.33), 1, 0.105); return finish(b);
  },
  'kill.roll': (r) => {
    const sec = 3, b = () => { const n = filt(noise(sec, r), 'lp', fall(700, 120, 1.1), 0.7), a = r.range(1.5, 2.6), c = r.range(3.2, 5); return shape(n, (t) => Math.min(1, t / 0.12) * Math.exp(-t * 1.25) * (0.55 + 0.45 * Math.sin(t * a * 3 + c) * Math.sin(t * c))); };
    return finish(wide(b));
  },
  'kill.secondBang': (r) => finish(lean(blast(r, 2, 0.75, 50))),

  'boom.small': (r) => finish(lean(blast(r, 0.8, 0.05, 40))),
  'boom.mid': (r) => finish(lean(blast(r, 1.7, 0.5, 60))),
  'boom.big': (r) => finish(lean(blast(r, 2.8, 0.95, 70)), 0.95),
  // Bunker buster: a breath of nothing, then the ground itself.
  'boom.deep': (r) => {
    const sec = 3.6, out = blast(r, sec, 1, 60), deep = env(tone(sec, fall(52, 26, 2.2)), 0.02, 1.1);
    const o: [Buf, Buf] = [make(sec), make(sec)];
    for (let c = 0; c < 2; c++) { add(o[c], env(filt(noise(0.2, r), 'lp', 420), 0.001, 0.03), 0.8); add(o[c], out[c], 0.8, 0.22); add(o[c], deep, 1, 0.22); drive(o[c], 1.8); }
    return finish(lean(o, 0.4), 0.95);
  },
  'splash.small': (r) => finish(lean(water(r, 0.9, 0.1))),
  'splash.big': (r) => finish(lean(water(r, 2.4, 0.9))),
  // Trunk snaps, leaves rush down, it lands.
  'break.tree': (r) => {
    const sec = 1.6, b = make(sec), n = 3 + r.int(3);
    for (let i = 0; i < n; i++) { const at = i ? r.range(0.02, 0.32) : 0; add(b, env(filt(noise(0.12, r), 'bp', r.range(700, 1900), 2.2), 0.0004, r.range(0.01, 0.025)), r.range(0.6, 1.3), at); add(b, ring(0.2, metal(r, r.range(170, 320), 4, 0.03)), 0.35, at); }
    add(b, thump(0.6, r, 120, 62, 0.09, 0.6), 0.55, r.range(0.62, 0.8));
    const leaves = wide(() => shape(filt(add(noise(sec, r), grains(sec, r, 120, [2200, 6500], [0.002, 0.008]), 0.8), 'bp', 3400, 0.7), (t) => 0.5 * Math.exp(-(((t - 0.62) / 0.3) ** 2))));
    return finish(spread(drive(b, 1.8), leaves, 0.6));
  },
  'break.wood': (r) => {
    const sec = 1.3, b = make(sec);
    for (let i = 0; i < 9; i++) { const at = i ? r.next() ** 1.7 * 0.7 : 0; add(b, ring(0.25, metal(r, r.range(260, 620), 5, 0.03)), r.range(0.2, 0.5), at); add(b, env(filt(noise(0.09, r), 'bp', r.range(900, 2600), 1.8), 0.0004, 0.012), r.range(0.4, 1), at); }
    return finish(spread(drive(b, 2), wide(() => rubble(r, sec, 60, [700, 3200], [0.004, 0.018])), 0.5));
  },
  'break.brick': (r) => { const sec = 2; return finish(lean(spread(add(thump(sec, r, 100, 52, 0.18, 0.7), rubble(r, sec, 70, [260, 1500], [0.008, 0.035]), 0.8), wide(() => add(rubble(r, sec, 90, [500, 3600], [0.004, 0.02], 0.25), shape(filt(noise(sec, r), 'lp', 900), (t) => 0.4 * Math.min(1, t * 5) * Math.exp(-t * 2.4)), 0.6)), 1.3), 0.6)); },
  // Slabs: several heavy landings, a long slide of rubble, bars twanging.
  'break.concrete': (r) => {
    const sec = 3.4, b = rubble(r, sec, 60, [120, 900], [0.015, 0.07], 0.4);
    for (let i = 0; i < 5; i++) add(b, thump(1.2, r, r.range(70, 100), r.range(34, 46), r.range(0.16, 0.34), 0.7), r.range(0.5, 1), i ? 0.12 + i * r.range(0.16, 0.34) : 0);
    add(b, tear(1.1, r, 150), 0.12, 0.2);
    return finish(lean(spread(drive(b, 1.6), wide(() => add(rubble(r, sec, 110, [350, 3000], [0.005, 0.03], 0.5), shape(filt(noise(sec, r), 'lp', fall(1300, 260, 1)), (t) => 0.6 * Math.min(1, t * 3) * Math.exp(-t * 1.3)), 0.7)), 1.3), 0.6), 0.95);
  },
  'break.metal': (r) => { const sec = 2.4, b = add(env(tear(sec, r, r.range(110, 170)), 0.03, 0.6), ring(sec, metal(r, r.range(80, 140), 9, 0.6)), 0.3); add(b, thump(1, r, 90, 48, 0.2, 0.6), 0.9); return finish(lean(spread(drive(b, 1.6), wide(() => add(rubble(r, sec, 26, [900, 5000], [0.01, 0.05]), ring(sec, metal(r, r.range(300, 520), 7, 0.3)), 0.08)), 1.1), 0.6)); },
  'break.dirt': (r) => { const sec = 1.5; return finish(lean(spread(thump(sec, r, 85, 45, 0.1, 0.8), wide(() => rubble(r, sec, 150, [300, 2200], [0.004, 0.02], 0.35)), 1.3), 0.6)); },
  'break.ice': (r) => {
    const sec = 2.6, b = thump(sec, r, 95, 44, 0.2, 0.5);
    for (let i = 0; i < 4; i++) add(b, env(tone(0.5, fall(r.range(1500, 2600), r.range(240, 420), 26)), 0.0005, 0.07), 0.4, i * r.range(0.05, 0.2));
    return finish(spread(b, wide(() => { const n = rubble(r, sec, 60, [1400, 7000], [0.004, 0.025], 0.3); for (let i = 0; i < 14; i++) add(n, ring(0.4, metal(r, r.range(1600, 4200), 4, 0.06)), 0.07, r.next() * 1.8); return n; }), 0.7));
  },
  'wave': (r) => wide(() => add(filt(noise(6.5, r), 'lp', (t) => 420 + 160 * Math.sin(t * 1.9), 0.7), add(rubble(r, 6.5, 0.5, [100, 300], [0.05, 0.1]), filt(noise(6.5, r), 'bp', 1900, 0.5), 0.35), 0.7)),
  'jet.sonic': (r) => { const b = make(1.8); add(b, thump(1.4, r, 74, 34, 0.22, 0.8), 1); add(b, thump(1.4, r, 68, 32, 0.3, 0.7), 0.85, 0.11); return finish(lean(spread(b, wide(() => roar(1.8, r, 1600, 160, 0.4)), 0.8), 0.6)); },
  'jet.boost': (r) => { const b = thump(1.1, r, 92, 44, 0.16, 0.8); return finish(lean(spread(b, wide(() => shape(filt(noise(1.1, r), 'bp', sweep(300, 1400, 0.3), 0.8), (t) => Math.min(1, t / 0.05) * Math.exp(-t * 4.2))), 1.8), 0.7)); },
};
