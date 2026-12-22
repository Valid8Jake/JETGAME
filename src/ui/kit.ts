/** Small DOM kit in the design's style. Every screen and the HUD use it, so they all look alike. */
export const INK = '#1c1730', CREAM = '#fff3d0', AMBER = '#ffb23e', MINT = '#8df5bd', RED = '#ff7a4d', PURPLE = '#c77dff', WALL = '#4a4478', DIM = '#3a3260', LILAC = '#cfc6e8';
export const PANEL = 'rgba(28,23,48,.9)', PLATE = 'rgba(28,23,48,.82)';
export const TITLE = "'Jersey 10','Trebuchet MS',sans-serif", MONO = "VT323,'Courier New',monospace";
type Style = Partial<Record<keyof CSSStyleDeclaration, string | number>>;
type Child = Node | string | null | undefined | false;
const UNITLESS = new Set(['opacity', 'zIndex', 'flex', 'lineHeight', 'fontWeight', 'flexGrow']);
/** Numbers become px, except line height and the like. */
export function css<T extends HTMLElement>(el: T, s: Style): T {
  for (const [k, v] of Object.entries(s)) (el.style as unknown as Record<string, string>)[k] = typeof v === 'number' && !UNITLESS.has(k) ? `${v}px` : String(v);
  return el;
}
export function h(tag: keyof HTMLElementTagNameMap, s: Style = {}, ...kids: Child[]): HTMLElement {
  const el = css(document.createElement(tag), s);
  for (const k of kids) if (k) el.append(k);
  return el;
}
/** Absolutely placed box, the way the design lays everything out. */
export const at = (s: Style, ...kids: Child[]) => h('div', { position: 'absolute', ...s }, ...kids);
export const title = (text: string, size: number, s: Style = {}) => h('div', { fontFamily: TITLE, fontSize: size, lineHeight: 1, ...s }, text);
export const mono = (text: string, size: number, s: Style = {}) => h('div', { fontFamily: MONO, fontSize: size, lineHeight: 1, ...s }, text);
/** Outlined text that sits on the 3D picture. */
export const SHADOW = `2px 2px 0 ${INK}, -1px 0 0 ${INK}, 0 -1px 0 ${INK}`;
export function button(label: string | Node, onClick: () => void, s: Style = {}, on = false): HTMLButtonElement {
  const b = h('button', {
    display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box', padding: '0 12px',
    fontFamily: TITLE, fontWeight: 400, fontSize: 30, height: 54, whiteSpace: 'nowrap',
    background: on ? AMBER : INK, color: on ? INK : CREAM, border: `3px solid ${CREAM}`, ...s,
  }, label) as HTMLButtonElement;
  b.type = 'button';
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on));
  b.onclick = onClick;
  return b;
}
export const bar = (value: number, colour: string, w = 220, height = 16) =>
  h('div', { width: w, height, border: `2px solid ${CREAM}`, background: INK }, h('div', { width: `${Math.max(0, Math.min(1, value)) * 100}%`, height: '100%', background: colour }));
/** Corner brackets round a target. */
export function brackets(size: number, colour: string): SVGSVGElement {
  const r = size / 2, k = r * 0.4, w = size >= 60 ? 3 : 2, p = r + 6;
  const d = `M${-r} ${-k}V${-r}H${-k}M${k} ${-r}H${r}V${-k}M${r} ${k}V${r}H${k}M${-k} ${r}H${-r}V${k}`;
  const t = document.createElement('template');
  t.innerHTML = `<svg aria-hidden="true" width="${p * 2}" height="${p * 2}" viewBox="${-p} ${-p} ${p * 2} ${p * 2}" style="position:absolute;left:${-p}px;top:${-p}px"><path d="${d}" fill="none" stroke="${INK}" stroke-width="${w + 4}"/><path d="${d}" fill="none" stroke="${colour}" stroke-width="${w}"/></svg>`;
  return t.content.firstElementChild as SVGSVGElement;
}
export const art = (name: string) => `${import.meta.env.BASE_URL}art/${name}.png`;
export const picture = (name: string, s: Style = {}) => at({ left: 0, top: 0, width: 1440, height: 810, backgroundImage: `url(${art(name)})`, backgroundSize: '100% 100%', imageRendering: 'pixelated', ...s });
