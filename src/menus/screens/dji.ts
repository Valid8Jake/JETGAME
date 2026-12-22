import type { Action, Binding, ScreenDef } from '@/contracts';
import { actionName, allPads, Calibrator, clash, cleanName, codeName, extras, kindOf, readPad, saveExtras, setBinding, STEP_TEXT, swapBinding } from '@/input';
import { AMBER, at, CREAM, h, INK, MINT, mono, RED, title } from '@/ui/kit';
import { axisRow, deviceTabs, heading, menuButton, panel, small, svg, tabs, wall } from '../controls/parts';
import { DJI } from '../controls/pictures';
/** design/screens/DJI.dc.html, with the setup really running: find it, learn the sticks, then a button for each job. */
const JOBS: Action[] = ['gun', 'fire', 'boost', 'flare', 'swap', 'view'];
const def: ScreenDef = {
  id: 'dji',
  mount(root, app) {
    /** Learning the sticks, and which controller by index. */
    let cal: Calibrator | null = null, at0 = -1, wait: Action | null = null, line = false, note = '', gone = false, stop: AbortController | null = null, raf = 0, key = '', rest: number[][] = [];
    const row = () => app.profile.settings.bindings.dji.air;
    const body = at({ inset: 0 }), picture = svg(DJI), dots = [...picture.querySelectorAll<SVGElement>('[data-stick]')];
    wall(root); root.append(heading('DJI controller'), deviceTabs(app, 'dji'), menuButton(app, 364), picture, body);
    const mine = () => allPads().filter((p) => kindOf(p) === 'dji');
    const known = () => mine().find((p) => extras.dji[p.id]);
    const drone = () => { const p = known(); return p ? extras.dji[p.id].drone : style; };
    let style = Object.values(extras.dji)[0]?.drone ?? false;

    const begin = () => { quit(); note = ''; at0 = -1; rest = []; cal = new Calibrator(); draw(); };
    const quit = () => { stop?.abort(); stop = null; wait = null; line = false; };
    const ask = async (a: Action, all: boolean) => {
      quit(); wait = a; line = all; note = `Press the button you want for ${actionName(a)}.`; draw();
      const me = (stop = new AbortController());
      let b: Binding;
      try { b = await app.input.listen('dji', me.signal); } catch { if (!gone && stop === me) { quit(); note = ''; draw(); } return; }
      if (gone || stop !== me) return;
      // A long press is still that button: jobs here never need a hold.
      b = { code: b.code }; stop = null;
      if (/^Axis[0-3][+-]$/.test(b.code)) { note = 'That was a stick. Press a button or flip a switch.'; app.sound.play('menu.no'); const keep = note; void ask(a, all); note = keep; draw(); return; }
      const c = clash(row(), a, b);
      if (c && !swapBinding(row(), a, 0, b)) { app.sound.play('menu.clash'); const keep = `${codeName(b, 'dji')} is already ${actionName(c.action)}. Press another one.`; void ask(a, all); note = keep; draw(); return; }
      if (!c) setBinding(row(), a, 0, b);
      // Holding the fire button rides the missile, wherever that button is.
      if (a === 'fire') row().missileCam = [{ code: b.code, hold: true }, null];
      app.save(); app.sound.play(c ? 'menu.swapped' : 'menu.bound');
      next(a, all, c ? `Swapped with ${actionName(c.action)}.` : '');
    };
    const next = (a: Action, all: boolean, text = '') => {
      const n = JOBS[JOBS.indexOf(a) + 1];
      if (all && n) void ask(n, true);
      else { quit(); note = text || (all ? 'All set. Go and fly.' : `${actionName(a)} is set.`); draw(); }
    };

    const draw = () => {
      const was = (document.activeElement as HTMLElement | null)?.dataset?.key, seen = mine().length > 0, done = !!known() && !cal;
      const steps: [string, string, boolean, boolean][] = [
        ['Install DJI Assistant 2', 'So the computer can see it', seen, !seen], ['Switch on, plug in USB', seen ? cleanName(mine()[0].id).slice(0, 30) : 'With a data cable', seen, !seen],
        ['Move both sticks around', 'The game learns the corners', done, seen && !done], ['Give each job a button', 'Press the one you want', done && !wait && JOBS.some((a) => row()[a]?.[0]), done],
      ];
      const sides = drone() ? ['Turn', 'Roll'] : ['Roll', 'Turn'];
      const seg = tabs(['Like PS5', 'Drone style'], drone() ? 1 : 0, (i) => { style = i === 1; for (const m of Object.values(extras.dji)) m.drone = style; saveExtras(); draw(); }, { position: 'absolute', right: 40, top: 28 }, { width: 150, height: 54, fontSize: 30 });
      seg.querySelectorAll('button').forEach((b, i) => { b.dataset.key = `st${i}`; });
      const tagged = (b: HTMLElement, k: string) => { b.dataset.key = k; return b; };
      const says = cal ? (at0 < 0 ? (seen ? 'Move a stick on the controller you want to fly with.' : 'Plug the controller in and move a stick.') : STEP_TEXT[cal.step]) : note || (seen && !done ? 'Found it. Press Start setup to learn the sticks.' : 'For the DJI FPV Remote Controller 3. Out of buttons? The keyboard still works for the rest.');
      const status = mono(says, 28, { flex: '1', ...(cal || wait ? { color: AMBER } : {}) }); status.setAttribute('role', 'status');
      body.replaceChildren(seg,
        panel({ left: 40, top: 116, width: 390, height: 372, padding: 20 }, title('Set up once', 34, { color: AMBER }), h('div', { marginTop: 18, display: 'flex', flexDirection: 'column', gap: 13 }, ...steps.map(([a, b, ok, now], i) =>
          h('div', { display: 'flex', gap: 14, alignItems: 'flex-start' }, title(String(i + 1), 30, { flex: 'none', width: 40, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', background: ok ? MINT : now ? AMBER : '#5a6478', color: INK }), h('div', {}, mono(a, 30), mono(b, 25, { marginTop: 4, color: '#cfc6e8', whiteSpace: 'nowrap' })))))),
        panel({ left: 1010, top: 116, width: 390, height: 372, padding: 20 }, title('Your buttons', 34, { color: AMBER }), h('div', { marginTop: 10, display: 'flex', flexDirection: 'column', gap: 4 }, ...JOBS.map((a) => {
          const on = wait === a, b = row()[a]?.[0];
          return h('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 44 }, mono(actionName(a), 29), tagged(small(on ? 'Press now' : b ? codeName(b, 'dji') : 'Set', () => { if (on) { quit(); note = ''; draw(); } else { cal = null; void ask(a, false); } }, { width: 150, height: 44, fontSize: 27, border: `2px solid ${CREAM}`, background: on ? AMBER : b ? CREAM : INK, color: on || b ? INK : CREAM }), a));
        }))),
        panel({ left: 40, top: 512, width: 770, height: 200, padding: '16px 22px' }, title('Left stick', 34, { color: AMBER }), h('div', { marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 },
          axisRow('Forward', 'Go', 'The further you push, the faster', MINT, 90), axisRow('Middle', 'Off', 'Fine if your stick does not spring back', CREAM, 90), axisRow('Back', 'Brake', 'Slows you down. Never reverses', RED, 90))),
        panel({ left: 830, top: 512, width: 570, height: 200, padding: '16px 22px' }, title('Sideways', 34, { color: AMBER }), h('div', { marginTop: 10, fontSize: 28, lineHeight: 1.25 },
          h('div', {}, 'Left stick: ', h('span', { color: AMBER }, sides[0])), h('div', {}, 'Right stick: ', h('span', { color: AMBER }, sides[1])), h('div', {}, app.profile.settings.invertY ? 'Right stick forward climbs, back dives' : 'Right stick back climbs, forward dives'))),
        at({ left: 40, right: 40, bottom: 28, height: 50, display: 'flex', alignItems: 'center', gap: 14 }, status,
          wait && line ? tagged(small('Skip', () => next(wait!, true), { width: 170 }), 'skip') : null,
          tagged(cal ? small('Stop', () => { cal = null; draw(); }, { width: 190 }) : small(known() ? 'Redo setup' : 'Start setup', begin, { width: 190 }, !known() && seen), 'setup')));
      if (was) root.querySelector<HTMLElement>(`[data-key="${was}"]`)?.focus({ preventScroll: true });
    };
    const live = () => {
      raf = requestAnimationFrame(live);
      const pads = cal ? allPads() : mine();
      if (cal) {
        if (at0 < 0) pads.forEach((p) => { const r = (rest[p.index] ??= [...p.axes]); if (p.axes.some((v, i) => Math.abs(v - r[i]) > 0.4)) at0 = p.index; });
        const p = pads.find((x) => x.index === at0), was = cal.step;
        if (p) cal.feed(p.axes);
        else if (at0 >= 0) { cal = null; note = 'The controller dropped out. Plug it back in and start again.'; draw(); return; }
        if (cal.step !== was) app.sound.play('menu.bound');
        const map = p && cal.result(style);
        if (map) { extras.dji[p.id] = map; saveExtras(); cal = null; void ask(JOBS[0], true); }
      }
      const p = pads.find((x) => x.index === at0) ?? known() ?? pads[0], s = p ? readPad(p) : null, a = s?.map ? s.raw : p && cal ? p.axes : [0, 0, 0, 0];
      // The picture shows the real sticks, so undo the drone swap.
      const v = s?.map?.drone ? [a[2], a[1], a[0], a[3]] : a;
      dots.forEach((d, i) => { d.style.transform = `translate(${(v[i * 2] ?? 0) * 28}px, ${(v[i * 2 + 1] ?? 0) * 28}px)`; });
      const k = `${mine().map((x) => x.id)}|${cal?.step}|${at0}`;
      if (k !== key) { key = k; draw(); }
    };
    draw(); live();
    root.querySelector<HTMLElement>('button.on')?.focus({ preventScroll: true });
    return () => { gone = true; cancelAnimationFrame(raf); stop?.abort(); };
  },
};
export default def;
