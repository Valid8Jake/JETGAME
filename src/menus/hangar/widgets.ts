import type { GunId, Skin, WeaponId } from '@/contracts';
import { WEAPONS } from '@/combat/weapons';
import { AMBER, art, CREAM, h, INK, LILAC, MINT, RED, TITLE } from '@/ui/kit';
export const FRAME = `3px solid ${CREAM}`, GLASSY = 'rgba(28,23,48,.9)';
/** Selected look used by every pick-one button in the design. */
export function mark(b: HTMLElement, on: boolean) { b.style.background = on ? AMBER : INK; b.style.color = on ? INK : CREAM; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
export function pick(onClick: () => void, s: Parameters<typeof h>[1], ...kids: Parameters<typeof h>[2][]) {
  const b = h('button', { boxSizing: 'border-box', background: INK, color: CREAM, border: FRAME, fontFamily: TITLE, fontWeight: 400, ...s }, ...kids) as HTMLButtonElement;
  b.type = 'button'; b.onclick = onClick;
  return b;
}
/** Cell from the weapon sheet at the design's two sizes. */
export function icon(id: WeaponId, w: number, ht: number, s: Parameters<typeof h>[1] = {}) {
  const c = WEAPONS[id].cell;
  return h('span', { backgroundColor: '#6a6488', width: w, height: ht, flex: 'none', backgroundImage: `url(${art('weapons')})`, backgroundSize: `${w * 5}px ${ht * 2}px`, backgroundPosition: `-${(c % 5) * w}px -${Math.floor(c / 5) * ht}px`, imageRendering: 'pixelated', ...s });
}
/** Three colours of a paint job. */
export const swatch = (s: Skin) => h('span', { display: 'flex', flex: 'none', border: `2px solid ${INK}`, outline: `1px solid ${CREAM}` }, ...[s.main, s.second, s.tips].map((c) => h('span', { width: 22, height: 30, background: c })));
/** Our own little drawings of the guns, on the same plate as the weapons. Units: 75 x 33 pixels. */
export function gunIcon(id: GunId, w: number, ht: number): HTMLElement {
  const r = (x: number, y: number, a: number, b: number, c: string) => `<rect x="${x}" y="${y}" width="${a}" height="${b}" fill="${c}"/>`;
  const barrel = (x: number, y: number, a: number, b = 3) => r(x, y, a, b, '#8f93a8') + r(x, y, a, 1, '#f7e9dc') + r(x, y + b - 1, a, 1, '#2f2f42');
  const body = (x: number, y: number, a: number, b: number, c: string, lit: string) => r(x, y, a, b, INK) + r(x + 1, y + 1, a - 2, b - 2, c) + r(x + 1, y + 1, a - 2, 2, lit);
  const art = {
    vulcan: barrel(8, 11, 36) + barrel(8, 15, 36) + barrel(8, 19, 36) + r(6, 10, 4, 13, INK) + r(24, 9, 4, 15, INK) + r(25, 10, 2, 13, '#f0a040') + body(42, 7, 20, 19, '#5d6478', '#8f93a8') + body(60, 10, 9, 13, '#3a3c4e', '#5d6478') + r(47, 25, 9, 4, '#f0c040'),
    heavy: barrel(3, 14, 42, 6) + r(2, 11, 7, 12, INK) + r(3, 12, 5, 10, '#5d6478') + r(28, 12, 4, 10, INK) + body(42, 8, 27, 17, '#6c7c3c', '#9aac58') + r(48, 24, 13, 6, INK) + r(49, 24, 11, 5, '#e8502e'),
    twin: barrel(12, 9, 34) + barrel(12, 20, 34) + r(10, 7, 4, 7, INK) + r(10, 18, 4, 7, INK) + body(43, 5, 14, 11, '#b9744c', '#f0a040') + body(43, 17, 14, 11, '#b9744c', '#f0a040') + body(55, 8, 14, 17, '#3a3c4e', '#5d6478'),
  }[id];
  const box = h('span', { display: 'block', flex: 'none', width: w, height: ht, background: '#6a6488' });
  box.innerHTML = `<svg aria-hidden="true" width="${w}" height="${ht}" viewBox="0 0 75 33" shape-rendering="crispEdges" style="display:block">${art}</svg>`;
  return box;
}
/** One stat out of 6, with what is on the jet now marked, and the difference in words so that it reads without colour. */
export function compare(label: string, v: number, now: number, width: number): HTMLElement {
  const d = v - now, low = Math.min(v, now), part = (n: number, colour: string) => h('span', { width: `${(n / 6) * 100}%`, height: '100%', background: colour });
  return h('div', { width, fontSize: 25, lineHeight: 1 },
    h('div', { display: 'flex', justifyContent: 'space-between' }, label, h('span', { color: d > 0 ? MINT : d < 0 ? RED : LILAC }, d > 0 ? `+${d}` : d < 0 ? `${d}` : '')),
    h('div', { display: 'flex', marginTop: 5, height: 16, border: `2px solid ${CREAM}`, background: INK }, part(low, CREAM), part(Math.abs(d), d > 0 ? MINT : RED)));
}
