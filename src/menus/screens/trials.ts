import type { App, MatchSetup, ScreenDef } from '@/contracts';
import { fmtTime } from '@/core/units';
import { bestOf, courseMap, forgetCarry, isOpen, LEVELS, levelOf, MEDAL_COLOUR, MEDAL_NAME, medalOf, TIERS, type Medal } from '@/trials';
import { AMBER, at, button, CREAM, DIM, h, INK, MINT, mono, PANEL, RED, title, TITLE, WALL } from '@/ui/kit';

const NONE = '#4a4478', maps = new Map<number, string>();
const dot = (size: number, colour: string) => h('span', { width: size, height: size, borderRadius: '50%', background: colour, flex: 'none' });
export const trialSetup = (app: App, n: number, leg = 0): MatchSetup => ({
  mode: 'trial', map: levelOf(n).legs[leg].map, seed: 7, trial: n, me: 'p1', players: [{ id: 'p1', team: 'blue', loadout: app.profile.loadout, bot: false }],
});
let last = 0;

/** design/screens/Trials.dc.html */
const trials: ScreenDef = {
  id: 'trials',
  mount(root, app, params) {
    const book = app.profile, asked = Number(params.n);
    // Open on the level just flown, else the first one still without a medal.
    let pick = asked >= 1 && asked <= 20 ? asked : last || (LEVELS.find((l) => isOpen(book, l) && !medalOf(book, l)) ?? LEVELS[0]).n;
    const race = () => { if (isOpen(book, levelOf(pick))) app.go('trial-go', { n: pick }); };
    const tiles = LEVELS.map((l, i) => {
      const open = isOpen(book, l), best = bestOf(book, l), medal = medalOf(book, l);
      const b = h('button', { position: 'absolute', left: 140 + (i % 4) * 200, top: Math.floor(i / 4) * 128, width: 190, height: 116, boxSizing: 'border-box', padding: '10px 12px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', textAlign: 'left' },
        h('span', { display: 'flex', width: '100%', alignItems: 'center', justifyContent: 'space-between' }, h('span', { fontSize: 32, lineHeight: 1 }, String(l.n)), dot(22, open ? (medal ? MEDAL_COLOUR[medal] : NONE) : 'transparent')),
        h('span', {}, h('span', { display: 'block', fontFamily: TITLE, fontSize: 28, lineHeight: 1, whiteSpace: 'nowrap' }, l.name), h('span', { display: 'block', marginTop: 4, fontSize: 24, lineHeight: 1 }, !open ? 'Locked' : best === null ? 'New' : fmtTime(best)))) as HTMLButtonElement;
      b.type = 'button';
      b.setAttribute('aria-label', `Level ${l.n}, ${l.name}, ${!open ? 'locked' : best === null ? 'no time yet' : `best ${fmtTime(best)}${medal ? `, ${MEDAL_NAME[medal]}` : ''}`}`);
      // Pressing also focuses the card, which picks it. Only a press on the card that was already picked races.
      let had = true;
      b.onpointerdown = () => { had = pick === l.n; };
      b.onclick = () => { if (pick === l.n && had) race(); else choose(l.n); had = true; };
      b.onfocus = () => { if (pick !== l.n) choose(l.n); };
      return { b, open };
    });
    const card = at({ left: 1000, top: 122, width: 400, height: 628, boxSizing: 'border-box', padding: '20px 22px', background: PANEL, border: `3px solid ${CREAM}` });
    const paint = () => {
      tiles.forEach(({ b, open }, i) => { const on = i + 1 === pick; b.setAttribute('aria-pressed', String(on)); Object.assign(b.style, { background: on ? AMBER : open ? INK : DIM, color: on ? INK : open ? CREAM : '#b9b0da', border: `3px solid ${on || open ? CREAM : '#6a6096'}` }); });
      const l = levelOf(pick), open = isOpen(book, l), best = bestOf(book, l);
      const svg = h('div', { marginTop: 10, width: 350, height: 175 });
      const draw = (d: string) => { svg.innerHTML = `<svg role="img" aria-label="Course map" width="350" height="175" viewBox="0 0 400 200" style="display:block;background:#3a3260"><path d="${d}" fill="none" stroke="#1c1730" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#ffb23e" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`; };
      const known = maps.get(l.n);
      draw(known ?? '');
      // Working out a course takes a moment, so moving through the list never waits for it.
      if (known === undefined) setTimeout(() => { if (pick !== l.n || !card.isConnected) return; const d = courseMap(l); maps.set(l.n, d); draw(d); }, 60);
      const go = button(!open ? 'Locked' : best === null ? 'Race' : 'Race your ghost', race, { position: 'absolute', left: 22, right: 22, bottom: 20, height: 62, fontSize: 34, background: open ? AMBER : DIM, color: open ? INK : '#b9b0da', border: 'none' });
      go.removeAttribute('aria-pressed'); if (!open) { go.setAttribute('aria-disabled', 'true'); go.dataset.sound = 'menu.denied'; }
      card.replaceChildren(
        title(l.name, 44, { color: AMBER }), mono(`${l.where}, ${l.km} km, ${l.gates} gates`, 26, { marginTop: 6 }), svg, mono(l.twist, 27, { marginTop: 12, height: 54 }),
        h('div', { marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }, ...(['purple', 'gold', 'silver', 'bronze'] as Medal[]).map((m) => h('div', { display: 'flex', alignItems: 'center', gap: 12, fontSize: 28, lineHeight: 1 }, dot(20, MEDAL_COLOUR[m]), h('span', { flex: 1 }, MEDAL_NAME[m]), h('span', {}, fmtTime(l.medals[m]))))),
        h('div', { marginTop: 14, display: 'flex', justifyContent: 'space-between', fontSize: 28, lineHeight: 1, color: MINT }, h('span', {}, 'Your best'), h('span', {}, best === null ? 'No time yet' : fmtTime(best))), go,
      );
    };
    const choose = (n: number) => { pick = last = n; paint(); };
    const menu = button('Menu', () => app.go('main'), { position: 'absolute', right: 40, top: 28, width: 120, fontSize: 30 });
    menu.removeAttribute('aria-pressed');
    root.append(
      at({ left: 0, top: 0, width: 1440, height: 810, background: WALL }),
      h('h1', { position: 'absolute', left: 40, top: 28, margin: 0, fontFamily: TITLE, fontWeight: 400, fontSize: 56, lineHeight: 1, textShadow: `4px 4px 0 ${INK}` }, 'Time trials'), menu,
      at({ left: 340, top: 44, fontSize: 28, lineHeight: 1 }, 'Bronze on three levels opens the next row'),
      at({ left: 40, top: 122, width: 940, height: 640 }, ...TIERS.map((t, i) => title(t, 30, { position: 'absolute', left: 0, top: 38 + i * 128, color: i === 4 ? RED : CREAM })), ...tiles.map((t) => t.b)), card,
    );
    paint();
    tiles[pick - 1].b.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      const step = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 } as Record<string, number>)[e.code];
      if (step) { const n = pick + step; if (n >= 1 && n <= 20) tiles[n - 1].b.focus({ preventScroll: true }); e.preventDefault(); e.stopImmediatePropagation(); }
      else if (e.code === 'Escape') app.back();
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  },
};
/** Straight into a level. The results screen, and Pole Position between its maps, come through here. */
const go: ScreenDef = {
  id: 'trial-go',
  mount(root, app, params) {
    const n = Math.max(1, Math.min(20, Number(params.n) || 1)), leg = Number(params.leg) || 0, l = levelOf(n);
    if (!leg) forgetCarry();
    last = n;
    root.append(at({ inset: 0, background: WALL }), title(l.legs.length > 1 ? { islands: 'Islands', canyon: 'Canyon', snow: 'Snow', compound: '', strait: 'Strait' }[l.legs[leg].map] : l.name, 104, { position: 'absolute', left: 0, top: 320, width: 1440, textAlign: 'center', color: AMBER, textShadow: `4px 4px 0 ${INK}` }), mono(l.twist, 34, { position: 'absolute', left: 0, top: 440, width: 1440, textAlign: 'center' }));
    // Let the name show before the level takes over.
    const t = setTimeout(() => void app.play(trialSetup(app, n, leg)), 50);
    return () => clearTimeout(t);
  },
};
export default [trials, go];
