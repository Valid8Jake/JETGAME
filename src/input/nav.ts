import { host } from './host';
import type { PadState } from './pads';
/** Works every menu with arrow keys or a controller, whoever wrote the screen: move, pick, back. Also the menu sounds. */
export interface Nav { enable(on: boolean): void; hush(on: boolean): void; dispose(): void }
type Dir = 'up' | 'down' | 'left' | 'right';
const KEY: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
const PAD: [string, Dir][] = [['Pad12', 'up'], ['Pad13', 'down'], ['Pad14', 'left'], ['Pad15', 'right']];
const FIRST = 380, NEXT = 110;
type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;
/** Index of the best box in a direction, or -1: nearest along the way, with a penalty for being off to the side. */
export function pickNext(from: Box, to: Box[], dir: Dir): number {
  let best = -1, low = Infinity;
  const fx = (from.left + from.right) / 2, fy = (from.top + from.bottom) / 2, flat = dir === 'left' || dir === 'right', sign = dir === 'right' || dir === 'down' ? 1 : -1;
  to.forEach((b, i) => {
    const x = (b.left + b.right) / 2, y = (b.top + b.bottom) / 2, along = (flat ? x - fx : y - fy) * sign;
    if (along < 4) return;
    const gap = flat ? Math.max(0, b.top - from.bottom, from.top - b.bottom) : Math.max(0, b.left - from.right, from.left - b.right);
    const score = along + (gap ? 200 + gap * 4 : 0) + Math.abs(flat ? y - fy : x - fx) * 0.3;
    if (score < low) { low = score; best = i; }
  });
  return best;
}
export function createNav(pads: () => PadState[], used: (id: PadState['kind'] | 'mouse') => void): Nav {
  let on = true, quiet = 0, raf = 0, was = new Set<string>(), seeded = false, dir: Dir | null = null, at = 0, spot: DOMRect | null = null, keyed = false;
  const css = document.createElement('style');
  css.textContent = `
    html[data-nav] #stage :is(button, a, input, select):focus { outline: 4px solid var(--amber); outline-offset: 2px; }
    html[data-nav] #stage button.on:focus { outline-color: var(--cream); }
    /* Colour-blind colours: red against green becomes orange against blue. Cream, ink and lilac stay close to what they were. */
    html[data-palette=cb] #stage { filter: url(#cb); }
    html[data-input=touch] #stage [data-hud] [data-plate] { visibility: hidden; }`;
  document.head.append(css);
  const holder = document.createElement('div');
  holder.innerHTML = CB; holder.setAttribute('aria-hidden', 'true'); holder.style.cssText = 'position:absolute;width:0;height:0';
  document.body.append(holder);

  const screen = () => { const all = document.querySelectorAll<HTMLElement>('#stage .screen'); return all[all.length - 1] ?? null; };
  const list = (s: HTMLElement) => [...s.querySelectorAll<HTMLElement>('button, a[href], input, select, [tabindex="0"]')].filter((e) => !(e as HTMLButtonElement).disabled && e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden');
  const sound = (id: string) => host()?.sound.play(id);
  const focus = (e: HTMLElement) => { e.focus({ preventScroll: false }); spot = e.getBoundingClientRect(); };
  const current = (s: HTMLElement) => { const a = document.activeElement as HTMLElement | null; return a && a !== document.body && s.contains(a) ? a : null; };
  /** There is always one highlighted button. A redrawn screen gets the one nearest to where you were. */
  const ensure = () => {
    const s = screen();
    if (!s || !keyed) return;
    const c = current(s);
    if (c) { spot = c.getBoundingClientRect(); return; }
    const l = list(s);
    if (!l.length) return;
    const p = s === lastScreen ? spot : null, far = (e: HTMLElement) => { const b = e.getBoundingClientRect(); return p ? Math.hypot(b.left - p.left, b.top - p.top) : 0; };
    focus(p ? l.reduce((a, b) => (far(b) < far(a) ? b : a)) : (l.find((e) => e.classList.contains('on')) ?? l[0]));
    lastScreen = s;
  };
  let lastScreen: HTMLElement | null = null;
  const show = (v: boolean) => { keyed = v; if (v) document.documentElement.dataset.nav = ''; else delete document.documentElement.dataset.nav; };
  const move = (d: Dir) => {
    const s = screen();
    if (!s) return;
    show(true);
    const c = current(s);
    if (!c) { ensure(); return; }
    const l = list(s).filter((e) => e !== c), i = pickNext(c.getBoundingClientRect(), l.map((e) => e.getBoundingClientRect()), d);
    lastScreen = s;
    if (i >= 0) { focus(l[i]); sound('ui-move'); }
  };
  /** Escape first goes to the screen. If it did nothing with it, go one step back. */
  const back = (send: boolean) => {
    const s = screen();
    if (!s) return;
    const e = send ? new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }) : null;
    if (e) { (e as unknown as { nav: boolean }).nav = true; (document.activeElement ?? document.body).dispatchEvent(e); }
    return after(s, e);
  };
  const after = (s: HTMLElement, e: Event | null) => {
    if (e?.defaultPrevented || screen() !== s || !on) return;
    if (s.dataset.screen === 'main') return;
    sound('ui-back'); host()?.back();
  };
  const kd = (e: KeyboardEvent) => {
    if (!on || quiet || (e as unknown as { nav?: boolean }).nav) return;
    const t = e.target as HTMLElement, typing = t?.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'button';
    if (e.code === 'Tab') { show(true); return; }
    if (e.code === 'Escape') { const s = screen(); if (s) setTimeout(() => after(s, e)); return; }
    const d = KEY[e.code];
    if (!d || (typing && (d === 'left' || d === 'right')) || e.defaultPrevented) return;
    e.preventDefault(); used('mouse'); move(d);
  };
  const pm = (e: PointerEvent) => { if (on && keyed && (Math.abs(e.movementX) + Math.abs(e.movementY) > 3 || e.type === 'pointerdown')) show(false); };
  // A part marked data-sounds makes its own.
  const click = (e: MouseEvent) => { if (on && !quiet && (e.target as Element)?.closest?.('#stage button') && !(e.target as Element).closest('[data-sounds]')) sound('ui-pick'); };
  const wake = () => { void host()?.sound.unlock(); };
  const look = (now: number) => {
    raf = requestAnimationFrame(look);
    if (!on || document.hidden) return;
    const down = new Set<string>();
    let lx = 0, ly = 0, kind: PadState['kind'] | null = null;
    for (const p of pads()) { p.down.forEach((c) => down.add(c)); if (Math.abs(p.axes[0]) > Math.abs(lx)) lx = p.axes[0]; if (Math.abs(p.axes[1]) > Math.abs(ly)) ly = p.axes[1]; if (p.down.size || Math.hypot(p.axes[0], p.axes[1]) > 0.4) kind = p.kind; }
    // A DJI stick can rest off centre, so there only the buttons work the menus.
    if (kind === 'dji') lx = ly = 0;
    if (!seeded || quiet) { was = down; seeded = true; dir = null; if (!quiet) ensure(); return; }
    const hit = (c: string) => down.has(c) && !was.has(c);
    const d: Dir | null = PAD.find(([c]) => down.has(c))?.[1] ?? (Math.max(Math.abs(lx), Math.abs(ly)) > 0.4 ? (Math.abs(lx) > Math.abs(ly) ? (lx > 0 ? 'right' : 'left') : ly > 0 ? 'down' : 'up') : null);
    if (kind && (d || [...down].some(hit))) { used(kind); show(true); wake(); }
    if (d !== dir) { dir = d; at = now + FIRST; if (d) move(d); } else if (d && now > at) { at = now + NEXT; move(d); }
    const pick = hit('Pad0'), no = hit('Pad1') || hit('Pad9');
    was = down;
    ensure();
    if (pick) { const s = screen(); (s && current(s))?.click(); } else if (no) back(true);
  };
  addEventListener('keydown', kd); addEventListener('pointermove', pm); addEventListener('pointerdown', pm); addEventListener('click', click, true);
  addEventListener('pointerdown', wake); addEventListener('keydown', wake);
  raf = requestAnimationFrame(look);
  return {
    enable(v) { on = v; seeded = false; },
    // Give the page a moment after listening, so the key that was bound does not also press something.
    hush(v) { quiet += v ? 1 : 0; if (!v) setTimeout(() => { quiet = Math.max(0, quiet - 1); seeded = false; }, 60); },
    dispose() {
      cancelAnimationFrame(raf); css.remove(); holder.remove();
      removeEventListener('keydown', kd); removeEventListener('pointermove', pm); removeEventListener('pointerdown', pm); removeEventListener('click', click, true); removeEventListener('pointerdown', wake); removeEventListener('keydown', wake);
    },
  };
}
const CB = '<svg width="0" height="0"><filter id="cb" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="1 0 0 0 0  .2 .8 0 0 0  -.9 .9 1 0 0  0 0 0 1 0"/></filter></svg>';
