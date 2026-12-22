import type { App, Goggles } from '@/contracts';
import { allPads } from '@/input';
import { INK } from '@/ui/kit';
import { Head } from './head';
import { createLink } from './link';
import { createReadouts } from './readouts';

/** Goggles choices, kept on this device next to the profile. */
export interface GogglesOptions { v: 1; steady: boolean; flipTurn: boolean; flipTilt: boolean }
/** What the Goggles screen needs on top of the shared contract. */
export interface GogglesKit extends Goggles {
  options: GogglesOptions; save(): void;
  /** The helper is running on this computer. */
  readonly helper: boolean;
  /** Listen for head movement without the goggles picture, to check it. Returns a stop. */
  watch(): () => void;
  /** Full screen, cockpit view. Call from a click or key, or the browser refuses full screen. */
  open(): Promise<void>;
  close(): void;
}
const KEY = 'low-level/goggles/1';
/** A still menu this long is dimmed, because a still picture can wear the goggles' screens. */
const DIM_AFTER = 60_000;
const load = (): GogglesOptions => {
  const o: GogglesOptions = { v: 1, steady: false, flipTurn: false, flipTilt: false };
  try { const p = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (p?.v === 1) for (const k of ['steady', 'flipTurn', 'flipTilt'] as const) if (typeof p[k] === 'boolean') o[k] = p[k]; } catch { /* unreadable: defaults */ }
  return o;
};
type EscLock = { keyboard?: { lock?(keys: string[]): Promise<void>; unlock?(): void } };

export function createGoggles(app: App): GogglesKit {
  const options = load(), head = new Head(options), link = createLink((s) => head.feed(s, performance.now()));
  let on = false, watching = 0, raf = 0, escLocked = false, wasFull = false, still = 0, pads = '', readouts: ReturnType<typeof createReadouts> | null = null, shade: HTMLElement | null = null;
  const awake = () => { still = performance.now(); if (shade) shade.style.display = 'none'; };

  const loop = () => {
    raf = on || watching ? requestAnimationFrame(loop) : 0;
    const now = performance.now();
    head.tick(now);
    if (!on) return;
    readouts?.show(app.game);
    const p = allPads().map((g) => g.buttons.map((b) => (b.pressed ? 1 : 0)).join('') + g.axes.map((a) => Math.round(a * 4))).join();
    if (p !== pads) { pads = p; awake(); }
    if (!document.querySelector('#stage .screen')) still = now;
    if (shade) shade.style.display = now - still > DIM_AFTER ? '' : 'none';
  };
  const run = () => { link.want(on || watching > 0); if (!raf) loop(); };

  const full = async () => {
    if (document.fullscreenElement) return;
    try {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      // With Esc held back from the browser it pauses the game as usual. Holding it still leaves full screen.
      const k = (navigator as EscLock).keyboard;
      escLocked = !!k?.lock && (await k.lock(['Escape']).then(() => true, () => false));
    } catch { /* refused: the picture still works in the window */ }
  };
  // Where Esc cannot be held back it also ends full screen, so the next click or key goes back in.
  const again = (e: Event) => { awake(); if (on && wasFull && !document.fullscreenElement && (e as KeyboardEvent).code !== 'Escape') void full(); };
  const left = () => { if (document.fullscreenElement) wasFull = true; else if (on && wasFull && escLocked) kit.close(); };
  // In a match the key binding does this. Menus have no bindings.
  const home = (e: KeyboardEvent) => { if (e.code === 'Home' && !app.game && (on || watching)) { e.preventDefault(); head.recentre(); } };
  document.addEventListener('fullscreenchange', left);
  addEventListener('keydown', home);

  const kit: GogglesKit = {
    options, pose: head.pose,
    get on() { return on; },
    set on(v) {
      if (v === on) return;
      on = v;
      const f = v ? addEventListener : removeEventListener;
      f('pointerdown', again); f('keydown', again); f('pointermove', awake);
      if (v) {
        const stage = document.querySelector<HTMLElement>('#stage');
        if (stage) readouts ??= createReadouts(stage);
        if (!shade) { shade = document.createElement('div'); Object.assign(shade.style, { position: 'fixed', inset: '0', background: INK, opacity: '.8', pointerEvents: 'none', display: 'none', zIndex: '9' }); shade.dataset.shade = ''; document.body.append(shade); }
        awake(); head.recentre();
      } else { readouts?.show(null); if (shade) shade.style.display = 'none'; }
      run();
    },
    get steady() { return options.steady; },
    set steady(v) { options.steady = v; },
    get helper() { return link.open; },
    recentre() { head.recentre(); },
    save() { try { localStorage.setItem(KEY, JSON.stringify(options)); } catch { /* private window */ } },
    watch() { watching++; run(); let done = false; return () => { if (!done) { done = true; watching--; run(); } }; },
    async open() { wasFull = false; kit.on = true; await full(); },
    close() {
      kit.on = false; wasFull = false;
      if (escLocked) (navigator as EscLock).keyboard?.unlock?.();
      escLocked = false;
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    },
  };
  return kit;
}
