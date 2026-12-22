import type { Action, Binding, Device, DeviceId, Input, InputHub, Settings, ViewInput, FootInput } from '@/contracts';
import { clamp, damp } from '@/core/math';
import { SPECS } from '@/flight/specs';
import { codeName, printed } from './codes';
import { blankFoot, blankInput, blankView } from './defaults';
import { extras } from './extras';
import { createFeel } from './feel';
import { FULL_KEY, fullscreen, wireFullscreen } from './fullscreen';
import { createHints } from './hints';
import { host } from './host';
import { listenFor } from './listen';
import { createNav } from './nav';
import { allPads, type PadState, readPad } from './pads';
import { Reader, restAtCruise } from './reader';
import { createTouch } from './touch';

export * from './codes';
export { Calibrator, type DjiMap, STEP_TEXT } from './dji';
export { extras, saveExtras } from './extras';
export { allPads, cleanName, kindOf, readPad } from './pads';
export { FULL_KEY, fullscreen } from './fullscreen';
export { defaultBindings } from './defaults';
export { host } from './host';
export { type FootHelp, setFootHelp } from './foot';
export { blankFoot } from './defaults';

/** The player gave the full screen key another job. */
export const fullKeyTaken = (s: Settings) => [s.bindings.mouse.air, s.bindings.mouse.foot].some((r) => Object.values(r).some((b) => b?.some((x) => x?.code === FULL_KEY)));
type Kind = PadState['kind'];
const TICK = 1 / 60, HAND = /^Arrow|^Mouse/;
/** Turned per mouse count on foot, at normal speed. */
const RADIANS = 0.0022;
/** Mouse and keys are always on. Controllers and touch add to them; whichever steered last is in charge of the sticks and the prompts. */
export function createInput(el: HTMLElement, settings: Settings): InputHub {
  let s = settings, on = false, locked = false, ax = 0, ay = 0, nudge = 0;
  /** On foot, and whether the mode asked for foot input since the last read(). */
  let foot = false, asked = false, turnX = 0, turnY = 0;
  const MOVES: Action[] = ['go', 'brake', 'rollLeft', 'rollRight'];
  const rowOf = (d: DeviceId) => s.bindings[d === 'pad' ? 'ps5' : d][foot ? 'foot' : 'air'];
  const down = new Set<string>(), fresh = new Set<string>();
  const readers: Record<'mouse' | Kind, Reader> = { mouse: new Reader(), ps5: new Reader(), pad: new Reader(), dji: new Reader() };
  const make = (id: DeviceId, name: string, connected = false): Device => ({
    id, name, connected, lastUsed: 0,
    read(out, view) { Object.assign(out, blankInput()); Object.assign(view, blankView()); one(id, out, view); },
    readFoot(out) { Object.assign(out, blankFoot()); if (id !== 'touch') readers[id].foot(out); },
  });
  const devices = { mouse: make('mouse', 'Mouse and keys', true), ps5: make('ps5', 'PS5 controller'), dji: make('dji', 'DJI controller'), pad: make('pad', 'Controller'), touch: make('touch', 'Touch', navigator.maxTouchPoints > 0) };
  const use = (id: DeviceId) => { hub.active = id; devices[id].lastUsed = performance.now(); document.documentElement.dataset.input = id; };

  /* ---- mouse and keys */
  const steers = (code: string) => HAND.test(code) || MOVES.some((a) => rowOf('mouse')[a]?.some((b) => b?.code === code));
  // The keyboard still works for the odd job while a controller steers, without taking the sticks away.
  const press = (c: string) => { if (!down.has(c)) fresh.add(c); down.add(c); if (steers(c) || hub.active === 'mouse') use('mouse'); };
  const kd = (e: KeyboardEvent) => { if (!on || (e.target as HTMLElement)?.tagName === 'INPUT') return; if (!e.metaKey && !e.ctrlKey) e.preventDefault(); if (!e.repeat) press(e.code); };
  const ku = (e: KeyboardEvent) => void down.delete(e.code);
  const md = (e: MouseEvent) => { if (on) { press(`Mouse${e.button}`); if (!document.pointerLockElement) void lock(); } };
  const pu = (e: MouseEvent) => void down.delete(`Mouse${e.button}`);
  const mm = (e: PointerEvent) => {
    if (!on || e.pointerType === 'touch') return;
    // A bump of the desk must not take over from a controller.
    if (hub.active !== 'mouse') { nudge += Math.abs(e.movementX) + Math.abs(e.movementY); if (nudge < 40) return; use('mouse'); }
    if (foot) { const r = (extras.mouseSpeed / 5) * RADIANS; turnX += e.movementX * r; turnY -= e.movementY * r; return; }
    const k = (extras.mouseSpeed / 5) / 260;
    ax = clamp(ax + e.movementX * k, -1, 1); ay = clamp(ay + e.movementY * k * (s.invertY ? -1 : 1), -1, 1);
  };
  const wh = (e: WheelEvent) => { if (on && e.deltaY) fresh.add(e.deltaY > 0 ? 'WheelDown' : 'WheelUp'); };
  const cm = (e: Event) => e.preventDefault();
  const blur = () => down.clear();
  // Esc frees the mouse before the page sees the key, so losing the lock counts as pause.
  const lk = () => { const now = !!document.pointerLockElement; const fell = on && !now && locked; locked = now; if (fell) { if (fullscreen.moving) void lock(); else host()?.pause(true); } };
  const lock = async () => {
    if (hub.active === 'touch') return;
    try { await el.requestPointerLock(); } catch { /* refused just after Esc, or no mouse capture here: a click tries again, and arrow keys steer */ }
  };

  /* ---- controllers */
  let pads: PadState[] = [], ref: number[] = [], lastIds = '', lost = false, armed = false, wasMiddle = true;
  const poll = () => {
    const now = allPads();
    pads = now.length ? now.map(readPad) : [];
    const ids = pads.map((p) => p.pad.id).join('|');
    if (ids !== lastIds) {
      const gone = hub.active !== 'mouse' && hub.active !== 'touch' && !pads.some((p) => p.kind === hub.active);
      lastIds = ids; ref = []; armed = false;
      for (const k of ['ps5', 'pad', 'dji'] as const) devices[k].connected = pads.some((p) => p.kind === k);
      if (gone && on) { lost = true; if (host()?.game && !host()!.game!.online) host()!.pause(true); }
    }
  };
  const active = (): PadState | undefined => pads.find((p) => p.kind === hub.active);
  /** A stick that stays where you leave it only counts when it moves. */
  const watch = () => {
    for (const p of pads) {
      const k = p.pad.index * 8;
      let moved = p.down.size > 0 && ![...p.down].every((c) => readers[p.kind].isStale(c));
      p.axes.slice(0, 4).forEach((v, i) => { if (ref[k + i] === undefined) ref[k + i] = v; else if (Math.abs(v - ref[k + i]) > 0.2) { ref[k + i] = v; moved = true; } });
      if (moved) { nudge = 0; lost = false; if (hub.active !== p.kind) use(p.kind); else devices[p.kind].lastUsed = performance.now(); }
    }
  };
  const step = () => {
    for (const k of ['mouse', 'ps5', 'pad', 'dji'] as const) readers[k].row = rowOf(k);
    readers.mouse.step({ down, tapped: fresh, axes: [] });
    for (const k of ['ps5', 'pad', 'dji'] as const) { const p = pads.find((x) => x.kind === k); readers[k].step(p ? { down: p.down, axes: foot ? p.flat : p.axes } : { down: new Set(), axes: [] }); }
  };
  /** Whatever is held must be let go before it counts again, except walking and steering, which carry on. */
  const settle = () => {
    const still = (d: DeviceId, codes: Iterable<string>) => { const go = MOVES.flatMap((a) => rowOf(d)[a] ?? []).map((b) => b?.code); return [...codes].filter((c) => !go.includes(c)); };
    readers.mouse.settle(still('mouse', down));
    for (const p of pads) readers[p.kind].settle(still(p.kind, p.down));
    fresh.clear(); ax = ay = turnX = turnY = 0;
  };
  /** Out of the aircraft or back in. */
  const change = (v: boolean) => { foot = v; settle(); touch.foot(v); if (v) hints.show(false); };
  const flip = () => (s.invertY ? -1 : 1);

  /** The sticks of one device. */
  const sticks = (id: DeviceId, out: Input) => {
    if (id === 'touch') { touch.sticks(out, flip()); return; }
    const r = readers[id];
    if (id === 'mouse') {
      out.aimX = ax; out.aimY = ay;
      out.throttle = r.held('brake') ? -1 : r.held('go') ? 1 : extras.coast ? 0 : 0.5;
    } else {
      const k = 0.5 + extras.padSpeed / 10;
      out.aimX = clamp(r.axis('aimX') * k, -1, 1); out.aimY = clamp(r.axis('aimY') * k, -1, 1) * flip();
      out.throttle = r.amount('go') - r.amount('brake');
      if (id === 'dji') {
        const middle = out.throttle === 0;
        if (middle && !wasMiddle && armed) host()?.sound.play('ui-tick', { gain: 0.6 });
        wasMiddle = middle; armed ||= middle;
        // The left stick may have been left anywhere, so it does nothing until it has been through the middle.
        if (!armed) out.throttle = 0;
        // No gun button: the gun fires by itself when it is on target.
        if (!r.bound('gun')) out.gun ||= feel.onTarget();
      }
    }
    out.roll = clamp(r.amount('rollRight') - r.amount('rollLeft'), -1, 1);
    if (id === 'ps5' || id === 'pad') padFeel(r, out);
  };
  /** By stick, the steering stick rolls and what used to roll is the rudder. Letting go of the speed stick holds a cruise, as the keys do. */
  const padFeel = (r: Reader, out: Input) => {
    // A helicopter hovers when you let go.
    const jet = host()?.game?.me?.loadout.jet;
    if (!extras.coast && !(jet && SPECS[jet].heli)) out.throttle = restAtCruise(out.throttle);
    if (extras.padStyle !== 'stick') return;
    if (Math.abs(out.aimX) > 0.05) r.stopLevel();
    out.stick = true;
    [out.aimX, out.roll] = [out.roll, out.aimX];
  };
  const one = (id: DeviceId, out: Input, view: ViewInput) => { sticks(id, out); if (id === 'touch') touch.buttons(out, view); else readers[id].buttons(out, view); };

  const full = wireFullscreen({ flying: () => on, taken: () => fullKeyTaken(s), lost: () => host()?.pause(true) });
  const feel = createFeel((a, b, ms) => hub.vibrate(a, b, ms));
  const touch = createTouch(() => use('touch'), feel);
  const hints = createHints((a) => hub.prompt(a), () => hub.active);

  const hub: InputHub = {
    devices: Object.values(devices), active: 'mouse',
    read(out, view) {
      Object.assign(out, blankInput()); Object.assign(view, blankView());
      // On foot nobody flies from here: readFoot has the keys.
      if (asked) { asked = false; return; }
      if (foot) change(false);
      if (!on) { fresh.clear(); return; }
      poll(); watch(); step();
      const kx = (down.has('ArrowRight') ? 1 : 0) - (down.has('ArrowLeft') ? 1 : 0), ky = (down.has('ArrowDown') ? 1 : 0) - (down.has('ArrowUp') ? 1 : 0);
      if (kx || ky) { ax = damp(ax, kx, 8, TICK); ay = damp(ay, ky * flip(), 8, TICK); }
      else { ax = damp(ax, 0, 2.6, TICK); ay = damp(ay, 0, 2.6, TICK); }
      sticks(hub.active, out);
      for (const r of Object.values(readers)) r.buttons(out, view);
      if (touch.live) touch.buttons(out, view);
      // The controller in use dropped out: level the jet and coast until something else is touched.
      if (lost && !active()) { out.aimX = out.aimY = out.roll = out.throttle = 0; out.level = true; if (fresh.size || nudge > 40) lost = false; }
      fresh.clear();
      feel.tick(out); hints.tick(out, s.hints);
      touch.gauge(hub.active === 'dji' ? out.throttle : null);
    },
    readFoot(out: FootInput, view: ViewInput) {
      Object.assign(out, blankFoot()); Object.assign(view, blankView());
      asked = true;
      poll();
      if (!foot) change(true);
      if (!on) { fresh.clear(); turnX = turnY = 0; return; }
      watch(); step();
      for (const r of Object.values(readers)) { r.foot(out); view.pause ||= r.hit('pause'); }
      const id = hub.active;
      // Walking comes from whoever is in charge. Leftover pushes on another device do not add up.
      out.moveX = out.moveY = 0;
      if (id === 'mouse') {
        const r = readers.mouse, x = r.amount('rollRight') - r.amount('rollLeft'), y = r.amount('go') - r.amount('brake'), k = x && y ? Math.SQRT1_2 : 1;
        out.moveX = x * k; out.moveY = y * k;
        out.lookX = (down.has('ArrowRight') ? 1 : 0) - (down.has('ArrowLeft') ? 1 : 0); out.lookY = (down.has('ArrowUp') ? 1 : 0) - (down.has('ArrowDown') ? 1 : 0);
      } else if (id !== 'touch') {
        const r = readers[id], k = 0.5 + extras.padSpeed / 10;
        out.moveX = r.amount('rollRight') - r.amount('rollLeft'); out.moveY = r.amount('go') - r.amount('brake');
        // The binding says "back is plus", which is a climb in the air. On foot, back looks down.
        out.lookX = clamp(r.axis('aimX') * k, -1, 1); out.lookY = clamp(-r.axis('aimY') * k, -1, 1);
        if (id === 'dji') { armed ||= out.moveY === 0; if (!armed) out.moveY = 0; }
      }
      out.turnX = turnX; out.turnY = turnY;
      if (touch.live) touch.walk(out, view);
      if (lost && !active()) { out.moveX = out.moveY = out.lookX = out.lookY = 0; if (fresh.size || nudge > 40) lost = false; }
      fresh.clear(); turnX = turnY = 0;
      feel.tick(blankInput()); touch.gauge(null);
    },
    capture(v) {
      on = v; down.clear(); nudge = 0;
      poll();
      settle();
      if (v) lost = false;
      touch.show(v); hints.show(v); nav.enable(!v);
      // The news that the mouse is free can come after the next level has started. That is not the Esc key.
      if (!v) locked = false;
      if (v) { void lock(); full.resume(); } else if (document.pointerLockElement) document.exitPointerLock();
    },
    apply(n) { s = n; document.documentElement.dataset.palette = n.palette; },
    vibrate(strong, weak, ms) {
      if (!extras.vibrate) return;
      if (hub.active === 'touch') { navigator.vibrate?.(Math.min(60, ms * Math.max(strong, weak))); return; }
      const act = active()?.pad.vibrationActuator as (GamepadHapticActuator & { playEffect?: (t: string, o: object) => Promise<unknown> }) | null | undefined;
      void act?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: clamp(strong, 0, 1), weakMagnitude: clamp(weak, 0, 1) })?.catch(() => {});
    },
    listen(device, signal) { return listenFor(device, signal, (v) => nav.hush(v)); },
    prompt(a) {
      if (hub.active === 'touch') return touch.name(a);
      const first = (d: DeviceId) => rowOf(d)[a]?.find((b): b is Binding => !!b);
      const mine = first(hub.active);
      // A job with no button on this controller still works from the keyboard.
      return mine ? codeName(mine, hub.active) : codeName(first('mouse'), 'mouse');
    },
    dispose() {
      for (const [t, k, f] of wires) t.removeEventListener(k, f as EventListener);
      full.dispose(); touch.dispose(); hints.dispose(); nav.dispose(); feel.dispose();
    },
  };
  const nav = createNav(() => { poll(); return pads; }, (id) => { if (hub.active !== id) use(id); });

  const wires: [EventTarget, string, unknown][] = [
    [window, 'keydown', kd], [window, 'keyup', ku], [window, 'mousedown', md], [window, 'mouseup', pu],
    [window, 'pointermove', mm], [window, 'wheel', wh], [window, 'contextmenu', cm], [window, 'blur', blur], [document, 'pointerlockchange', lk],
  ];
  for (const [t, k, f] of wires) t.addEventListener(k, f as EventListener);
  void (navigator as { keyboard?: { getLayoutMap?(): Promise<Map<string, string>> } }).keyboard?.getLayoutMap?.().then((m) => m.forEach((v, k) => { if (/^Key/.test(k) || v.length === 1) printed.set(k, v); })).catch(() => {});
  hub.apply(settings); use(matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0 ? 'touch' : 'mouse');
  return hub;
}
