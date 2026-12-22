import type { ScreenDef } from '@/contracts';
import { guard } from '../hangar/flow';
import { AMBER, at, button, CREAM, h, INK, PANEL, picture, title } from '@/ui/kit';
/** Shown when the engines are running but the flight would not load. */
const def: ScreenDef = {
  id: 'stuck',
  mount(root, app) {
    const again = button('Try again', () => { guard(app); app.restart(); }, { height: 66, fontSize: 34, background: AMBER, color: INK, border: 'none' }, true);
    const text = h('div', { fontSize: 30, lineHeight: 1.1 }, 'The flight would not load. Your jet and weapons are kept. If trying again does not help, reload to get the newest version of the game.');
    text.setAttribute('role', 'alert');
    root.append(picture('seat'), at({ left: 420, top: 220, width: 600, boxSizing: 'border-box', padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 16, background: PANEL, border: `3px solid ${CREAM}` },
      title('Engines on, but no take-off', 46, { color: AMBER }), text, again, button('Reload the game', () => location.reload(), { height: 58 }), button('Menu', () => app.go('main'), { height: 58 })));
    again.focus({ preventScroll: true });
  },
};
export default def;
