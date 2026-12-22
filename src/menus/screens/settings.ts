import type { Action, Binding, DeviceId, ScreenDef, Settings } from '@/contracts';
import { AIR_ACTIONS, actionName, cannotBind, clash, clearBinding, codeName, defaultBindings, extras, FOOT_ACTIONS, resetBinding, setBinding, swapBinding, type Where } from '@/input';
import { AMBER, at, button, CREAM, h, INK, MINT, mono, title } from '@/ui/kit';
import { heading, menuButton, panel, small, tabs, wall } from '../controls/parts';
/** design/screens/Settings.dc.html. Every change applies at once and is kept on this device. */
type Opt = { name: string; get(s: Settings): number; set(s: Settings, v: number): void } & ({ options: string[] } | { max: number; sound?: string });
const pick = <K extends keyof Settings>(name: string, key: K, options: string[], values: Settings[K][]): Opt => ({ name, options, get: (s) => Math.max(0, values.indexOf(s[key])), set: (s, v) => { s[key] = values[v]; } });
const onOff = (name: string, key: 'killSlow' | 'autoLevel' | 'hints' | 'subtitles' | 'speedLines') => pick(name, key, ['Off', 'On'], [false, true]);
const vol = (name: string, key: string, sound: string): Opt => ({ name, max: 10, sound, get: (s) => s.volume[key] ?? 8, set: (s, v) => { s.volume[key] = v; } });
const TABS = ['Game', 'Controls', 'Sound', 'Screen'];
const ROWS: Record<string, Opt[]> = {
  Game: [
    pick('Difficulty', 'difficulty', ['Easy', 'Normal', 'Ace'], ['easy', 'normal', 'ace']), pick('Aim help', 'aimHelp', ['Off', 'Light', 'Strong'], [0, 1, 2]), pick('Missile cam', 'missileCam', ['Off', 'Corner', 'Full'], ['off', 'corner', 'full']),
    onOff('Kill slow motion', 'killSlow'), pick('Climb with', 'invertY', ['Pull back', 'Push forward'], [false, true]), onOff('Level wings for me', 'autoLevel'),
    pick('Walk to the jet', 'walk', ['Always', 'First match', 'Skip'], ['always', 'first', 'skip']), onOff('Hints', 'hints'),
  ],
  Sound: [
    vol('Everything', 'all', 'ui-pick'), vol('Kills and explosions', 'kills', 'explosion'), vol('Guns and missiles', 'guns', 'gun'), vol('Jet engines', 'engines', 'boost'),
    vol('Warnings', 'warnings', 'lock'), vol('Radio voices', 'radio', 'radio'), vol('Menus', 'menus', 'ui-pick'), vol('Music', 'music', 'music'),
  ],
  Screen: [
    pick('Pixels', 'pixels', ['Chunky', 'Fine'], ['chunky', 'fine']), pick('Smoothness', 'fps', ['Auto', '60', '120'], [0, 60, 120]), { name: 'Screen shake', max: 10, get: (s) => s.shake, set: (s, v) => { s.shake = v; } },
    pick('Flashes', 'flash', ['Soft', 'Full'], ['soft', 'full']), pick('Colours', 'palette', ['Normal', 'Colour-blind'], ['normal', 'cb']), pick('Numbers on screen', 'hudSize', ['Small', 'Normal', 'Big'], [0, 1, 2]),
    onOff('Radio subtitles', 'subtitles'), onOff('Speed lines', 'speedLines'),
  ],
};
const DEVICES: [DeviceId, string, string][] = [['mouse', 'Mouse, keys', 'keys'], ['ps5', 'PS5', 'controller'], ['dji', 'DJI', 'dji']];
const IDLE = 'Pick an action, then press the key or button you want.';

