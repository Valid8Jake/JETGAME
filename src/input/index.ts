import type { Action, Binding, Device, DeviceId, InputHub, Settings } from '@/contracts';
import { clamp, damp } from '@/core/math';
/** Mouse, keys and standard gamepads through the bindings. Builder 4 adds DJI setup, touch, hold presses and the rest. */
export function createInput(el: HTMLElement, settings: Settings): InputHub {
  let s = settings, on = false, ax = 0, ay = 0, last = performance.now();
  const down = new Set<string>(), fresh = new Set<string>();
  const press = (c: string) => { if (!down.has(c)) fresh.add(c); down.add(c); mouse.lastUsed = performance.now(); hub.active = 'mouse'; };
  const bound = (d: DeviceId, a: Action): Binding[] => (s.bindings[d].air[a] ?? []).filter((b) => !!b) as Binding[];
  const mouse: Device = { id: 'mouse', name: 'Mouse and keys', connected: true, lastUsed: 0, read() {}, readFoot() {} };
  const pad: Device = { id: 'ps5', name: 'PS5 controller', connected: false, lastUsed: 0, read() {}, readFoot() {} };
  let padWas: boolean[] = [];
  const kd = (e: KeyboardEvent) => { if (!on) return; if (!e.metaKey && !e.ctrlKey) e.preventDefault(); if (!e.repeat) press(e.code); };
  const ku = (e: KeyboardEvent) => void down.delete(e.code);
  const md = (e: MouseEvent) => { if (!on) return; press(`Mouse${e.button}`); if (!document.pointerLockElement) void lock(); };
  const mu = (e: MouseEvent) => void down.delete(`Mouse${e.button}`);
  const mm = (e: MouseEvent) => { if (!on || !document.pointerLockElement) return; ax = clamp(ax + e.movementX / 260, -1, 1); ay = clamp(ay + (e.movementY / 260) * (s.invertY ? -1 : 1), -1, 1); hub.active = 'mouse'; };
  const wh = (e: WheelEvent) => { if (on) fresh.add(e.deltaY > 0 ? 'WheelDown' : 'WheelUp'); };
  const cm = (e: Event) => e.preventDefault();
  const blur = () => down.clear();
  // Esc frees the mouse before the page sees the key, so losing the lock counts as pause.
  const lk = () => { if (on && !document.pointerLockElement && locked) fresh.add('Escape'); locked = !!document.pointerLockElement; };
  let locked = false;
  const lock = async () => { try { await el.requestPointerLock(); } catch { /* no mouse capture here: arrow keys still steer */ } };
  addEventListener('keydown', kd); addEventListener('keyup', ku); addEventListener('mousedown', md); addEventListener('mouseup', mu);
  addEventListener('mousemove', mm); addEventListener('wheel', wh); addEventListener('contextmenu', cm); addEventListener('blur', blur);
  document.addEventListener('pointerlockchange', lk);
  const dead = (v: number, z = 0.12) => (Math.abs(v) < z ? 0 : Math.sign(v) * ((Math.abs(v) - z) / (1 - z)) ** 1.5);
  const NAMES: Record<string, string> = { Mouse0: 'Left click', Mouse2: 'Right click', Mouse1: 'Middle click', ShiftLeft: 'Shift', Escape: 'Esc', WheelUp: 'Wheel up', WheelDown: 'Wheel down', Pad0: 'Cross', Pad1: 'Circle', Pad2: 'Square', Pad3: 'Triangle', Pad4: 'L1', Pad5: 'R1', Pad6: 'L2', Pad7: 'R2', Pad9: 'Options', Pad10: 'L3', Pad11: 'R3' };
  const hub: InputHub = {
    devices: [mouse, pad], active: 'mouse',
    read(out, view) {
      const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
      const gp = navigator.getGamepads?.().find((p) => p?.mapping === 'standard') ?? null;
      pad.connected = !!gp;
      const padNow = gp ? gp.buttons.map((b) => b.pressed || b.value > 0.4) : [];
      const axes = gp ? [dead(gp.axes[0]), dead(gp.axes[1]), dead(gp.axes[2]), dead(gp.axes[3])] : [0, 0, 0, 0];
      if (padNow.some(Boolean) || axes.some(Boolean)) { hub.active = 'ps5'; pad.lastUsed = now; }
      const padIs = (c: string) => (c.startsWith('Pad') ? !!padNow[+c.slice(3)] : false);
      const held = (a: Action) => bound('mouse', a).some((b) => down.has(b.code)) || bound('ps5', a).some((b) => !b.hold && padIs(b.code));
      const hit = (a: Action) => bound('mouse', a).some((b) => fresh.has(b.code)) || bound('ps5', a).some((b) => !b.hold && padIs(b.code) && !padWas[+b.code.slice(3)]);
      const kx = (down.has('ArrowRight') ? 1 : 0) - (down.has('ArrowLeft') ? 1 : 0), ky = (down.has('ArrowDown') ? 1 : 0) - (down.has('ArrowUp') ? 1 : 0);
      if (kx || ky) { ax = damp(ax, kx, 8, dt); ay = damp(ay, ky * (s.invertY ? -1 : 1), 8, dt); }
      else { ax = damp(ax, 0, 2.6, dt); ay = damp(ay, 0, 2.6, dt); }
      const usePad = hub.active === 'ps5';
      out.aimX = usePad ? axes[2] : ax;
      out.aimY = usePad ? axes[3] * (s.invertY ? -1 : 1) : ay;
      out.roll = usePad ? axes[0] : (held('rollRight') ? 1 : 0) - (held('rollLeft') ? 1 : 0);
      out.throttle = usePad ? -axes[1] : held('brake') ? -1 : held('go') ? 1 : 0.5;
      out.boost = held('boost'); out.gun = held('gun'); out.fireHeld = held('fire'); out.use = held('use');
      out.fire = hit('fire'); out.swap = hit('swap'); out.flare = hit('flare'); out.level = held('level');
      out.pick = ([1, 2, 3, 4] as const).find((n) => hit(`station${n}`)) ?? 0;
      view.view = hit('view'); view.pause = hit('pause'); view.recentre = hit('recentre'); view.missileCam = hit('missileCam');
      view.lookBehind = held('lookBehind'); view.lookTarget = held('lookTarget');
      padWas = padNow; fresh.clear();
    },
    capture(v) { on = v; down.clear(); fresh.clear(); ax = ay = 0; if (v) void lock(); else if (document.pointerLockElement) document.exitPointerLock(); },
    apply(n) { s = n; },
    vibrate(strong, weak, ms) { void navigator.getGamepads?.().find((p) => p)?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }); },
    listen: (_d, signal) => new Promise((ok, no) => {
      const k = (e: KeyboardEvent) => { e.preventDefault(); done(); ok({ code: e.code }); };
      const done = () => removeEventListener('keydown', k, true);
      addEventListener('keydown', k, true);
      signal.addEventListener('abort', () => { done(); no(new DOMException('Cancelled', 'AbortError')); });
    }),
    prompt(a) { const c = bound(hub.active, a)[0]?.code; return c ? (NAMES[c] ?? c.replace(/^(Key|Digit)/, '')) : 'Not set'; },
    dispose() {
      removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('mousedown', md); removeEventListener('mouseup', mu);
      removeEventListener('mousemove', mm); removeEventListener('wheel', wh); removeEventListener('contextmenu', cm); removeEventListener('blur', blur);
      document.removeEventListener('pointerlockchange', lk);
    },
  };
  return hub;
}
