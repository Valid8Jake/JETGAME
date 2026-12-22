import type { WeaponId } from '@/contracts';
import { WEAPONS } from '@/combat/weapons';
import { AMBER, art, CREAM, h, INK, MINT, TITLE } from '@/ui/kit';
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
/** Outlined meter with a green fill. */
export function meter(width: number): { el: HTMLElement; set(v: number): void } {
  const fill = h('div', { height: '100%', width: 0, background: MINT, transition: 'width .2s steps(6)' });
  return { el: h('div', { width, height: 14, border: `2px solid ${CREAM}` }, fill), set: (v) => { fill.style.width = `${v * 100}%`; } };
}