const def: ScreenDef = {
  id: 'settings',
  mount(root, app, params) {
    const s = app.profile.settings;
    let tab = Math.max(0, TABS.indexOf(String(params.tab ?? (app.input.active === 'touch' ? 'Game' : 'Controls')))), foot = false, dev = Math.max(0, DEVICES.findIndex(([d]) => d === (params.device ?? (app.input.active === 'pad' ? 'ps5' : app.input.active))));
    let wait: { a: Action; slot: 0 | 1 } | null = null, asked: Binding | null = null, msg = IDLE, stop: AbortController | null = null, gone = false;
    const body = at({ inset: 0 });
    body.dataset.sounds = '';
    wall(root); root.append(heading('Settings'), body, menuButton(app, 40));

    /** Rebuilding would drop the highlight, so it goes back to the same button by name. */
    const draw = () => {
      const was = (document.activeElement as HTMLElement | null)?.dataset?.key;
      body.replaceChildren(
        named(tabs(TABS, tab, (i) => { cancel(); tab = i; params.tab = TABS[i]; app.sound.play('ui-tab'); draw(); }, { position: 'absolute', left: 300, top: 28 }, { width: 160, height: 54, fontSize: 30 }), 'tab'),
        TABS[tab] === 'Controls' ? controls() : rows(ROWS[TABS[tab]]),
      );
      if (was) body.querySelector<HTMLElement>(`[data-key="${was}"]`)?.focus({ preventScroll: true });
    };
    const named = (el: HTMLElement, key: string) => { el.querySelectorAll('button').forEach((b, i) => { b.dataset.key = `${key}${i}`; }); return el; };

    /* ---- plain rows */
    const rows = (list: Opt[]) => panel({ left: 40, top: 112, width: 1360, height: 658, padding: '30px 40px' }, ...list.map((o) => {
      const v = o.get(s), max = 'options' in o ? o.options.length : o.max;
      const step = (d: number) => {
        const n = 'options' in o ? (v + d + max) % max : Math.max(0, Math.min(max, v + d));
        o.set(s, n); app.save();
        if ('options' in o) app.sound.play(o.options[0] === 'Off' && max === 2 ? (n ? 'ui-on' : 'ui-off') : 'ui-tab');
        else { app.sound.play('ui-tick', { pitch: 0.8 + n * 0.05 }); if (o.sound) app.sound.play(o.sound, { gain: 0.8 }); }
        draw();
      };
      const arrow = (t: string, d: number, word: string) => { const b = button(t, () => step(d), { width: 56, height: 50, fontSize: 34, padding: 0 }); b.setAttribute('aria-label', `${word}, ${o.name}`); b.dataset.key = `${o.name}${d}`; return b; };
      return h('div', { display: 'flex', alignItems: 'center', height: 73 }, mono(o.name, 34, { flex: '1' }), arrow('<', -1, 'Less'),
        h('div', { width: 420, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 18 },
          'options' in o ? null : h('div', { width: 280, height: 20, border: `2px solid ${CREAM}` }, h('div', { width: `${(v / max) * 100}%`, height: '100%', background: MINT })),
          title('options' in o ? o.options[v] : String(v), 32)),
        arrow('>', 1, 'More'));
    }));

    /* ---- key binding */
    const where = (): Where => (foot ? 'foot' : 'air');
    const device = () => DEVICES[dev][0];
    const row = () => s.bindings[device()][where()];
    const cancel = (text = IDLE) => { stop?.abort(); stop = null; wait = null; asked = null; msg = text; };
    const keep = (text: string, sound = 'ui-bound') => { cancel(text); app.save(); app.sound.play(sound); draw(); };
    const start = (a: Action, slot: 0 | 1) => {
      if (wait?.a === a && wait.slot === slot && !asked) { cancel(); draw(); return; }
      cancel(); wait = { a, slot }; app.sound.play('ui-pick');
      msg = `Now press what you want for ${actionName(a, where())}. Click it again to cancel.`;
      draw(); void hear();
    };
    const hear = async () => {
      const w = wait, mine = (stop = new AbortController());
      let b: Binding;
      try { b = await app.input.listen(device(), mine.signal); }
      catch { if (!gone && stop === mine) { cancel(); draw(); } return; }
      if (gone || stop !== mine || !w) return;
      stop = null;
      const name = codeName(b, device()), who = actionName(w.a, where());
      // Esc cancels, except where Esc is the usual key.
      if (b.code === 'Escape' && w.a !== 'pause') { cancel(); draw(); return; }
      if (b.code === 'Delete') { if (clearBinding(row(), w.a, w.slot)) keep(`${who} has nothing there now.`); else { cancel(`${who} always needs something. Press a new key for it instead.`); app.sound.play('ui-no'); draw(); } return; }
      if (cannotBind(b.code)) { msg = 'The browser keeps that key for itself. Press another one.'; app.sound.play('ui-no'); draw(); void hear(); return; }
      const c = clash(row(), w.a, b);
      if (c) { asked = b; msg = `${name} is already ${actionName(c.action, where())}.`; app.sound.play('ui-clash'); draw(); body.querySelector<HTMLElement>('[data-key=swap]')?.focus({ preventScroll: true }); return; }
      setBinding(row(), w.a, w.slot, b);
      keep(`${who} is now ${name}.`);
    };
    const swap = () => {
      if (!wait || !asked) return;
      const { a, slot } = wait, other = clash(row(), a, asked), back = `${a}${slot}`;
      if (swapBinding(row(), a, slot, asked)) keep('Swapped.', 'ui-swapped');
      else { cancel(`${actionName(other!.action, where())} always needs something. Give it another key first.`); app.sound.play('ui-no'); draw(); }
      body.querySelector<HTMLElement>(`[data-key="${back}"]`)?.focus({ preventScroll: true });
    };
    const controls = () => {
      const real = !foot && device() === 'ps5' && extras.padStyle === 'stick', r = row();
      // Flying by stick, the steering stick rolls and these two are the rudder.
      const list = foot ? FOOT_ACTIONS : real ? AIR_ACTIONS.map(([a, n]): [Action, string] => [a, a === 'rollLeft' ? 'Rudder left' : a === 'rollRight' ? 'Rudder right' : n]) : AIR_ACTIONS;
      const slot = (a: Action, i: 0 | 1, w: number) => {
        const on = wait?.a === a && wait.slot === i, b = r[a]?.[i], main = i === 0, text = on ? (device() === 'mouse' ? 'Press a key' : 'Press now') : !b && !main ? '+' : codeName(b, device());
        const el = small(text, () => start(a, i), { width: w, fontSize: main && text.length < 19 ? 28 : text.length > 11 ? 20 : 24, background: on ? AMBER : b ? CREAM : INK, color: on || b ? INK : CREAM, overflow: 'hidden' });
        el.dataset.key = `${a}${i}`; el.setAttribute('aria-label', `${actionName(a, where())}, ${main ? 'main' : 'spare'}: ${text === '+' ? 'Not set' : text}`);
        return el;
      };
      const top = h('div', { display: 'flex', gap: 8 },
        named(tabs(DEVICES.map(([, n]) => n), dev, (i) => { cancel(); app.sound.play('ui-tab'); dev = i; params.device = DEVICES[i][0]; draw(); }, {}, { width: 170, height: 50, fontSize: 28 }), 'dev'), h('span', { width: 14 }),
        named(tabs(['Flying', 'On foot'], foot ? 1 : 0, (i) => { cancel(); app.sound.play('ui-tab'); foot = i === 1; draw(); }, {}, { width: 130, height: 50, fontSize: 28 }, MINT), 'foot'),
        small('See the layout', () => app.go(DEVICES[dev][2]), { width: 190, marginLeft: 'auto', background: 'transparent' }),
        small('Reset all', () => { cancel(); s.bindings = { ...s.bindings, [device()]: defaultBindings()[device()] }; keep(`${DEVICES[dev][1]} is back to normal.`); }, { width: 190 }));
      const grid = h('div', { position: 'relative', marginTop: 18, height: 464 }, ...list.map(([a, n], i) => at({ left: i > 7 ? 690 : 0, top: (i % 8) * 58, width: 612, height: 50, display: 'flex', alignItems: 'center', gap: 8 }, mono(n, 31, { flex: '1', whiteSpace: 'nowrap' }), slot(a, 0, 240), slot(a, 1, 130))));
      const act = (label: string, f: () => void, key: string, hot = false) => { const b = small(label, f, { width: 170, ...(hot ? { background: AMBER, color: INK } : {}) }); b.dataset.key = key; return b; };
      const foots = h('div', { position: 'absolute', left: 26, right: 26, bottom: 16, height: 50, display: 'flex', alignItems: 'center', gap: 14 }, mono(msg, 29, { flex: '1' }),
        ...(asked ? [act('Swap them', swap, 'swap', true), act('Leave it', () => { cancel(); draw(); }, 'leave')] : wait ? [
          act('Reset this', () => { const a = wait!.a, ok = resetBinding(row(), a, defaultBindings()[device()][where()]); if (ok) keep(`${actionName(a, where())} is back to normal.`); else { cancel('Something that needs a key is using it. Move that first.'); draw(); } }, 'reset'),
          act('Clear', () => { const { a, slot: i } = wait!; if (clearBinding(row(), a, i)) keep(`${actionName(a, where())} has nothing there now.`); else { cancel(`${actionName(a, where())} always needs something.`); app.sound.play('ui-no'); draw(); } }, 'clear'),
        ] : []));
      foots.setAttribute('aria-live', 'polite');
      return panel({ left: 40, top: 112, width: 1360, height: 658, padding: '22px 26px' }, top, grid, foots);
    };
    draw();
    body.querySelector<HTMLElement>('button.on')?.focus({ preventScroll: true });
    return () => { gone = true; stop?.abort(); };
  },
};
export default def;
