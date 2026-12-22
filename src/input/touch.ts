import type { Action, FootInput, Input, ViewInput } from '@/contracts';
import { combatRules } from '@/combat/rules';
import { WEAPONS } from '@/combat/weapons';
import { toKt } from '@/core/units';
import { AMBER, at, css, CREAM, h, INK, MINT, MONO, RED, SHADOW, TITLE } from '@/ui/kit';
import type { Feel } from './feel';
import { footHelp } from './foot';
import { extras } from './extras';
import { host } from './host';
import { shape, shapeStick } from './reader';
/** design/screens/Phone.dc.html, drawn for 844 x 390 and scaled to the phone. */
export interface Touch {
  /** True once a finger has been used in this flight. */
  live: boolean;
  sticks(out: Input, flip: number): void; buttons(out: Input, view: ViewInput): void;
  /** Swap between the flying and the walking buttons. */
  foot(on: boolean): void; walk(out: FootInput, view: ViewInput): void;
  show(on: boolean): void; name(a: Action): string;
  /** Throttle mark for a stick that stays where you leave it. null hides it. */
  gauge(v: number | null): void; dispose(): void;
}
type Air = 'fire' | 'gun' | 'boost' | 'brake' | 'flare' | 'view' | 'swap' | 'use';
type Walk = 'shoot' | 'aim' | 'jump' | 'crouch' | 'reload' | 'grenade' | 'next' | 'act';
type Job = Air | Walk | 'pause';
const AIR: Air[] = ['fire', 'gun', 'boost', 'brake', 'flare', 'view', 'swap', 'use'], WALK: Walk[] = ['shoot', 'aim', 'jump', 'crouch', 'reload', 'grenade', 'next', 'act'];
/** Radians per design pixel of a thumb drag. */
const DRAG = 0.0062;
const REACH = 54, ROLL_LEVELS = new Set([14, 19]);
export function createTouch(used: () => void, feel: Feel): Touch {
  const on = new Map<Job, Set<number>>(), fresh = new Set<Job | 'cam'>();
  let walking = false, aiming = false, look: { id: number; x: number; y: number } | null = null, turnX = 0, turnY = 0, far = 0;
  let shown = false, live = false, stick: { id: number; x: number; y: number } | null = null, x = 0, y = 0, k = 1, w = 844, ht = 390;
  const layer = h('div', { position: 'fixed', left: 0, top: 0, transformOrigin: '0 0', display: 'none', touchAction: 'none', zIndex: 5, color: CREAM, fontFamily: MONO });
  layer.dataset.touch = '';
  const base = at({ width: 136, height: 136, borderRadius: '50%', border: `3px solid ${CREAM}`, background: 'rgba(28,23,48,.45)', pointerEvents: 'none' });
  const knob = at({ width: 58, height: 58, borderRadius: '50%', background: CREAM, border: `3px solid ${INK}`, boxSizing: 'border-box', pointerEvents: 'none' });
  const btns = {} as Record<Job, HTMLElement>;
  const make = (job: Job, label: string, s: Parameters<typeof at>[0]) => {
    const b = css(document.createElement('button'), { position: 'absolute', border: `3px solid ${CREAM}`, background: INK, color: CREAM, fontFamily: TITLE, fontWeight: 400, fontSize: 22, padding: 0, touchAction: 'none', ...s });
    b.type = 'button'; b.tabIndex = -1; b.textContent = label; b.dataset.job = job;
    on.set(job, new Set()); btns[job] = b; layer.append(b);
  };
  const round = (d: number, right: number, bottom: number, more = {}) => ({ width: d, height: d, borderRadius: '50%', right, bottom, ...more });
  layer.append(base, knob);
  make('fire', 'FIRE', round(92, 40, 28, { background: RED, color: INK }));
  make('gun', 'GUN', round(76, 146, 20));
  make('boost', 'BOOST', round(76, 52, 134, { background: AMBER, color: INK }));
  make('brake', 'BRAKE', round(64, 142, 108));
  make('flare', 'FLARE', round(60, 236, 20));
  make('use', 'LASER', round(60, 222, 92, { display: 'none' }));
  make('view', 'VIEW', { right: 48, top: 16, width: 84, height: 44, border: `2px solid ${CREAM}`, fontSize: 24 });
  make('swap', '', { right: 144, top: 16, height: 44, padding: '0 12px', border: `2px solid ${CREAM}`, whiteSpace: 'nowrap' });
  make('pause', 'II', { left: 150, top: 12, width: 44, height: 44, border: `2px solid ${CREAM}`, fontSize: 24 });
  // On foot, in the same places.
  make('shoot', 'SHOOT', round(92, 40, 28, { background: RED, color: INK }));
  make('aim', 'AIM', round(76, 146, 20));
  make('jump', 'JUMP', round(76, 52, 134, { background: AMBER, color: INK }));
  make('crouch', 'CROUCH', round(64, 142, 108, { fontSize: 19 }));
  make('reload', 'RELOAD', round(64, 236, 20, { fontSize: 19 }));
  make('grenade', 'GRENADE', round(64, 220, 96, { fontSize: 17 }));
  make('act', 'USE', round(76, 314, 24, { background: MINT, color: INK }));
  make('next', 'NEXT', { right: 48, top: 16, height: 44, padding: '0 12px', border: `2px solid ${CREAM}`, whiteSpace: 'nowrap' });
  for (const j of WALK) btns[j].style.display = 'none';
  const speed = at({ left: 48, top: 18, fontSize: 32, lineHeight: 1, whiteSpace: 'nowrap', textShadow: SHADOW, pointerEvents: 'none' });
  layer.append(speed);
  const turn = h('div', { position: 'fixed', inset: 0, zIndex: 9, display: 'none', alignItems: 'center', justifyContent: 'center', textAlign: 'center', background: '#4a4478', color: CREAM, font: `44px/1.1 ${TITLE}` }, 'Turn your phone sideways to play');
  turn.setAttribute('role', 'status');
  const mark = at({ top: '50%', left: 0, width: 26, height: 4, marginTop: -2, background: AMBER });
  const gauge = at({ left: 304, bottom: 28, width: 26, height: 120, boxSizing: 'border-box', border: `2px solid ${CREAM}`, background: INK, display: 'none' }, at({ top: '50%', left: -8, width: 38, height: 2, background: CREAM }), mark);
  document.body.append(layer, turn);

  const rest = () => { stick = null; x = y = far = 0; place(48 + 71, ht - 28 - 71); };
  const place = (cx: number, cy: number) => { css(base, { left: cx - 71, top: cy - 71 }); css(knob, { left: cx - 29 + x * REACH, top: cy - 29 + y * REACH }); };
  const phone = () => matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0;
  const fit = () => {
    k = Math.min(innerWidth / 844, innerHeight / 390); w = innerWidth / k; ht = innerHeight / k;
    css(layer, { width: w, height: ht, transform: `scale(${k})` });
    if (!stick) rest();
    const upright = phone() && innerHeight > innerWidth;
    turn.style.display = upright ? 'flex' : 'none';
    if (upright && shown && !host()?.game?.online) host()?.pause(true);
  };
  const clear = () => { for (const s of on.values()) s.clear(); fresh.clear(); look = null; turnX = turnY = 0; setAim(false); rest(); };
  // Thumbs are busy walking and looking, so aiming stays on until the next tap.
  const setAim = (v: boolean) => { aiming = v; css(btns.aim, { background: v ? AMBER : INK, color: v ? INK : CREAM }); };
  const begin = () => { if (!live) { live = true; layer.style.display = 'block'; } used(); };
  const down = (e: PointerEvent) => {
    if (!shown || e.pointerType !== 'touch' || turn.style.display !== 'none') return;
    e.preventDefault(); begin();
    // The layer may only have appeared with this very touch, so look at what is under the finger rather than at the target.
    const job = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-job]')?.dataset.job as Job | undefined;
    const px = e.clientX / k, py = e.clientY / k;
    if (job) { on.get(job)!.add(e.pointerId); fresh.add(job); btns[job].style.filter = 'brightness(1.35)'; if (job === 'aim') setAim(!aiming); if (job === 'shoot') look = { id: e.pointerId, x: px, y: py }; }
    else if (px < w * 0.45 && !stick) { stick = { id: e.pointerId, x: px, y: Math.min(py, ht - 20) }; place(px, stick.y); }
    else if (walking) look ??= { id: e.pointerId, x: px, y: py };
    // The small missile window sits top right, under the buttons.
    else if (inWindow(px, py)) fresh.add('cam');
  };
  /** 384 x 216 and its name bar, 32 from the right and 128 down on the 1440 x 810 stage. Same numbers as render/index.ts. */
  const inWindow = (px: number, py: number) => { const s = Math.min(w / 1440, ht / 810), r = (w + 1440 * s) / 2 - 32 * s, t = (ht - 810 * s) / 2 + 128 * s; return px > r - 384 * s && px < r && py > t && py < t + 262 * s; };
  const drag = (e: PointerEvent) => {
    if (e.pointerId === look?.id) {
      const px = e.clientX / k, py = e.clientY / k, r = DRAG * (0.5 + extras.padSpeed / 10);
      turnX += (px - look.x) * r; turnY -= (py - look.y) * r; look.x = px; look.y = py;
      return;
    }
    if (e.pointerId !== stick?.id) return;
    const dx = (e.clientX / k - stick.x) / REACH, dy = (e.clientY / k - stick.y) / REACH, m = Math.max(1, (far = Math.hypot(dx, dy)));
    x = dx / m; y = dy / m; place(stick.x, stick.y);
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId === stick?.id) rest();
    if (e.pointerId === look?.id) look = null;
    for (const [job, s] of on) if (s.delete(e.pointerId) && !s.size) btns[job].style.filter = '';
  };
  // Stops the page turning a tap into mouse clicks as well.
  const mute = (e: TouchEvent) => { if (shown) e.preventDefault(); };
  addEventListener('pointerdown', down); addEventListener('pointermove', drag); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  addEventListener('touchstart', mute, { passive: false }); addEventListener('resize', fit);
  fit();
  const held = (j: Job) => on.get(j)!.size > 0;
  /** The helicopter hangs still with nothing held, so its two buttons are forward and back. */
  const heli = () => host()?.game?.me?.loadout.jet === 'uh60';
  let line = '';
  const labels = () => {
    const me = host()?.game?.me;
    if (!me) return;
    // Some 1v1 rules take the missiles away, or the gun too.
    const g = host()!.game!, bare = !!g.rule && g.rule !== 'classic' && me.ammo.every((n) => !n), arms = bare ? (combatRules(g).noGun.has(me.id) ? 'NO WEAPONS' : 'GUN ONLY') : `${WEAPONS[me.loadout.stations[me.station]].name.toUpperCase()} ${me.ammo[me.station]}`;
    const again = g.setup.mode === 'trial', gun = me.loadout.stations[me.station], t = `${toKt(me.speed)} KT|${arms}|${me.threat}|${gun === 'laser' || me.onDeck || again}`;
    if (t === line) return;
    line = t;
    const [kt, name] = t.split('|');
    speed.textContent = kt; btns.swap.textContent = name;
    css(btns.flare, { background: me.threat ? AMBER : INK, color: me.threat ? INK : CREAM });
    btns.use.style.display = again || gun === 'laser' || me.onDeck ? '' : 'none';
    btns.boost.textContent = heli() ? 'GO' : 'BOOST'; btns.brake.textContent = heli() ? 'BACK' : 'BRAKE';
    const turns = rolls();
    btns.fire.textContent = turns ? 'ROLL >' : 'FIRE'; btns.gun.textContent = turns ? '< ROLL' : 'GUN';
    btns.use.textContent = again ? 'RESET' : gun === 'laser' ? 'LASER' : 'USE';
  };
  /** Levels flown on one side or upside down need a hand on the roll. Nothing is shot there, so the two gun buttons do it. */
  const rolls = () => { const s = host()?.game?.setup; return s?.mode === 'trial' && ROLL_LEVELS.has(s.trial ?? 0); };
  const WALK_NAMES: Partial<Record<Action, Walk>> = { use: 'act', swap: 'next' };
  const NAMES: Partial<Record<Action, string>> = { swap: 'the weapon name', aimX: 'Left thumb', aimY: 'Left thumb', missileCam: 'the small window' };
  return {
    get live() { return live; },
    sticks(out, flip) {
      out.aimX = shape(x, 0.08); out.aimY = shape(y, 0.08) * flip;
      // Throttle looks after itself: most of the way open, so there is still something left for a tight turn.
      out.throttle = held('brake') ? -1 : held('boost') ? 1 : heli() ? 0 : 0.8;
      if (rolls()) out.roll = (held('fire') ? 1 : 0) - (held('gun') ? 1 : 0);
      else out.gun ||= feel.onTarget();
    },
    buttons(out, view) {
      if (!rolls()) { out.gun ||= held('gun'); out.fireHeld ||= held('fire'); out.fire ||= fresh.has('fire'); }
      out.boost ||= held('boost') && !heli(); out.use ||= held('use');
      out.swap ||= fresh.has('swap'); out.flare ||= fresh.has('flare');
      view.view ||= fresh.has('view'); view.pause ||= fresh.has('pause'); view.missileCam ||= fresh.has('cam');
      fresh.clear(); labels();
    },
    foot(v) {
      // A thumb already on the stick carries on steering, in the helicopter or on foot.
      const kept = stick, kx = x, ky = y, kf = far;
      walking = v; clear(); line = '';
      if (kept) { stick = kept; x = kx; y = ky; far = kf; place(kept.x, kept.y); }
      for (const j of AIR) btns[j].style.display = v ? 'none' : '';
      for (const j of WALK) btns[j].style.display = v && j !== 'act' ? '' : 'none';
      for (const b of Object.values(btns)) b.style.filter = '';
      speed.style.display = v ? 'none' : '';
    },
    walk(out, view) {
      const help = footHelp(), can = help?.canUse() ?? false;
      if (stick) { const [mx, my] = shapeStick(x, y, 0.08, 1); out.moveX = mx; out.moveY = -my; }
      // Dragging the thumb well past the ring, forward, runs.
      out.sprint ||= far > 1.4 && y < -0.7;
      out.turnX += turnX; out.turnY += turnY; turnX = turnY = 0;
      out.shoot ||= held('shoot') || fresh.has('shoot') || (help?.onTarget() ?? false); out.aim ||= aiming; out.crouch ||= held('crouch') || fresh.has('crouch');
      out.jump ||= fresh.has('jump'); out.reload ||= fresh.has('reload'); out.grenade ||= fresh.has('grenade'); out.swap ||= fresh.has('next');
      out.use ||= !!can && (held('act') || fresh.has('act')); view.pause ||= fresh.has('pause');
      fresh.clear();
      const t = `${can === true ? 'USE' : can || ''}|${help?.weapon?.() ?? 'NEXT'}`;
      if (t === line) return;
      line = t;
      const [act, next] = t.split('|');
      btns.act.style.display = act ? '' : 'none'; if (act) btns.act.textContent = act;
      btns.next.textContent = next;
    },
    show(v) {
      shown = v; live = v && phone(); clear(); line = '';
      layer.style.display = live ? 'block' : 'none';
      if (live) used();
      if (!v) gauge.remove(); else if (phone()) fit();
    },
    name: (a) => (walking ? btns[WALK_NAMES[a] ?? (a as Job)]?.textContent : undefined) ?? (a === 'use' && host()?.game?.setup.mode === 'trial' ? 'RESET' : NAMES[a]) ?? btns[a as Job]?.textContent ?? 'Not set',
    gauge(v) {
      gauge.style.display = v === null ? 'none' : '';
      if (v === null) return;
      if (!gauge.isConnected) document.querySelector('#stage')?.append(gauge);
      mark.style.top = `${50 - v * 46}%`; mark.style.background = v === 0 ? MINT : AMBER;
    },
    dispose() {
      removeEventListener('pointerdown', down); removeEventListener('pointermove', drag); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      removeEventListener('touchstart', mute); removeEventListener('resize', fit); layer.remove(); turn.remove(); gauge.remove();
    },
  };
}
