import type { App } from '@/contracts';
import { screens } from '@/engine/content';
import { codeName, FULL_KEY, fullKeyTaken, fullscreen } from '@/input';
import { AMBER, at, button, CREAM, h, INK, mono, PANEL, title, WALL } from '@/ui/kit';
/** Pieces the settings and control screens share, at the design's sizes. */
export type Css = Parameters<typeof h>[1];
export const svg = (markup: string): SVGSVGElement => { const t = document.createElement('template'); t.innerHTML = markup.trim(); return t.content.firstElementChild as SVGSVGElement; };
/** The plain purple wall. It runs past the stage so a wide or tall window never shows the paused game at the sides. */
export const wall = (root: HTMLElement) => { root.style.overflow = 'visible'; root.append(at({ inset: '-1440px -2880px', background: WALL })); };
export const heading = (text: string) => h('h1', { position: 'absolute', left: 40, top: 28, margin: 0, fontFamily: "'Jersey 10','Trebuchet MS',sans-serif", fontWeight: 400, fontSize: 56, lineHeight: 1, textShadow: `4px 4px 0 ${INK}`, whiteSpace: 'nowrap' }, text);
/** Opened from a paused match this goes back to it. */
export const menuButton = (app: App, right: number) => button(app.game ? 'Back' : 'Menu', () => (app.game ? app.back() : app.go('main')), { position: 'absolute', right, top: 28, width: 120, height: 54 });
export const panel = (s: Css, ...kids: (Node | null)[]) => at({ boxSizing: 'border-box', background: PANEL, border: `3px solid ${CREAM}`, ...s }, ...kids);
export const small = (label: string, onClick: () => void, s: Css = {}, on = false, tint = AMBER) => button(label, onClick, { height: 50, fontSize: 28, padding: 0, flex: 'none', ...(on ? { background: tint } : {}), ...s }, on);
export const tabs = (names: string[], now: number, pick: (i: number) => void, s: Css, each: Css, tint = AMBER) =>
  h('div', { display: 'flex', gap: 8, ...s }, ...names.map((n, i) => button(n, () => pick(i), { ...each, padding: 0, flex: 'none', ...(i === now ? { background: tint } : {}) }, i === now)));
/** Keys, PS5, DJI along the top. Goggles join when that screen exists. */
export function deviceTabs(app: App, now: string) {
  const all: [string, string][] = [['Mouse, keys', 'keys'], ['PS5', 'controller'], ['DJI', 'dji'], ['Goggles', 'goggles']];
  return at({ left: 400, top: 28, display: 'flex', gap: 6 }, ...all.filter(([, id]) => screens.has(id)).map(([n, id]) => button(n, () => { if (id !== now) app.go(id); }, { width: 130, height: 54, fontSize: 28, padding: 0 }, id === now)));
}
/** One row of "name < value >". */
export function stepper(name: string, value: string, step: (d: 1 | -1) => void, s: Css = {}, valueWidth = 90) {
  const arrow = (t: string, d: 1 | -1, label: string) => { const b = button(t, () => step(d), { width: 44, height: 40, fontSize: 28, padding: 0, flex: 'none' }); b.setAttribute('aria-label', `${label}, ${name}`); return b; };
  return h('div', { display: 'flex', alignItems: 'center', height: 48, ...s }, mono(name, 29, { flex: '1', whiteSpace: 'nowrap' }), arrow('<', -1, 'Less'), title(value, 28, { width: valueWidth, textAlign: 'center' }), arrow('>', 1, 'More'));
}
export const cap = (label: string, text: string) => h('div', { display: 'flex', alignItems: 'center', gap: 14, height: 48 },
  h('span', { flex: 'none', width: 104, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', background: CREAM, color: INK, fontFamily: "'Jersey 10','Trebuchet MS',sans-serif", fontSize: label.length > 9 ? 21 : 27, whiteSpace: 'nowrap' }, label), mono(text, 29));
export const axisRow = (k: string, v: string, d: string, colour: string, w: number) =>
  h('div', { display: 'flex', alignItems: 'center', gap: 16, height: 36, whiteSpace: 'nowrap' }, mono(k, 28, { width: 92 }), title(v, 34, { width: w, color: colour }), mono(d, 28));
/** Top right on the main menu and the pause screen. Null where the browser has no full screen, such as an iPhone. */
export function fullscreenButton(app: App): HTMLElement | null {
  if (!fullscreen.can) return null;
  const name = title('', 30), key = title(codeName({ code: FULL_KEY }, 'mouse'), 26, { padding: '2px 10px', background: CREAM, color: INK });
  const b = button(name, async () => { if (!(await fullscreen.toggle())) name.textContent = 'Use the mouse or key'; }, { position: 'absolute', right: 40, top: 28, height: 54, gap: 14, padding: '0 16px' });
  b.dataset.full = '';
  if (!fullKeyTaken(app.profile.settings)) b.append(key);
  const show = () => { if (!b.isConnected && name.textContent) { document.removeEventListener('fullscreenchange', show); return; } name.textContent = fullscreen.on ? 'Leave full screen' : 'Full screen'; };
  document.addEventListener('fullscreenchange', show);
  show();
  return b;
}
