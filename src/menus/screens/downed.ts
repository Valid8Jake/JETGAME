import type { ScreenDef } from '@/contracts';
import { at, h, INK, mono, RED, SHADOW, title } from '@/ui/kit';
/**
 * design/screens/Downed.dc.html, for stage one: shot down in the strike and waiting to be back in the air. It lies over the
 * running match, so a mode opens it with app.go('downed', { seconds: 10, mate: 'Player 2' }) and it closes itself.
 * The part on foot in the snow comes with strike part 2.
 */
const def: ScreenDef = {
  id: 'downed',
  mount(root, app, params) {
    const g = app.game, start = g?.time ?? 0, wait = Number(params.seconds ?? 10), mate = params.mate ? String(params.mate) : '';
    const left = h('span', {}, ''), fill = h('div', { height: '100%', background: '#8df5bd' });
    root.style.pointerEvents = 'none';
    root.append(
      title('YOU ARE DOWN', 72, { position: 'absolute', left: 0, top: 28, width: 1440, textAlign: 'center', color: RED, textShadow: SHADOW }),
      at({ left: 0, width: 1440, top: 106, display: 'flex', justifyContent: 'center' }, mono(mate ? `${mate} is still flying. You come back behind them` : 'You come back in a moment', 30, { padding: '5px 16px', background: INK })),
      at({ right: 32, bottom: 28, width: 260, height: 156, boxSizing: 'border-box', padding: '14px 18px', background: INK, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 10 }, mono('BACK IN THE AIR', 24), h('div', { width: 220, height: 16, border: '2px solid #fff3d0', background: INK }, fill), h('div', { fontSize: 30, lineHeight: 1 }, left)));
    let raf = 0;
    const tick = () => {
      // The match clock, so a pause stops the wait too.
      const t = (app.game?.time ?? start) - start;
      left.textContent = `${Math.max(0, Math.ceil(wait - t))} S`; fill.style.width = `${Math.min(1, t / Math.max(0.1, wait)) * 100}%`;
      if (t >= wait || !app.game || app.game !== g) { if (app.game && !root.dataset.closed) { root.dataset.closed = '1'; app.back(); } return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  },
};
export default def;
