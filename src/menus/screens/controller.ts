import type { Action, ScreenDef } from '@/contracts';
import { actionName, allPads, codeName, extras, jobsOf, kindOf, saveExtras, type Where } from '@/input';
import { AMBER, at, CREAM, h, MINT, mono, RED, title } from '@/ui/kit';
import { axisRow, cap, deviceTabs, heading, menuButton, panel, small, stepper, svg, tabs, wall } from '../controls/parts';
import { PS5 } from '../controls/pictures';
/** design/screens/Controller.dc.html, with the words read from the bindings and the sticks moving as you move them. */
const LEFT = ['Pad6', 'Pad4', 'dpad', 'Pad10'], RIGHT = ['Pad7', 'Pad5', 'Pad3', 'Pad1', 'Pad0', 'Pad2', 'Pad11'];
const def: ScreenDef = {
  id: 'controller',
  mount(root, app) {
    let foot = false;
    const body = at({ inset: 0 }), picture = svg(PS5), found = mono('', 25, { position: 'absolute', left: 40, top: 546, color: '#cfc6e8', whiteSpace: 'nowrap' });
    found.setAttribute('role', 'status');
    wall(root); root.append(picture, body, found, heading('PS5 controller'), deviceTabs(app, 'controller'), menuButton(app, 364));
    const draw = (focus?: string) => {
      const s = app.profile.settings, where: Where = foot ? 'foot' : 'air', row = s.bindings.ps5[where];
      const label = (a: Action) => codeName(row[a]?.[0] ?? row[a]?.[1], 'ps5');
      const line = (code: string) => {
        if (code === 'dpad') return cap('D-pad', 'Pick a weapon');
        const j = jobsOf(row, code, where);
        if (!j.tap && !j.hold) return null;
        const tap = j.tap === 'Get in, laser' ? 'Get in. Hold: laser' : j.tap;
        // The missile cam on a held fire button goes without saying in the design's list.
        return cap(codeName({ code }, 'ps5'), j.hold && j.hold !== 'Missile cam' && j.hold !== 'Centre view' ? `${tap ? `${tap}. ` : ''}Hold: ${j.hold.toLowerCase()}` : tap || `Hold: ${j.hold.toLowerCase()}`);
      };
      const seg = tabs(['Flying', 'On foot'], foot ? 1 : 0, (i) => { foot = i === 1; draw(`k${i}`); }, { position: 'absolute', right: 40, top: 28 }, { width: 150, height: 54, fontSize: 30 });
      seg.querySelectorAll('button').forEach((b, i) => { b.dataset.key = `k${i}`; });
      const real = extras.padStyle === 'stick', style = small(real ? 'Real stick' : 'Easy', () => { extras.padStyle = real ? 'auto' : 'stick'; saveExtras(); draw('style'); }, { width: 170, height: 40 }, real, MINT);
      style.dataset.key = 'style'; style.setAttribute('aria-label', `Flying: ${real ? 'real stick' : 'easy'}`);
      const speed = stepper('Steering', String(extras.padSpeed), (d) => { extras.padSpeed = Math.max(1, Math.min(10, extras.padSpeed + d)); saveExtras(); draw(`s${d}`); }, { width: 330 }, 60);
      speed.querySelectorAll('button').forEach((b, i) => { b.dataset.key = `s${i ? 1 : -1}`; });
      const toggle = (name: string, key: 'swapSticks' | 'vibrate') => {
        const b = small(extras[key] ? 'On' : 'Off', () => { extras[key] = !extras[key]; saveExtras(); if (key === 'vibrate') app.input.vibrate(0.6, 0.6, 200); draw(key); }, { width: 90, height: 40 }, extras[key], MINT);
        b.dataset.key = key; b.setAttribute('aria-label', name);
        return h('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: 330, height: 48 }, mono(name, 29), b);
      };
      const back = s.invertY ? 'Push to climb, pull back to dive' : 'Pull back to climb, push to dive', flying = extras.swapSticks ? ['Right', 'Left'] : ['Left', 'Right'];
      body.replaceChildren(seg,
        at({ left: 40, top: 122, width: 330 }, ...LEFT.map(line)), at({ left: 1070, top: 122, width: 340 }, ...RIGHT.map(line)),
        at({ left: 40, top: 330 }, h('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: 330, height: 48 }, mono('Flying', 29), style), speed, toggle('Swap sticks', 'swapSticks'), toggle('Vibration', 'vibrate')),
        panel({ left: 40, top: 580, width: 770, height: 198, padding: '16px 22px' }, title(`${flying[0]} stick`, 34, { color: AMBER }), h('div', { marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 },
          ...(foot ? [axisRow('Forward', 'Walk', 'Push further to go faster', MINT, 130), axisRow('Centre', 'Stop', '', CREAM, 130), axisRow('Back', 'Step back', 'Sideways to sidestep', RED, 130)]
            : [axisRow('Forward', 'Go', 'The further you push, the faster', MINT, 130), axisRow('Centre', extras.coast ? 'Off' : 'Cruise', extras.coast ? 'Engine idles and you coast' : 'Let go and it holds an easy speed', CREAM, 130), axisRow('Back', 'Brake', 'Slows you down. Never reverses', RED, 130)]))),
        panel({ left: 830, top: 580, width: 570, height: 198, padding: '16px 22px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' },
          h('div', {}, title(`${flying[1]} stick: ${foot ? 'Look' : real ? 'Bank and climb' : 'Steer'}`, 34, { color: AMBER }), mono(foot ? `Aim gets slower and steadier while you hold ${label('aim')}.` : `${back}, ${real ? `sideways to bank. The bank stays and turns the jet, pull to turn harder. ${flying[0]} stick sideways: rudder.` : `sideways to turn. The jet banks and levels itself. ${flying[0]} stick sideways rolls.`}`, 28, { marginTop: 10, lineHeight: 1.05 })),
          title(foot ? `${label('use')} at the door: ${actionName('use', 'foot').split(', ')[1]}` : s.invertY ? 'Brake and steer hard forward: cobra' : 'Both sticks hard back: cobra', 30, { color: RED })));
      if (focus) body.querySelector<HTMLElement>(`[data-key="${focus}"]`)?.focus({ preventScroll: true });
    };
    draw();
    root.querySelector<HTMLElement>('button.on')?.focus({ preventScroll: true });
    const dots = [...picture.querySelectorAll<SVGElement>('[data-stick]')];
    let raf = 0;
    const live = () => {
      raf = requestAnimationFrame(live);
      const p = allPads().find((x) => kindOf(x) !== 'dji'), t = p ? 'Plugged in and ready' : 'Plug it in, or pair it, then press any button';
      if (found.textContent !== t) { found.textContent = t; found.style.color = p ? MINT : '#cfc6e8'; }
      const a = p ? p.axes : [0, 0, 0, 0];
      dots.forEach((d, i) => { d.style.transform = `translate(${(a[i * 2] ?? 0) * 13}px, ${(a[i * 2 + 1] ?? 0) * 13 + (i || !p ? 0 : 10)}px)`; });
    };
    live();
    return () => cancelAnimationFrame(raf);
  },
};
export default def;
