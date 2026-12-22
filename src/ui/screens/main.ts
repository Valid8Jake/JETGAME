import type { ScreenDef } from '@/contracts';
import { SPECS } from '@/flight/specs';
import { screens } from '@/engine/content';
import { fullscreenButton } from '@/menus/controls/parts';
import { AMBER, at, CREAM, h, INK, MONO, picture, title } from '../kit';
/** design/screens/Main.dc.html, cut down to stage one. Buttons for screens that do not exist yet say so. */
const def: ScreenDef = {
  id: 'main',
  mount(root, app, params) {
    const fly = () => void app.play({ mode: 'free', map: 'islands', seed: 7, me: 'p1', players: [{ id: 'p1', team: 'blue', loadout: app.profile.loadout, bot: false }] });
    const items: [string, string, string][] = [
      ['Carrier strike', 'Solo or 2-player', 'briefing'], ['Compound raid', 'Solo or 2-player', 'raid'], ['1v1', 'Mate or bot', 'duel'], ['Bot fights', 'Solo or 2-player', 'bots'], ['Time trials', '20 levels, easy to brutal', 'trials'],
      ['Loadout', `${Object.values(SPECS).filter((s) => s.stage1).length} jets, guns, weapons`, 'hangar'], ['Settings', 'Keys, sound, screen', 'settings'],
    ];
    const note = at({ left: 64, bottom: 18, fontSize: 26, lineHeight: 1 }, String(params.message ?? ''));
    note.setAttribute('role', 'status');
    // Until the trials exist, the menu offers a plain test flight.
    if (!screens.has('trials')) items.unshift(['Test flight', 'Arrows or mouse to steer', '']);
    // Seven rows still clear the title.
    const tight = items.length > 6, list = items.map(([name, sub, to], i) => {
      const b = h('button', { display: 'flex', alignItems: 'center', justifyContent: 'space-between', boxSizing: 'border-box', width: 470, height: tight ? 56 : 64, padding: '0 22px', background: i ? INK : AMBER, color: i ? CREAM : INK, border: `3px solid ${i ? CREAM : INK}` }, title(name, 40), h('span', { fontSize: 26, fontFamily: MONO }, sub));
      b.onclick = () => { if (!to) fly(); else if (screens.has(to)) app.go(to); else note.textContent = `${name} is not built yet. Try the test flight.`; };
      return b;
    });
    root.append(
      picture('main'),
      h('h1', { position: 'absolute', left: 64, top: 56, margin: 0, fontFamily: "'Jersey 10','Trebuchet MS',sans-serif", fontWeight: 400, fontSize: 136, lineHeight: 0.86, color: CREAM, textShadow: `6px 6px 0 ${INK}`, whiteSpace: 'pre' }, 'LOW\nLEVEL'),
      at({ left: 64, bottom: 56, display: 'flex', flexDirection: 'column', gap: tight ? 7 : 10 }, ...list), note, fullscreenButton(app) ?? '',
    );
    list[0].focus({ preventScroll: true });
  },
};
export default def;
