/** Notices that a newer version of the game is online, so nobody plays on in an old tab without knowing. */
import { AMBER, button, INK } from '@/ui/kit';

/** Screens you can safely leave. Never offered during a match or on the way to the jet. */
const MENUS = new Set(['main', 'duel', 'net', 'trials', 'briefing', 'stuck']);
const EVERY = 60_000;

export interface Updates { /** Call when a screen opens. */ opened(id: string, root: HTMLElement): void }
/** `busy` is true while a friend is connected: a reload would drop the code. */
export function createUpdates(busy: () => boolean): Updates {
  const src = document.querySelector<HTMLScriptElement>('script[type=module][src*="index-"]')?.getAttribute('src');
  let stale = false, asked = -EVERY, shown: { id: string; root: HTMLElement } | null = null;
  const offer = () => {
    if (!stale || busy() || !shown?.root.isConnected || shown.root.querySelector('[data-update]')) return;
    const b = button('The game has updated. Reload', () => location.reload(), { position: 'absolute', left: 500, top: 0, width: 440, height: 44, padding: 0, fontSize: 26, background: AMBER, color: INK, zIndex: 6 });
    b.dataset.update = '';
    shown.root.append(b);
  };
  const ask = async () => {
    if (!src || stale || performance.now() - asked < EVERY) return;
    asked = performance.now();
    try {
      const r = await fetch(location.pathname, { cache: 'no-store' }), page = r.ok ? await r.text() : '';
      stale = page.includes('assets/index-') && !page.includes(src.split('/').pop()!);
    } catch { /* offline: play on */ }
    offer();
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && shown) void ask(); });
  return { opened(id, root) { shown = MENUS.has(id) ? { id, root } : null; if (shown) { offer(); void ask(); } } };
}
