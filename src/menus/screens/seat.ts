import type { ScreenDef } from '@/contracts';
import { WEAPONS } from '@/combat/weapons';
import { AMBER, at, h, INK, MINT, picture } from '@/ui/kit';
import { type Boarding, holder, myLoadout, onEscape, seated, watch } from '../hangar/flow';
import { rounds } from '../hangar/sets';
import { FRAME, GLASSY, pick } from '../hangar/widgets';
const SPOOL = 1.1, DARK = '#0b1220', SINGLE = new Set(['f16', 'f35']);
/** Where the screens sit in public/art/seat.png: x, y, width, height, when they wake after the battery. */
const GLASS: [number, number, number, number, number][] = [[390, 515, 160, 168, 0.5], [890, 515, 160, 168, 0.75], [645, 616, 151, 160, 1], [640, 490, 152, 21, 0.35], [398, 703, 140, 58, 0.2]];
/** design/screens/Seat.dc.html, live: battery, canopy, then hold boost for each engine. */
const def: ScreenDef = {
  id: 'seat',
  mount(root, app, params) {
    const p = params as Boarding, me = myLoadout(app), engines = SINGLE.has(me.jet) ? 1 : 2, sound = app.sound;
    const view = at({ inset: 0 });
    const lids = GLASS.map(([left, top, width, height, on]) => ({ on, el: at({ left, top, width, height, background: DARK }) }));
    // Live over the drawing: engine bars, and the stores screen names what you really carry.
    const gauge = (top: number, colour: string) => { const f = h('div', { height: '100%', background: colour }); view.append(at({ left: 441, top, width: 92, height: 15, background: '#20304a' }, f)); return (v: number) => { f.style.width = `${v * 100}%`; }; };
    const first = me.stations[1];
    view.append(picture('seat'));
    const rpm = gauge(706, MINT), egt = gauge(725, AMBER);
    view.append(at({ left: 900, top: 653, width: 142, height: 24, background: '#07131f', color: AMBER, fontSize: 25, lineHeight: '24px', whiteSpace: 'nowrap', overflow: 'hidden' }, `${WEAPONS[first].name.split(' ')[0].toUpperCase()} ${rounds(me.jet, first)}`), ...lids.map((l) => l.el));
    const line = (n: string) => { const v = h('span'), el = h('div', { display: 'flex', justifyContent: 'space-between', gap: 30 }, h('span', {}, n), v); return { el, set(t: string, ok: boolean) { v.textContent = t; el.style.color = ok ? MINT : AMBER; } }; };
    const battery = line('Battery'), canopy = line('Canopy'), eng = Array.from({ length: engines }, (_, i) => line(engines === 1 ? 'Engine' : `Engine ${i + 1}`));
    const btn = pick(() => {}, { position: 'absolute', left: 560, top: 76, width: 320, height: 52, border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 30, background: AMBER, color: INK, whiteSpace: 'nowrap', touchAction: 'none' });
    btn.classList.add('on');
    root.append(view, at({ left: 32, top: 32, width: 270, padding: '14px 20px', whiteSpace: 'nowrap', fontSize: 28, lineHeight: 1.15, background: GLASSY, border: FRAME }, battery.el, canopy.el, ...eng.map((e) => e.el)), btn);
    const hold = holder(app, 'boost', btn), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let t = 0, spool = 0, id = 0, then = performance.now(), was = 0, live = true, woke = false;
    const loop = (now: number) => {
      if (!live) return;
      id = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - then) / 1000); then = now; t += dt;
      const power = t > 0.35, shut = t > 1.1;
      if (power && !woke) { woke = true; sound.play('switch'); }
      battery.set(power ? 'ON' : 'OFF', power); canopy.set(shut ? 'SHUT' : 'LOCKING', shut);
      // Screens flicker twice, then stay lit.
      for (const l of lids) { const a = t - 0.35 - l.on; l.el.style.visibility = a > 0.34 || (a > 0 && Math.floor(a / 0.06) % 2 === 0) ? 'hidden' : 'visible'; }
      const held = hold.held() && shut && spool < engines;
      if (held) spool = Math.min(engines, spool + dt / SPOOL);
      // An engine that is let go before it lights winds back down.
      else if (spool < engines) spool = Math.max(Math.floor(spool), spool - dt / SPOOL);
      if (Math.floor(spool) > was) { was = Math.floor(spool); sound.play('engine-light'); }
      sound.loop('engine-start', spool > 0 && live, { gain: spool / engines, pitch: 0.6 + (spool / engines) * 0.5 });
      eng.forEach((e, i) => { const v = spool - i; e.set(v >= 1 ? 'RUNNING' : v > 0 ? `${Math.round(v * 60)}%` : i <= spool ? 'START' : 'OFF', v >= 1); });
      rpm(power ? 0.04 + (0.86 * spool) / engines : 0); egt(power ? 0.05 + (0.6 * spool) / engines : 0);
      const j = still ? 0 : held ? 2 : spool > 0 ? 1 : 0;
      view.style.transform = `translate(${Math.round(Math.sin(t * 61) * j)}px, ${Math.round(Math.sin(t * 83) * j)}px)`;
      if (spool >= engines) seated(app, p);
      if (!live) return;
      const left = watch(app, p), mate = app.session.mate;
      btn.textContent = spool < engines ? (shut ? `Hold ${app.input.active === 'touch' ? 'here' : app.input.prompt('boost')} to start` : 'Canopy down') : mate ? `Waiting for ${mate.callsign}${left === null ? '' : `, ${left}`}` : 'Starting';
    };
    id = requestAnimationFrame(loop);
    btn.focus({ preventScroll: true });
    const esc = onEscape(() => { if (!p.seated) app.back(); });
    return () => { live = false; cancelAnimationFrame(id); sound.loop('engine-start', false); hold.dispose(); esc(); };
  },
};
export default def;
