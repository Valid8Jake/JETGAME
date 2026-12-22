import type { ScreenDef } from '@/contracts';
import type { GogglesKit } from '@/goggles';
import { allPads, kindOf } from '@/input';
import { AMBER, art, at, button, CREAM, h, INK, MINT, mono, title } from '@/ui/kit';
import { deviceTabs, heading, menuButton, panel, small, tabs, wall } from '../controls/parts';
/** design/screens/Goggles.dc.html, with the four checks and the preview following the real goggles. */
const TURNED = 0.35;
const def: ScreenDef = {
  id: 'goggles',
  mount(root, app) {
    const kit = app.goggles as GogglesKit, stop = kit.watch();
    let look = 0, more = false, raf = 0, key = '';
    const view = (name: string, alt: string) => { const i = h('img', { position: 'absolute', left: 0, top: 6, width: 960, height: 540, imageRendering: 'pixelated' }) as HTMLImageElement; i.src = art(name); i.alt = alt; return i; };
    const ahead = view('goggles-ahead', 'Cockpit seen through the goggles, looking ahead'), left = view('goggles-left', 'Cockpit seen through the goggles with the head turned left, a second jet alongside');
    const read = (x: number, y: number, text: string, color: string) => at({ left: x, top: y, padding: '4px 10px', background: INK, color, fontSize: 30, lineHeight: 1, whiteSpace: 'nowrap' }, text);
    const looks = at({ right: 40, top: 28 }), side = panel({ left: 1044, top: 112, width: 356, height: 420, padding: 20 }), acts = at({ left: 1044, top: 552, width: 356 });
    side.setAttribute('role', 'status');
    wall(root);
    root.append(heading('DJI goggles'), deviceTabs(app, 'goggles'), menuButton(app, 364), looks,
      at({ left: 40, top: 112, width: 980, height: 572, boxSizing: 'border-box', background: INK, borderRadius: '96px', border: '10px solid #aab4c8', overflow: 'hidden' }, ahead, left,
        read(130, 66, '612 KT', MINT), read(702, 66, '1,840 FT', MINT), read(130, 446, 'HEAT SEEKER 3', CREAM), read(702, 446, 'HULL 78', CREAM)),
      side, acts,
      panel({ left: 40, top: 704, width: 1360, padding: '14px 22px', fontSize: 27, lineHeight: 1.1 }, h('span', { color: AMBER }, 'Before you plug in:'),
        document.createTextNode(' this needs a free program that DJI does not make or approve. It may affect your warranty. Turn the goggles off and on after playing.')));

    const start = async () => {
      await kit.open();
      if (app.game) app.pause(false); else app.go('main', { message: 'Goggles picture is on. Pick what to fly.' });
    };
    const check = (ok: boolean, a: string, b: string) => h('div', { display: 'flex', gap: 14, alignItems: 'flex-start' },
      h('span', { flex: 'none', width: 24, height: 24, marginTop: 2, boxSizing: 'content-box', background: ok ? MINT : '#5a6478', border: `2px solid ${CREAM}` }),
      h('div', {}, mono(a, 29), mono(b, 25, { marginTop: 5, color: '#cfc6e8' })));
    const choice = (name: string, sub: string, k: 'steady' | 'flipTurn' | 'flipTilt') => {
      const b = small(kit.options[k] ? 'On' : 'Off', () => { kit.options[k] = !kit.options[k]; kit.save(); draw(); }, { width: 80, height: 44 }, kit.options[k], MINT);
      b.dataset.key = k; b.setAttribute('aria-label', name);
      return h('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }, h('div', {}, mono(name, 29), mono(sub, 25, { marginTop: 5, color: '#cfc6e8' })), b);
    };
    const draw = () => {
      const was = (document.activeElement as HTMLElement | null)?.dataset?.key, live = kit.pose.live, pad = allPads()[0], kind = pad && kindOf(pad);
      const seg = tabs(['Look ahead', 'Look left'], look, (i) => { look = i; draw(); }, {}, { width: 150, height: 54, fontSize: 30 });
      seg.querySelectorAll('button').forEach((b, i) => { b.dataset.key = `look${i}`; });
      looks.replaceChildren(seg);
      ahead.style.opacity = look ? '0' : '1'; left.style.opacity = look ? '1' : '0';
      side.replaceChildren(title(more ? 'Head look options' : live ? 'Ready to fly' : 'Getting ready', 34, { color: AMBER }), h('div', { marginTop: 20, display: 'flex', flexDirection: 'column', gap: 24 }, ...(more ? [
        choice('Steady horizon', 'The view stays level', 'steady'), choice('Swap turning', 'If left and right mix up', 'flipTurn'), choice('Swap head tilt', 'If it tips the wrong way', 'flipTilt'),
      ] : [
        check(live, live ? 'Goggles 3 connected' : 'Waiting for goggles', live ? 'Over the USB cable' : kit.helper ? 'Start the goggles program' : 'Start the head look helper'),
        check(true, 'Picture 1920 x 1080', 'Same in both eyes, not 3D'),
        check(live, live ? 'Head look is on' : kit.helper ? 'Head look is ready' : 'Head look is off', live ? 'Turn your head to look' : kit.helper ? 'Nothing from the goggles yet' : 'Run: npm run goggles'),
        kind === 'dji' ? check(true, 'DJI controller ready', 'Or use PS5, mouse and keys') : kind ? check(true, 'Controller ready', 'Or use mouse and keys') : check(true, 'Mouse and keys ready', 'Or plug in PS5 or DJI'),
      ])));
      const tag = (b: HTMLElement, k: string) => { b.dataset.key = k; return b; };
      acts.replaceChildren(
        tag(kit.on ? button('Close goggles view', () => { kit.close(); draw(); }, { width: 356, height: 60, fontSize: 34 }) : button('Open in goggles', () => void start(), { width: 356, height: 60, fontSize: 34, border: 'none' }, true), 'open'),
        h('div', { display: 'flex', gap: 8, marginTop: 12 }, tag(button('Re-centre: Home', () => kit.recentre(), { width: 218, height: 60, padding: 0 }), 'centre'), tag(button('Options', () => { more = !more; draw(); }, { width: 130, height: 60, padding: 0 }, more), 'more')));
      if (was) root.querySelector<HTMLElement>(`[data-key="${was}"]`)?.focus({ preventScroll: true });
    };
    const loop = () => {
      raf = requestAnimationFrame(loop);
      // The preview turns with your head, so head look can be checked before flying.
      if (kit.pose.live) look = kit.pose.yaw > TURNED ? 1 : 0;
      const k = `${kit.pose.live}|${kit.helper}|${kit.on}|${look}|${allPads()[0]?.id}`;
      if (k !== key) { key = k; draw(); }
    };
    loop();
    root.querySelector<HTMLElement>('[data-key=open]')?.focus({ preventScroll: true });
    return () => { cancelAnimationFrame(raf); stop(); };
  },
};
export default def;
