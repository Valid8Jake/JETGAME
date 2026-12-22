import type { ScreenDef } from '@/contracts';
import { screens } from '@/engine/content';
import { at, button, CREAM, INK, SHADOW, title } from '../kit';
/** design/screens/Pause.dc.html over the live picture. */
const def: ScreenDef = {
  id: 'pause',
  mount(root, app) {
    const items: [string, () => void, string?][] = [
      ['Keep flying', () => app.pause(false)], ['Start again', () => app.restart()], ['Settings', () => app.go('settings'), 'settings'], ['Controls', () => app.go('keys'), 'keys'],
      ['Leave match', () => { app.quit(); app.go('main'); }],
    ];
    const list = items.filter(([, , need]) => !need || screens.has(need)).map(([t, f], i) => button(t, f, { width: 420, height: 68, fontSize: 38 }, i === 0));
    root.append(
      at({ inset: '-810px -1440px', background: 'rgba(28,23,48,.66)' }),
      title('Paused', 110, { position: 'absolute', left: 0, top: 92, width: 1440, textAlign: 'center', color: CREAM, textShadow: SHADOW }),
      at({ left: 510, top: 236, display: 'flex', flexDirection: 'column', gap: 12 }, ...list),
      at({ left: 0, width: 1440, bottom: 60, display: 'flex', justifyContent: 'center' }, at({ position: 'static', padding: '8px 18px', background: INK, fontSize: 29, lineHeight: 1 }, 'Playing online? The match keeps going, and your jet flies itself while you are here.')),
    );
    root.style.overflow = 'visible';
    const key = (e: KeyboardEvent) => { if (e.code === 'Escape') { e.preventDefault(); app.pause(false); } };
    addEventListener('keydown', key);
    list[0].focus({ preventScroll: true });
    return () => removeEventListener('keydown', key);
  },
};
export default def;
