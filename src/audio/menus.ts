/** Every menu makes a sound without asking: this listens to the page itself. */
import type { KnownSound } from './ids';
type Play = (id: KnownSound, o?: { pitch?: number; gain?: number }) => void;
const PRESS = 'button, [role=button], [role=tab], [role=switch], [role=radio], [role=option], a[href], select, input, [data-sound]';
/** What pressing this should sound like. */
export function pressSound(el: Element): KnownSound | 'none' {
  const own = el.closest('[data-sound]')?.getAttribute('data-sound');
  if (own) return own as KnownSound;
  if (el.matches(':disabled, [aria-disabled=true]')) return 'menu.denied';
  if (el.matches('[role=tab]')) return 'menu.tab';
  // Read after the press has been handled, so this is the new state.
  if (el.matches('[role=switch], input[type=checkbox]')) return ((el as HTMLInputElement).checked ?? el.getAttribute('aria-checked') === 'true') ? 'menu.on' : 'menu.off';
  if (/^\W*(back|cancel|close|leave|quit|exit|main menu)\b/i.test(el.textContent ?? '')) return 'menu.back';
  return 'menu.pick';
}
export function listenToMenus(play: Play, heard: () => boolean, now: () => number, flying: () => boolean): () => void {
  let moved = 0, typed = -1, spot: Element | null = null, pressed = -1;
  const find = (e: Event) => (e.target instanceof Element ? e.target.closest(PRESS) : null);
  // A screen that plays its own sound wins: ours waits for its handlers and then stays quiet.
  const press = (id: KnownSound | 'none') => { if (id !== 'none' && !heard()) play(id); pressed = now(); };
  const over = (e: Event) => {
    const el = find(e);
    if (!el || el === spot) { if (!el) spot = null; return; }
    spot = el;
    // A new screen puts the highlight somewhere by itself. Only a key press counts as moving it.
    if (e.type === 'focusin' && now() - typed > 0.1) return;
    if (now() - pressed < 0.15 || now() - moved < 0.03) return;
    moved = now();
    if (el.closest('[data-sound=none]')) return;
    play('menu.move');
  };
  const click = (e: Event) => { const el = find(e); if (el && !el.matches('input[type=range], input[type=text], select')) press(pressSound(el)); };
  const input = (e: Event) => { const el = e.target; if (el instanceof HTMLInputElement && el.type === 'range' && !el.closest('[data-sound=none]')) { const a = Number(el.min || 0), b = Number(el.max || 100); play('menu.slide', { pitch: 0.75 + 0.75 * ((Number(el.value) - a) / (b - a || 1)) }); } };
  const key = (e: KeyboardEvent) => { typed = now(); if (e.code === 'Escape' && !e.repeat) press(flying() ? 'menu.pause' : 'menu.back'); };
  // A disabled button swallows its click, so its knock comes from the pointer.
  const down = (e: Event) => { const el = find(e); if (el?.matches(':disabled')) press('menu.denied'); };
  const all: [string, (e: never) => void][] = [['pointerover', over], ['focusin', over], ['click', click], ['input', input], ['pointerdown', down]];
  for (const [t, f] of all) addEventListener(t, f as EventListener);
  // Early, so the time is known before a screen moves the highlight.
  addEventListener('keydown', key, true);
  return () => { for (const [t, f] of all) removeEventListener(t, f as EventListener); removeEventListener('keydown', key, true); };
}
