/** Briefing for the second strike, "Light for Halla", laid out like design/screens/Briefing.dc.html. */
import type { App, Loadout, MatchSetup, ScreenDef } from '@/contracts';
import { screens } from '@/engine/content';
import { SPECS } from '@/flight';
import { FINCH } from '@/halla/finch';
import { forgetPlace } from '@/halla/place';
import { BERGS, EYE, FORTS, HALLA, HALLA_LEVEL, KITE, lane, laneX, QUAY_Z, SHIP_START, SPAN } from '@/halla/site';
import { BRIEF } from '@/halla/story';
import { fitOut } from '@/modes/strike';
import { type Area, CHART, metres, paintChart, toChart } from '@/strike/chart';
import { AMBER, at, button, CREAM, css, h, INK, LILAC, MINT, mono, RED, title, TITLE } from '@/ui/kit';

const AREA: Area = { level: HALLA_LEVEL, span: 8600, west: -4250, north: -4150 };
const spot = (x: number, z: number) => toChart(x, z, AREA), m = (n: number) => metres(n, AREA);

function overlay(): SVGSVGElement {
  const way: string[] = [];
  for (let z = SHIP_START; z >= QUAY_Z + 60; z -= 120) way.push(spot(laneX(z), z).map((n) => n.toFixed(1)).join(' '));
  const line = (d: string, colour: string, width: number, dash = '') => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${width * 2}"/><path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}"${dash && ` stroke-dasharray="${dash}"`}/>`;
  const dot = (x: number, z: number, r: number, colour: string) => { const [a, b] = spot(x, z); return `<circle cx="${a}" cy="${b}" r="${r}" fill="${colour}" stroke="${INK}"/>`; };
  const [ex, ez] = spot(EYE.x, EYE.z), [sx] = spot(0, 4350);
  const bergs = BERGS.map((z) => { const [x, y] = spot(laneX(z), z); return `<rect x="${x - 7}" y="${y - 2}" width="14" height="4" fill="#cfe6ee" stroke="${INK}"/>`; }).join('');
  // Pins stand beside the channel, so they do not cover it.
  const pin = (n: number, x: number, z: number, side: number) => { const [a, b] = spot(x, z), c = a + side * 26; return `<path d="M${a} ${b}L${c} ${b}" stroke="${CREAM}" stroke-width="1.5"/><circle cx="${c}" cy="${b}" r="9" fill="${INK}" stroke="${CREAM}" stroke-width="1.5"/><text x="${c}" y="${b + 4.5}" fill="${CREAM}" font-family="VT323, monospace" font-size="14" text-anchor="middle">${n}</text>`; };
  const t = document.createElement('template');
  t.innerHTML = `<svg role="img" aria-label="Mission chart: the way up the strait, past the ice, the two forts, the arch and the gun station in the eye of the storm, to the town of Halla" viewBox="0 0 ${CHART} ${CHART}" width="640" height="640" style="position:absolute;left:0;top:0"><circle cx="${ex}" cy="${ez}" r="${m(EYE.r * 0.8)}" fill="none" stroke="${CREAM}" stroke-width="1.5" stroke-dasharray="4 4"/>${line(`M${sx} ${CHART}L${way.join('L')}`, AMBER, 2.5, '6 4')}${bergs}${FORTS.map((f) => dot(f.x, f.z, 4, RED)).join('')}${dot(KITE.x, KITE.z, 5, RED)}${dot(HALLA.x, HALLA.z, 6, MINT)}${pin(1, laneX(3900), 3900, 1)}${pin(2, lane(2200).x, 2200, -1)}${pin(3, FORTS[1].x, FORTS[1].z, 1)}${pin(4, SPAN.x, SPAN.z, -1)}${pin(5, KITE.x, KITE.z, 1)}${pin(6, HALLA.x, HALLA.z, -1)}</svg>`;
  return t.content.firstElementChild as SVGSVGElement;
}

export function hallaSetup(app: App): MatchSetup {
  const mine: Loadout = fitOut({ ...app.profile.loadout, callsign: app.profile.callsign || app.profile.loadout.callsign });
  return { mode: 'halla', map: HALLA_LEVEL.map, seed: HALLA_LEVEL.seed, me: 'p1', players: [{ id: 'p1', team: 'blue', loadout: mine, bot: false }, { id: 'finch', team: 'blue', loadout: FINCH, bot: true }] };
}

const def: ScreenDef = {
  id: 'halla',
  mount(root, app, params) {
    forgetPlace();
    root.style.background = INK;
    const chart = css(document.createElement('canvas'), { width: 640, height: 640, display: 'block', imageRendering: 'pixelated', background: '#1d3a68' });
    const stop = paintChart(chart, AREA);
    const steps = BRIEF.map(([name, sub], i) => h('div', { display: 'flex', alignItems: 'center', gap: 18, height: 62 },
      h('span', { flex: 'none', width: 46, height: 46, display: 'flex', alignItems: 'center', justifyContent: 'center', background: AMBER, color: INK, fontSize: 34 }, String(i + 1)),
      h('div', { display: 'flex', flexDirection: 'column', gap: 2 }, title(name, 32), mono(sub, 26, { color: LILAC }))));
    const box = { padding: '14px 18px', boxSizing: 'border-box' };
    const words = (name: string, line: string, colour: string) => [title(name, 30, { lineHeight: 'normal' }), h('div', { fontSize: 26, color: colour }, line)];
    const mine = h('div', { ...box, border: `3px solid ${MINT}` }, ...words(app.profile.callsign || 'Player 1', `${SPECS[app.profile.loadout.jet].name}, ready`, MINT));
    const online = screens.has('net');
    const mate = h('button', { ...box, border: '3px solid #7b729e', background: 'transparent', color: CREAM, textAlign: 'left', display: 'block' }, ...words('Finch, bot wingman', online ? 'Fly it with a mate instead' : `${SPECS[FINCH.jet].name}, ready`, LILAC)) as HTMLButtonElement;
    mate.type = 'button'; mate.disabled = !online;
    mate.onclick = () => app.go('net', { mode: 'halla', back: 'halla', setup: { map: HALLA_LEVEL.map, seed: HALLA_LEVEL.seed } });
    // Already in the air when it begins, so there is no walk to the jet.
    const launch = button('Launch', () => void app.play(hallaSetup(app)), { height: 72, fontSize: 34, border: 'none' }, true);
    const note = mono(String(params.message ?? ''), 26, { position: 'absolute', left: 736, top: 562, color: RED });
    note.setAttribute('role', 'status');
    root.append(
      at({ left: 48, top: 122, width: 640, height: 640, outline: `4px solid ${CREAM}` }, chart, overlay()),
      h('h1', { position: 'absolute', left: 48, top: 36, margin: 0, fontFamily: TITLE, fontWeight: 400, fontSize: 60, lineHeight: 1 }, 'Convoy strike: Light for Halla'),
      at({ left: 736, top: 122, width: 656, display: 'flex', flexDirection: 'column', gap: 10 }, ...steps), note,
      at({ left: 736, bottom: 48, width: 656, display: 'flex', flexDirection: 'column', gap: 16 }, h('div', { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }, mine, mate), launch),
      button('Kessa Dam', () => app.go('briefing'), { position: 'absolute', right: 184, top: 36, width: 210 }),
      button('Menu', () => app.go('main'), { position: 'absolute', right: 48, top: 36, width: 120 }),
    );
    launch.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.code === 'Escape' && !e.defaultPrevented) { e.preventDefault(); app.go('main'); } };
    addEventListener('keydown', key);
    return () => { stop(); removeEventListener('keydown', key); };
  },
};
export default def;
