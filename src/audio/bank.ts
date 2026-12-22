/** Bakes every sound once, off the main thread, and hands out buffers. */
import { Rng } from '@/core/noise';
import { finish, seamless, SR, type Buf, type Take } from './dsp';
import { metaOf, SOUNDS } from './ids';
import { bangs } from './recipes/bangs';
import { big } from './recipes/big';
import { foot } from './recipes/foot';
import { jet } from './recipes/jet';
import { music } from './recipes/music';
import type { Recipes } from './recipes/types';
import { ui } from './recipes/ui';
import { weapons } from './recipes/weapons';

export const RECIPES: Recipes = { ...ui, ...weapons, ...bangs, ...jet, ...big, ...foot, ...music };
/** Recorded layers, about a third of a megabyte in all. Their licence ships with them. */
const FILES = import.meta.glob('./real/*', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
export const fileOf = (id: string): string | undefined => { const f = metaOf(id)?.file; return f && FILES[`./real/${f}.mp3`]; };
/** `most` is lower on phones, which have less memory to spare. */
export const takesOf = (id: string, most = 9) => Math.min(most, metaOf(id)?.takes ?? 1);
const seedOf = (id: string) => { let h = 2166136261; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
/** Loops made of steady notes fold in a straight line; noise needs equal power. */
const TONAL = new Set(['lase', 'warn.lock', 'warn.locked', 'engine.whine', 'engine.rotor', 'engine.howl', 'cruise.motor']);

/** The same id and take always give the same samples. */
export function bake(id: string, take: number): Take {
  const t = RECIPES[id](new Rng(seedOf(id) + take * 7919), take);
  return metaOf(id)?.loop ? seamless(t, 0.5, 0.7, TONAL.has(id)) : id.startsWith('space.') ? t : Array.isArray(t) ? t : finish(t);
}
/** Menus first, so the first press is never late, then music, then the fight. */
export const jobs = (most?: number): [string, number][] => {
  const late = (id: string) => (id.startsWith('menu') ? 0 : id.startsWith('mus') ? 1 : /^(kill|gun|hit|engine|space|warn|wind)/.test(id) ? 2 : /^(foot|raid|dam|fire\.(rifle|pistol|grenade|charge))/.test(id) ? 4 : 3);
  const all: [string, number][] = [];
  const ids = [...Object.keys(SOUNDS).filter((id) => !metaOf(id)!.file), ...Object.keys(music)].sort((a, b) => late(a) - late(b));
  for (let k = 0; k < 5; k++) for (const id of ids) if (k < takesOf(id, most)) all.push([id, k]);
  return all.sort((a, b) => late(a[0]) - late(b[0]) || a[1] - b[1]);
};

export interface Bank { get(id: string, take: number): AudioBuffer | null; echo(id: string, take: number): AudioBuffer | null; ready(): number; all: Promise<void>; takes(id: string): number }
/** The same sound at another sample rate. */
export function resample(d: Float32Array, from: number, to: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.max(1, Math.round((d.length * to) / from)));
  for (let i = 0; i < out.length; i++) { const x = (i * from) / to, k = Math.floor(x), a = d[k] ?? 0; out[i] = a + ((d[k + 1] ?? 0) - a) * (x - k); }
  return out;
}
export function createBank(ctx: () => BaseAudioContext | null, most = globalThis.matchMedia?.('(pointer: coarse)').matches ? 3 : 9): Bank {
  const raw = new Map<string, Take>(), buffers = new Map<string, AudioBuffer>(), list = jobs(most), echoes = new Map<string, AudioBuffer>();
  let done = 0, finished = () => {};
  /** Recordings come last, so they never hold up the start. Decoded without the speakers, which may not be allowed yet. */
  const fetchAll = async () => {
    if (typeof OfflineAudioContext === 'undefined') return;
    const ids = Object.keys(SOUNDS).filter(fileOf), had = new Map<string, Promise<AudioBuffer>>(), c = new OfflineAudioContext(1, 1, SR);
    await Promise.all(ids.map(async (id) => {
      const url = fileOf(id)!;
      if (!had.has(url)) had.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }).then((b) => c.decodeAudioData(b)));
      // Without it our own sound plays alone.
      try { buffers.set(`${id}#0`, await had.get(url)!); } catch { /* offline, or a browser that cannot read it */ }
    }));
  };
  const all = new Promise<void>((r) => (finished = r)).then(fetchAll);
  const take = (id: string, k: number, t: Take) => {
    const key = `${id}#${k}`;
    if (!buffers.has(key)) raw.set(key, t);
    if (++done === list.length) finished();
  };
  const here = (from: number) => {
    let i = from;
    const next = () => { for (const t0 = performance.now(); i < list.length && performance.now() - t0 < 8; i++) { const [id, k] = list[i]; take(id, k, raw.get(`${id}#${k}`) ?? bake(id, k)); } if (i < list.length) setTimeout(next, 4); };
    next();
  };
  try {
    const w = new Worker(new URL('./bake.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<{ id: string; k: number; t: Take }>) => { take(e.data.id, e.data.k, e.data.t); if (done === list.length) w.terminate(); };
    w.postMessage(most);
    w.onerror = (e) => { e.preventDefault(); w.terminate(); here(done); };
  } catch { here(0); }
  const bank: Bank = {
    all, takes: (id) => takesOf(id, most), ready: () => done / list.length,
    get(id, k) {
      const key = `${id}#${k}`, c = ctx();
      let b = buffers.get(key);
      if (b || !c || !RECIPES[id]) return b ?? null;
      const t = raw.get(key) ?? bake(id, k), chans = (Array.isArray(t) ? t : [t]) as Buf[];
      b = c.createBuffer(chans.length, chans[0].length, SR);
      chans.forEach((d, i) => b!.copyToChannel(d, i));
      buffers.set(key, b); raw.delete(key);
      return b;
    },
    /** For a convolver. It refuses any buffer that is not at the context's own rate, which is 48 kHz on most Macs. */
    echo(id, k) {
      const b = bank.get(id, k), c = ctx(), key = `${id}#${k}`, had = echoes.get(key);
      if (had) return had;
      if (!b || !c || b.sampleRate === c.sampleRate) return b;
      // The convolvers do not normalise, and more samples a second would add up louder.
      const chans = Array.from({ length: b.numberOfChannels }, (_, i) => resample(b.getChannelData(i), b.sampleRate, c.sampleRate).map((v) => (v * b.sampleRate) / c.sampleRate));
      const out = c.createBuffer(chans.length, chans[0].length, c.sampleRate);
      chans.forEach((d, i) => out.copyToChannel(d, i));
      echoes.set(key, out);
      return out;
    },
  };
  return bank;
}
