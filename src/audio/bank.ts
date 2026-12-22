/** Bakes every sound once, off the main thread, and hands out buffers. */
import { Rng } from '@/core/noise';
import { finish, seamless, SR, type Buf, type Take } from './dsp';
import { metaOf, SOUNDS } from './ids';
import { bangs } from './recipes/bangs';
import { jet } from './recipes/jet';
import { music } from './recipes/music';
import type { Recipes } from './recipes/types';
import { ui } from './recipes/ui';
import { weapons } from './recipes/weapons';

export const RECIPES: Recipes = { ...ui, ...weapons, ...bangs, ...jet, ...music };
export const takesOf = (id: string) => metaOf(id)?.takes ?? 1;
const seedOf = (id: string) => { let h = 2166136261; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
/** Loops made of steady notes fold in a straight line; noise needs equal power. */
const TONAL = new Set(['lase', 'warn.lock', 'warn.locked', 'engine.whine']);

/** The same id and take always give the same samples. */
export function bake(id: string, take: number): Take {
  const t = RECIPES[id](new Rng(seedOf(id) + take * 7919), take);
  return metaOf(id)?.loop ? seamless(t, 0.5, 0.7, TONAL.has(id)) : id.startsWith('space.') ? t : Array.isArray(t) ? t : finish(t);
}
/** Menus first, so the first press is never late, then music, then the fight. */
export const jobs = (): [string, number][] => {
  const late = (id: string) => (id.startsWith('menu') ? 0 : id.startsWith('mus') ? 1 : /^(kill|gun|hit|engine|space|warn|wind)/.test(id) ? 2 : 3);
  const all: [string, number][] = [];
  const ids = [...Object.keys(SOUNDS), ...Object.keys(music)].sort((a, b) => late(a) - late(b));
  for (let k = 0; k < 5; k++) for (const id of ids) if (k < takesOf(id)) all.push([id, k]);
  return all.sort((a, b) => late(a[0]) - late(b[0]) || a[1] - b[1]);
};

export interface Bank { get(id: string, take: number): AudioBuffer | null; ready(): number; all: Promise<void> }
export function createBank(ctx: () => BaseAudioContext | null): Bank {
  const raw = new Map<string, Take>(), buffers = new Map<string, AudioBuffer>(), list = jobs();
  let done = 0, finished = () => {};
  const all = new Promise<void>((r) => (finished = r));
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
    w.onerror = (e) => { e.preventDefault(); w.terminate(); here(done); };
  } catch { here(0); }
  return {
    all, ready: () => done / list.length,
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
  };
}
