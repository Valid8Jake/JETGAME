/** Small offline synth. Plain arithmetic on Float32Array, so it runs in a worker, in the page and in tests alike. */
import type { Rng } from '@/core/noise';
export const SR = 44100;
export type Buf = Float32Array<ArrayBuffer>;
export type Take = Buf | [Buf, Buf];
export type Curve = number | ((t: number) => number);
const at = (c: Curve, t: number) => (typeof c === 'number' ? c : c(t));

export const make = (sec: number): Buf => new Float32Array(Math.max(1, Math.round(sec * SR)));
export function noise(sec: number, r: Rng): Buf {
  const b = make(sec);
  for (let i = 0; i < b.length; i++) b[i] = r.next() * 2 - 1;
  return b;
}
export type Shape = 'sine' | 'saw' | 'square' | 'tri';
export function tone(sec: number, freq: Curve, shape: Shape = 'sine', phase = 0): Buf {
  const b = make(sec);
  let p = phase, f = 0;
  for (let i = 0; i < b.length; i++) {
    if (i % 16 === 0) f = at(freq, i / SR) / SR;
    if (shape === 'sine') b[i] = Math.sin(p * 2 * Math.PI);
    else if (shape === 'tri') b[i] = 1 - 4 * Math.abs(p - 0.5);
    else if (shape === 'saw') b[i] = 2 * p - 1 - blep(p, f);
    else { const q = (p + 0.5) % 1; b[i] = (p < 0.5 ? 1 : -1) + blep(p, f) - blep(q, f); }
    p += f; p -= Math.floor(p);
  }
  return b;
}
/** Rounds the corner of a saw so it does not alias. */
function blep(p: number, d: number) {
  if (p < d) { const t = p / d; return t + t - t * t - 1; }
  if (p > 1 - d) { const t = (p - 1) / d; return t * t + t + t + 1; }
  return 0;
}
/** State-variable filter, safe to sweep. */
export function filt(b: Buf, kind: 'lp' | 'hp' | 'bp', freq: Curve, q = 0.7): Buf {
  let a1 = 0, a2 = 0, a3 = 0, s1 = 0, s2 = 0;
  const k = 1 / q;
  for (let i = 0; i < b.length; i++) {
    if (i === 0 || (i % 16 === 0 && typeof freq !== 'number')) {
      const g = Math.tan(Math.PI * Math.min(0.45, Math.max(8, at(freq, i / SR)) / SR));
      a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2;
    }
    const v3 = b[i] - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3;
    s1 = 2 * v1 - s1; s2 = 2 * v2 - s2;
    b[i] = kind === 'lp' ? v2 : kind === 'bp' ? k * v1 : b[i] - k * v1 - v2;
  }
  return b;
}
/** Quick rise, then an exponential fall that is 60% gone after `decay` seconds. */
export function env(b: Buf, attack: number, decay: number): Buf {
  for (let i = 0; i < b.length; i++) { const t = i / SR; b[i] *= t < attack ? t / attack : Math.exp(-(t - attack) / decay); }
  return b;
}
export function shape(b: Buf, f: Curve): Buf { let g = at(f, 0), to = g; for (let i = 0; i < b.length; i++) { if (i % 32 === 0) to = at(f, i / SR); g += (to - g) * 0.06; b[i] *= g; } return b; }
export const gain = (b: Buf, g: number): Buf => { for (let i = 0; i < b.length; i++) b[i] *= g; return b; };
export const drive = (b: Buf, k: number): Buf => { const n = Math.tanh(k); for (let i = 0; i < b.length; i++) b[i] = Math.tanh(b[i] * k) / n; return b; };
export function add(to: Buf, b: Buf, g = 1, when = 0): Buf {
  const o = Math.round(when * SR), n = Math.min(b.length, to.length - o);
  for (let i = Math.max(0, -o); i < n; i++) to[i + o] += b[i] * g;
  return to;
}
/** Struck objects: a handful of ringing modes, [Hz, level, seconds]. */
export function ring(sec: number, modes: [number, number, number][]): Buf {
  const b = make(sec);
  for (const [f, a, d] of modes) {
    if (f > SR * 0.45) continue;
    const w = (2 * Math.PI * f) / SR, c = 2 * Math.cos(w), k = Math.exp(-1 / (d * SR));
    let y1 = 0, y2 = -Math.sin(w), g = a;
    for (let i = 0; i < b.length; i++) { const y = c * y1 - y2; b[i] += y1 * g; y2 = y1; y1 = y; g *= k; }
  }
  return b;
}
/** Inharmonic modes of a lump of metal around `f`. */
export const metal = (r: Rng, f: number, n: number, d: number): [number, number, number][] =>
  Array.from({ length: n }, (_, i) => { const m = 1 + i * r.range(0.55, 1.1); return [f * m, r.range(0.5, 1) / (1 + i * 0.35), (d * r.range(0.6, 1.3)) / (1 + i * 0.3)]; });
