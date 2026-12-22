/** The way into the compound raid: what happens, who is coming, go. Laid out like the strike's briefing, over the design's first raid picture. */
import type { App, MatchSetup, ScreenDef } from '@/contracts';
import { screens } from '@/engine/content';
import { heliLoadout, WREN } from '@/modes/raid';
import { BRIEF } from '@/raid/story';
import { AMBER, at, button, CREAM, h, INK, LILAC, MINT, mono, PANEL, picture, RED, title, TITLE } from '@/ui/kit';
import { SITE } from '@/world/compound';

export function soloRaid(app: App): MatchSetup {
  const l = { ...app.profile.loadout, callsign: app.profile.callsign || app.profile.loadout.callsign };
  return { mode: 'raid', map: SITE.level.map, seed: SITE.level.seed, me: 'p1', players: [{ id: 'p1', team: 'blue', loadout: heliLoadout(l), bot: false }, { id: 'mate', team: 'blue', loadout: WREN, bot: true }] };
}
const def: ScreenDef = {
  id: 'raid',
  mount(root, app, params) {
    const steps = BRIEF.map(([name, sub], i) => h('div', { display: 'flex', alignItems: 'center', gap: 18, height: 62 },
      h('span', { flex: 'none', width: 46, height: 46, display: 'flex', alignItems: 'center', justifyContent: 'center', background: AMBER, color: INK, fontSize: 34 }, String(i + 1)),
      h('div', { display: 'flex', flexDirection: 'column', gap: 2 }, title(name, 32), mono(sub, 26, { color: LILAC }))));
    const box = { padding: '14px 18px', boxSizing: 'border-box' };
    const words = (name: string, line: string, colour: string) => [title(name, 30, { lineHeight: 'normal' }), h('div', { fontSize: 26, color: colour }, line)];
    const mine = h('div', { ...box, border: `3px solid ${MINT}` }, ...words(app.profile.callsign || 'Player 1', 'Black Hawk, ready', MINT));
    const mate = h('button', { ...box, border: '3px solid #7b729e', background: 'transparent', color: CREAM, textAlign: 'left', display: 'block' }, ...words('Wren, bot partner', 'Bring a mate instead', LILAC)) as HTMLButtonElement;
    mate.type = 'button'; mate.disabled = !screens.has('net');
    mate.onclick = () => app.go('net', { mode: 'raid', back: 'raid', setup: { map: SITE.level.map, seed: SITE.level.seed } });
    const start = button('Take off', () => void app.play(soloRaid(app)), { height: 72, fontSize: 34, border: 'none' }, true);
    const note = mono(String(params.message ?? ''), 26, { color: RED });
    note.setAttribute('role', 'status');
    root.append(
      picture('raid1'),
      h('h1', { position: 'absolute', left: 48, top: 36, margin: 0, fontFamily: TITLE, fontWeight: 400, fontSize: 72, lineHeight: 1, textShadow: `6px 6px 0 ${INK}` }, 'Compound raid: Saltpan Nine'),
      at({ left: 760, top: 122, width: 632, padding: '22px 26px', boxSizing: 'border-box', background: PANEL, border: `3px solid ${CREAM}`, display: 'flex', flexDirection: 'column', gap: 10 },
        ...steps, note, h('div', { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16, marginBottom: 6 }, mine, mate), start),
      button('Menu', () => app.go('main'), { position: 'absolute', right: 48, top: 36, width: 120 }),
    );
    start.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.code === 'Escape' && !e.defaultPrevented) { e.preventDefault(); app.go('main'); } };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  },
};
export default def;
