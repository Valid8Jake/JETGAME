/** Bot fights, laid out like design/screens/Duel.dc.html: who flies with you, how good the bots are, which map, then fight. */
import type { App, Loadout, MapId, MatchSetup, ScreenDef, Settings } from '@/contracts';
import { screens } from '@/engine/content';
import { SPECS } from '@/flight';
import { WAVES, WINGMAN } from '@/modes/bots';
import { AMBER, at, button, CREAM, h, INK, MINT, mono, PANEL, picture, RED, title, TITLE } from '@/ui/kit';

const MAPS: [MapId, string][] = [['islands', 'Islands'], ['canyon', 'Canyon'], ['snow', 'Snow']];
const SKILLS: [Settings['difficulty'], string, string][] = [
  ['easy', 'Easy', 'Slow to react, and they come at you one at a time.'], ['normal', 'Normal', 'Sharp enough. Two at a time.'], ['ace', 'Ace', 'They rarely miss, and they all come at once.'],
];
const SEED = 7;
/** Kept while you visit the hangar and between fights. */
const pick = { map: 'islands' as MapId };
const setupFor = (app: App): MatchSetup => ({
  mode: 'bots', map: pick.map, seed: SEED, me: 'p1',
  players: [{ id: 'p1', team: 'blue', loadout: { ...app.profile.loadout, callsign: app.profile.callsign || app.profile.loadout.callsign }, bot: false }, { id: 'finch', team: 'blue', loadout: WINGMAN, bot: true }],
});

const def: ScreenDef = {
  id: 'bots',
  mount(root, app, params) {
    // Still connected to a mate: the lobby is where you both are.
    const lobby = () => app.go('net', { mode: 'bots', back: 'bots', setup: { map: pick.map, seed: SEED } });
    const fight = () => {
      const setup = setupFor(app), s = app.profile.settings;
      if (!screens.has('walkout') || s.walk === 'skip' || (s.walk === 'first' && app.profile.walked)) return void app.play(setup);
      app.go('walkout', { setup, done: (l: Loadout) => void app.play({ ...setup, players: [{ ...setup.players[0], loadout: l }, setup.players[1]] }) });
    };
    const plate = (x: number, y: number, colour: string, name: string, line: string) => at({ left: x, top: y, padding: '8px 16px', background: INK, border: `3px solid ${colour}`, whiteSpace: 'nowrap' }, title(name, 30, { color: colour }), mono(line, 26, { marginTop: 4 }));
    const key = <T extends HTMLElement>(k: string, el: T) => { el.dataset.k = k; return el; };
    const panel = at({ left: 32, right: 32, bottom: 28, padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14, background: PANEL, border: `3px solid ${CREAM}` });
    const line = mono('', 32), note = mono(String(params.message ?? ''), 26, { color: RED });
    line.setAttribute('aria-live', 'polite'); note.setAttribute('role', 'status');

    function draw() {
      const focus = (document.activeElement as HTMLElement | null)?.dataset?.k, skill = app.profile.settings.difficulty;
      const skills = h('div', { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }, ...SKILLS.map(([id, n]) => key(id, button(n, () => { app.profile.settings.difficulty = id; app.save(); draw(); }, { height: 62, padding: '0 6px' }, skill === id))));
      line.textContent = SKILLS.find(([id]) => id === skill)![2];
      const maps = MAPS.map(([id, n]) => key(id, button(n, () => { pick.map = id; draw(); }, { fontSize: 28, height: 56, width: 116, padding: 0, ...(pick.map === id ? { background: MINT } : {}) }, pick.map === id)));
      const go = key('fight', button('Fight', fight, { width: 150, height: 56, fontSize: 34, marginLeft: 12, border: 'none', background: AMBER, color: INK }));
      panel.replaceChildren(skills, h('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24 }, line, h('div', { display: 'flex', gap: 8 }, ...maps, go)));
      if (focus) root.querySelector<HTMLElement>(`[data-k="${focus}"]`)?.focus({ preventScroll: true });
    }
    const menu = () => { app.session.leave(); app.go('main'); };
    const small = { position: 'absolute', height: 46, fontSize: 26 };
    root.append(
      picture('duel'),
      h('h1', { position: 'absolute', left: 48, top: 30, margin: 0, fontFamily: TITLE, fontWeight: 400, fontSize: 96, lineHeight: 1, color: CREAM, textShadow: `6px 6px 0 ${INK}` }, 'Bot fights'),
      mono(`Clear all ${WAVES.solo.length} waves to win.`, 28, { position: 'absolute', left: 48, top: 134, padding: '5px 12px', background: INK }),
      plate(48, 190, MINT, app.profile.callsign || 'Player 1', `${SPECS[app.profile.loadout.jet].name}, ready`),
      plate(400, 190, MINT, 'Finch, bot wingman', `${SPECS[WINGMAN.jet].name}, ready`),
      at({ left: 48, top: 540 }, note), panel, key('menu', button('Menu', menu, { position: 'absolute', right: 40, top: 28, width: 120 })),
    );
    if (screens.has('hangar')) root.append(key('jet', button('Change jet', () => app.go('hangar', { pick: true }), { ...small, left: 48, top: 284 })));
    if (screens.has('net')) root.append(key('mate', button('Fly with a mate instead', lobby, { ...small, left: 400, top: 284 })));
    draw();
    root.querySelector<HTMLElement>('[data-k="fight"]')?.focus({ preventScroll: true });
    const keys = (e: KeyboardEvent) => { if (e.code === 'Escape' && !e.defaultPrevented) { e.preventDefault(); menu(); } };
    addEventListener('keydown', keys);
    return () => removeEventListener('keydown', keys);
  },
};
export default def;
