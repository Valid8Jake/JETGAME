/** design/screens/Briefing.dc.html, with the Kessa Dam mission in it. */
import type { App, Loadout, MatchSetup, ScreenDef } from '@/contracts';
import { screens } from '@/engine/content';
import { WEAPONS } from '@/combat/weapons';
import { SPECS } from '@/flight';
import { FINCH, fitOut } from '@/modes/strike';
import { CHART, metres, paintChart, riverPath, toChart } from '@/strike/chart';
import { RIVER_LENGTH, riverAt } from '@/strike/route';
import { BARGES, DAM, RADARS, STRIKE_LEVEL } from '@/strike/site';
import { BRIEF } from '@/strike/story';
import { myLoadout, outfit } from '../hangar/flow';
import { AMBER, art, at, button, CREAM, css, h, INK, LILAC, MINT, mono, RED, title, TITLE } from '@/ui/kit';

/** Rows of BRIEF that have a pin on the chart, and where it goes. */
function pins(): { n: number; x: number; y: number }[] {
  const spot = (n: number, s: number, side: number) => { const p = riverAt(s, undefined, side), [x, y] = toChart(p.x, p.z); return { n, x, y }; };
  const [dx, dy] = toChart(DAM.x, DAM.z);
  return [spot(2, RIVER_LENGTH * 0.3, 0), { n: 3, x: dx, y: dy }, spot(4, RIVER_LENGTH * 0.58, -330), spot(5, -260, -260)];
}
function overlay(): SVGSVGElement {
  const out = riverAt(-520, undefined, -260), [mx, my] = toChart(out.x, out.z);
  const line = (d: string, colour: string, width: number, dash = '') => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${width * 2}"/><path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}"${dash && ` stroke-dasharray="${dash}"`}/>`;
  // Each dish on the rim, joined to the gun barge it aims.
  const site = (r: { x: number; z: number }, i: number) => { const [x, y] = toChart(r.x, r.z), [bx, by] = toChart(BARGES[i].x, BARGES[i].z); return `<path d="M${x} ${y}L${bx} ${by}" stroke="${RED}" stroke-width="1.5" stroke-dasharray="3 3"/><circle cx="${bx}" cy="${by}" r="${metres(260)}" fill="${RED}" fill-opacity=".35" stroke="${RED}" stroke-width="1.5"/><rect x="${x - 3.5}" y="${y - 3.5}" width="7" height="7" fill="${AMBER}" stroke="${INK}"/>`; };
  const pin = (p: { n: number; x: number; y: number }) => `<circle cx="${p.x}" cy="${p.y}" r="9" fill="${INK}" stroke="${CREAM}" stroke-width="1.5"/><text x="${p.x}" y="${p.y + 4.5}" fill="${CREAM}" font-family="VT323, monospace" font-size="14" text-anchor="middle">${p.n}</text>`;
  const t = document.createElement('template');
  t.innerHTML = `<svg role="img" aria-label="Mission chart: the way up the frozen river, the dishes on the rims and the gun barges they aim, the dam and the way home" viewBox="0 0 ${CHART} ${CHART}" width="640" height="640" style="position:absolute;left:0;top:0">${RADARS.map(site).join('')}${line(`${riverPath(-260)}M${mx} ${my}L${mx + 4} ${CHART + 9}`, CREAM, 2.5, '6 5')}${line(`M160 ${CHART}L${riverPath(0).slice(1)}`, AMBER, 3)}${pins().map(pin).join('')}</svg>`;
  return t.content.firstElementChild as SVGSVGElement;
}

export function soloSetup(app: App, on: Loadout = myLoadout(app)): MatchSetup {
  const mine: Loadout = fitOut({ ...on, callsign: app.profile.callsign || on.callsign });
  return { mode: 'strike', map: STRIKE_LEVEL.map, seed: STRIKE_LEVEL.seed, me: 'p1', players: [{ id: 'p1', team: 'blue', loadout: mine, bot: false }, { id: 'finch', team: 'blue', loadout: FINCH, bot: true }] };
}

const def: ScreenDef = {
  id: 'briefing',
  mount(root, app, params) {
    root.style.background = INK;
    const chart = css(document.createElement('canvas'), { width: 640, height: 640, display: 'block', imageRendering: 'pixelated', background: `url(${art('briefing-map')}) 0 0 / 100% 100%` });
    const stop = paintChart(chart);
    const steps = BRIEF.map(([name, sub], i) => h('div', { display: 'flex', alignItems: 'center', gap: 18, height: 62 },
      h('span', { flex: 'none', width: 46, height: 46, display: 'flex', alignItems: 'center', justifyContent: 'center', background: AMBER, color: INK, fontSize: 34 }, String(i + 1)),
      h('div', { display: 'flex', flexDirection: 'column', gap: 2 }, title(name, 32), mono(sub, 26, { color: LILAC }))));
    const solo = () => outfit(app, {
      setup: (l) => soloSetup(app, l),
      note: (l) => {
        const f = fitOut(l).stations, put = f.flatMap((w, i) => (w === l.stations[i] ? [] : [`${WEAPONS[w].name.toLowerCase()} on ${i + 1}`]));
        return put.length ? `For this mission: ${put.join(', ')}.` : null;
      },
    });
    const box = { padding: '14px 18px', boxSizing: 'border-box' };
    const words = (name: string, line: string, colour: string) => [title(name, 30, { lineHeight: 'normal' }), h('div', { fontSize: 26, color: colour }, line)];
    const mine = h('div', { ...box, border: `3px solid ${MINT}` }, ...words(app.profile.callsign || 'Player 1', `${SPECS[app.profile.loadout.jet].name}, ready`, MINT));
    // The second seat is a button: with nobody in it, Finch flies.
    const online = screens.has('net');
    const mate = h('button', { ...box, border: '3px solid #7b729e', background: 'transparent', color: CREAM, textAlign: 'left', display: 'block' }, ...words('Finch, bot wingman', online ? 'Fly it with a mate instead' : `${SPECS[FINCH.jet].name}, ready`, LILAC)) as HTMLButtonElement;
    mate.type = 'button'; mate.disabled = !online;
    mate.onclick = () => app.go('net', { mode: 'strike', back: 'briefing', setup: { map: STRIKE_LEVEL.map, seed: STRIKE_LEVEL.seed } });
    const launch = button('Launch', solo, { height: 72, fontSize: 34, border: 'none' }, true);
    const back = button('Menu', () => app.go('main'), { position: 'absolute', right: 48, top: 36, width: 120 });
    // The second strike has a briefing of its own.
    const next = screens.has('halla') ? button('Next: Halla', () => app.go('halla'), { position: 'absolute', right: 184, top: 36, width: 210 }) : '';
    const note = mono(String(params.message ?? ''), 26, { position: 'absolute', left: 736, top: 562, color: RED });
    note.setAttribute('role', 'status');
    root.append(
      at({ left: 48, top: 122, width: 640, height: 640, outline: `4px solid ${CREAM}` }, chart, overlay()),
      h('h1', { position: 'absolute', left: 48, top: 36, margin: 0, fontFamily: TITLE, fontWeight: 400, fontSize: 60, lineHeight: 1 }, 'Carrier strike: Kessa Dam'),
      at({ left: 736, top: 122, width: 656, display: 'flex', flexDirection: 'column', gap: 10 }, ...steps), note,
      at({ left: 736, bottom: 48, width: 656, display: 'flex', flexDirection: 'column', gap: 16 }, h('div', { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }, mine, mate), launch),
      next, back,
    );
    launch.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.code === 'Escape' && !e.defaultPrevented) { e.preventDefault(); app.go('main'); } };
    addEventListener('keydown', key);
    return () => { stop(); removeEventListener('keydown', key); };
  },
};
export default def;