/** Loose bits: many short grains of filtered noise. density is grains a second over time. */
export function grains(sec: number, r: Rng, density: Curve, freq: [number, number], len: [number, number], q = 2): Buf {
  const b = make(sec);
  let t = 0;
  for (let guard = 0; guard < 4000; guard++) {
    t += -Math.log(1 - r.next()) / Math.max(0.5, at(density, t));
    if (t >= sec) break;
    const l = r.range(len[0], len[1]);
    add(b, env(filt(noise(l * 5, r), 'bp', freq[0] * (freq[1] / freq[0]) ** r.next(), q), 0.0006, l), r.next() ** 2 * q, t);
  }
  return b;
}
export const peak = (b: Buf) => { let m = 0; for (let i = 0; i < b.length; i++) m = Math.max(m, Math.abs(b[i])); return m; };
/** Sets the loudest point, drops any offset and rounds off the last few milliseconds. */
export function finish<T extends Take>(t: T, top = 0.9, tail = 0.02): T {
  const chans = (Array.isArray(t) ? t : [t]) as Buf[];
  for (const c of chans) {
    let m = 0; for (let i = 0; i < c.length; i++) m += c[i];
    m /= c.length;
    const n = Math.min(c.length, Math.round(tail * SR));
    for (let i = 0; i < c.length; i++) c[i] -= m;
    for (let i = 0; i < 32 && i < c.length; i++) c[i] *= i / 32;
    for (let i = 0; i < n; i++) c[c.length - 1 - i] *= i / n;
  }
  const g = top / Math.max(1e-6, ...chans.map(peak));
  for (const c of chans) gain(c, g);
  return t;
}
/** Folds the end over the start so a loop has no join. Loses `fold` seconds. */
export function seamless<T extends Take>(t: T, fold = 0.5, top = 0.7, straight = false): T {
  const cut = (c: Buf): Buf => {
    const f = Math.round(fold * SR), n = c.length - f, o = new Float32Array(n);
    o.set(c.subarray(0, n));
    for (let i = 0; i < f; i++) { const k = i / f, u = straight ? k : Math.sqrt(k), d = straight ? 1 - k : Math.sqrt(1 - k); o[i] = c[i] * u + c[n + i] * d; }
    return o;
  };
  const out = (Array.isArray(t) ? t.map(cut) : [cut(t as Buf)]) as Buf[];
  const g = top / Math.max(1e-6, ...out.map(peak));
  out.forEach((c) => gain(c, g));
  return (Array.isArray(t) ? out : out[0]) as T;
}
/** Two different takes, one for each ear. */
export const wide = (f: () => Buf): [Buf, Buf] => [f(), f()];
/** Mono plus a wide part. */
export function spread(mid: Buf, side: [Buf, Buf], g = 1): [Buf, Buf] { return [add(mid.slice(), side[0], g), add(mid.slice(), side[1], g)]; }
/** Moves a sound across, from -1 (left) to 1. */
export function pan(b: Buf, where: Curve): [Buf, Buf] {
  const l = make(b.length / SR), r = make(b.length / SR);
  for (let i = 0; i < b.length; i++) { const a = ((at(where, i / SR) + 1) * Math.PI) / 4; l[i] = b[i] * Math.cos(a); r[i] = b[i] * Math.sin(a); }
  return [l, r];
}
export const sweep = (a: number, b: number, sec: number): Curve => (t) => a * (b / a) ** Math.min(1, t / sec);
/** Fast at first, then settling: how thumps fall. */
export const fall = (a: number, b: number, rate: number): Curve => (t) => b + (a - b) * Math.exp(-t * rate);
/** Takes weight out of the bottom that only big speakers have, so a bang still hits on a laptop or a phone. */
export function lean<T extends Take>(t: T, k = 0.55): T { for (const c of (Array.isArray(t) ? t : [t]) as Buf[]) add(c, filt(c.slice(), 'lp', 105, 0.6), -k); return t; }
