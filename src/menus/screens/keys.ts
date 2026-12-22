import type { Action, ScreenDef } from '@/contracts';
import { codeName, extras, jobsOf, saveExtras, type Where } from '@/input';
import { AMBER, at, CREAM, DIM, h, INK, MINT, mono, RED, title } from '@/ui/kit';
import { deviceTabs, heading, menuButton, panel, small, stepper, svg, tabs, wall } from '../controls/parts';
/** design/screens/Keys.dc.html. Every word comes from the bindings, so the picture is never wrong. */
const ROWS: [number, string[]][] = [
  [0, ['Digit1', 'Digit2', 'Digit3', 'Digit4']], [40, ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT']], [64, ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG']], [0, ['ShiftLeft', 'KeyZ', 'KeyX', 'KeyC', 'KeyV']], [232, ['Space']],
];
const MOUSE = `<svg role="img" aria-label="Mouse" width="230" height="330" viewBox="0 0 230 330" style="position:absolute;left:965px;top:128px"><g stroke="#1c1730" stroke-width="5"><rect x="15" y="10" width="200" height="310" rx="96" fill="#fff3d0"/><path d="M115 10h-4A96 96 0 0 0 15 106v34h100Z" fill="#ffb23e"/><path d="M115 10h4a96 96 0 0 1 96 96v34H115Z" fill="#ff7a4d"/><rect x="99" y="54" width="32" height="62" rx="16" fill="#8df5bd"/></g><path d="M115 180l-16 20h32ZM115 290l-16-20h32ZM70 235l20-16v32ZM160 235l-20-16v32Z" fill="#1c1730"/></svg>`;
const def: ScreenDef = {
  id: 'keys',
  mount(root, app) {
    let foot = false;
    const body = at({ inset: 0 });
    wall(root); root.append(body, heading('Mouse and keys'), deviceTabs(app, 'keys'), menuButton(app, 364));
    const draw = (focus?: string) => {
      const s = app.profile.settings, where: Where = foot ? 'foot' : 'air', row = s.bindings.mouse[where];
      const name = (a: Action) => codeName(row[a]?.[0] ?? row[a]?.[1], 'mouse');
      const job = (code: string) => { const j = jobsOf(row, code, where); return j.tap || (j.hold && `Hold: ${j.hold}`); };
      const is = (a: Action, code: string) => row[a]?.some((b) => b?.code === code);
      const keys = ROWS.flatMap(([x0, codes], y) => {
        let x = x0;
        return codes.map((code) => {
          const v = job(code), w = code === 'Space' ? 476 : code === 'ShiftLeft' ? 148 : 116;
          const el = at({ left: x, top: y * 106, boxSizing: 'border-box', width: w, height: 96, padding: '10px 8px 8px 10px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: !v ? DIM : is('go', code) ? MINT : is('brake', code) ? RED : CREAM, color: v ? INK : '#a79fc9', border: `3px solid ${INK}`, boxShadow: `0 6px 0 ${INK}` },
            title(codeName({ code }, 'mouse'), 36, { lineHeight: 0.9 }), mono(v, 23, { lineHeight: 0.9 }));
          x += w + 8;
          return el;
        });
      });
      const part = (head: string, colour: string, text: string) => h('div', {}, mono(head, 27, { color: colour }), mono(text || 'Not used', 27));
      const climb = s.invertY ? 'Push to climb, pull back to dive' : 'Pull back to climb, push to dive';
      const seg = tabs(['Flying', 'On foot'], foot ? 1 : 0, (i) => { foot = i === 1; draw(`t${i}`); }, { position: 'absolute', right: 40, top: 28 }, { width: 150, height: 54, fontSize: 30 });
      seg.querySelectorAll('button').forEach((b, i) => { b.dataset.key = `t${i}`; });
      const speed = stepper('Mouse speed', String(extras.mouseSpeed), (d) => { extras.mouseSpeed = Math.max(1, Math.min(10, extras.mouseSpeed + d)); saveExtras(); draw(`s${d}`); }, { width: 330 }, 60);
      speed.querySelectorAll('button').forEach((b, i) => { b.dataset.key = `s${i ? 1 : -1}`; });
      const coast = small(extras.coast ? 'Coast' : 'Cruise', () => { extras.coast = !extras.coast; saveExtras(); draw('coast'); }, { width: 120, height: 40 });
      coast.dataset.key = 'coast'; coast.setAttribute('aria-label', `When you let go: ${extras.coast ? 'coast' : 'cruise'}`);
      body.replaceChildren(seg, at({ left: 40, top: 128, width: 800, height: 530 }, ...keys), svg(MOUSE),
        at({ left: 1220, top: 134, width: 200, display: 'flex', flexDirection: 'column', gap: 14 }, part('Left click', AMBER, job('Mouse0')), part('Wheel', MINT, job('WheelDown') || job('WheelUp')), part('Right click', '#ffa98a', job('Mouse2')), part('Move', CREAM, foot ? 'Look' : 'Steer')),
        panel({ left: 900, top: 490, width: 500, padding: '18px 22px' }, title(`${name('go')} and ${name('brake')}`, 34, { color: AMBER }),
          mono(foot ? `Hold ${name('go')} to walk, hold ${name('brake')} to step back.` : `Hold ${name('go')} to go, hold ${name('brake')} to brake.\nLet go ${extras.coast ? 'and you coast' : 'for an easy cruise'}.`, 28, { marginTop: 10, lineHeight: 1.1, whiteSpace: 'pre-line' })),
        panel({ left: 900, top: 648, width: 500, padding: '18px 22px' }, mono(foot ? 'Aim gets slower and steadier' : climb, 28, { lineHeight: 1.1 }), title(foot ? `Hold ${name('use')} at the door: breach` : `Hold ${name('brake')}, ${s.invertY ? 'push hard forward' : 'pull hard back'}: cobra`, 30, { marginTop: 12, color: RED })),
        at({ left: 40, top: 676, display: 'flex', alignItems: 'center', gap: 34 }, speed, h('div', { display: 'flex', alignItems: 'center', gap: 14 }, mono('When you let go', 29), coast)),
        mono(`${name('pause')} pauses. Every key can be changed in settings.`, 28, { position: 'absolute', left: 40, bottom: 36 }));
      if (focus) body.querySelector<HTMLElement>(`[data-key="${focus}"]`)?.focus({ preventScroll: true });
    };
    draw();
    root.querySelector<HTMLElement>('button.on')?.focus({ preventScroll: true });
  },
};
export default def;
