import type { ResultsParams, ScreenDef } from '@/contracts';
import { screens } from '@/engine/content';
import { AMBER, at, button, CREAM, h, MINT, mono, picture, RED, title } from '@/ui/kit';
/**
 * design/screens/Results.dc.html, for every mode. Params are ResultsParams, plus an optional
 * `again: { label, screen, params }` when flying again is more than a restart, such as an online rematch.
 */
type Go = { label: string; screen: string; params?: Record<string, unknown> };
const def: ScreenDef = {
  id: 'results',
  mount(root, app, params) {
    const p = params as unknown as Partial<ResultsParams> & { again?: Go }, heads = p.heads ?? [], rows = p.rows ?? [], big = String(p.title ?? (p.won ? 'You win' : 'You lose')), sub = String(p.sub ?? '');
    const two = heads.length > 1, cols = `1fr ${heads.map(() => (two ? '150px' : '240px')).join(' ')}`, rowH = Math.min(58, Math.floor(300 / Math.max(1, rows.length)));
    // Long titles, such as a level name and a medal, shrink to stay on the panel.
    const size = Math.min(104, Math.floor(1560 / Math.max(1, big.length + sub.length * 0.9)));
    const grid = (h1: number, line: boolean, kids: Node[]) => h('div', { display: 'grid', gridTemplateColumns: cols, height: h1, alignItems: 'center', fontSize: 32, whiteSpace: 'nowrap', ...(line ? { borderTop: '2px solid #5a5288', boxSizing: 'border-box' } : {}) }, ...kids);
    const table = at({ left: 48, top: 184, width: 664 },
      grid(50, false, [h('span'), ...heads.map((n, i) => title(n, 30, { color: i ? RED : MINT, overflow: 'hidden', textOverflow: 'ellipsis' }))]),
      ...rows.map((r) => grid(rowH, true, [mono(r.label, 32), ...heads.map((_, i) => mono(r.values[i] ?? '', 32))])));
    const big2 = (label: string, f: () => void, hot = false) => button(label, f, { height: 72, fontSize: p.next ? 30 : 34, padding: 0, minWidth: 0 }, hot);
    const go = (g: Go) => app.go(g.screen, g.params);
    const again = big2(p.again?.label ?? 'Fly again', () => {
      if (p.again) go(p.again);
      // Only the host can start a level for two. The guest waits in the lobby, which starts with them.
      else if (app.session.role === 'guest' && two) app.go('net', { mode: 'strike' });
      else app.restart();
    }, true);
    // The host went first: fly along.
    const offStart = !p.again && app.session.role === 'guest' ? app.session.onStart((s) => void app.play(s)) : null;
    const buttons = at({ left: 48, bottom: 44, width: 664, display: 'grid', gridTemplateColumns: p.next ? '1.2fr 1.1fr 1fr .8fr' : '1.4fr 1fr 1fr', gap: 12 }, again,
      p.next ? big2(p.next.label, () => go(p.next!)) : null,
      big2('Change jet', () => app.go(screens.has('hangar') ? 'hangar' : 'main')),
      big2('Menu', () => { app.session.leave(); app.go('main'); }));
    root.append(picture('cobra'), at({ left: 0, top: 0, width: 760, height: 810, background: 'rgba(28,23,48,.93)' }),
      at({ left: 48, top: 40, width: 690, height: 104, display: 'flex', alignItems: 'center', gap: 60, whiteSpace: 'nowrap' }, h('h1', { margin: 0, fontFamily: "'Jersey 10','Trebuchet MS',sans-serif", fontWeight: 400, fontSize: size, lineHeight: 1, color: p.won === false ? CREAM : AMBER }, big), mono(sub, size)),
      table);
    if (p.best) root.append(at({ left: 48, top: 548, width: 664, boxSizing: 'border-box', padding: '14px 20px', border: `3px solid ${MINT}` }, title('Best moment', 32, { color: MINT }), mono(p.best, 28, { marginTop: 6 })));
    root.append(buttons);
    const head = root.querySelector('h1')!.parentElement!, words = [...head.children] as HTMLElement[];
    for (let s = size; head.scrollWidth > head.clientWidth && s > 40; s -= 4) for (const w of words) w.style.fontSize = `${s}px`;
    app.sound.play(p.won === false ? 'ui-lose' : 'ui-win');
    again.focus({ preventScroll: true });
    // Back from here is the menu, and lets go of the friend the same way the button does.
    const key = (e: KeyboardEvent) => { if (e.code === 'Escape') { e.preventDefault(); app.session.leave(); app.go('main'); } };
    addEventListener('keydown', key);
    return () => { removeEventListener('keydown', key); offStart?.(); };
  },
};
export default def;
