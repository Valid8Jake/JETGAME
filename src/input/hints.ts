import type { Action, DeviceId, Input } from '@/contracts';
import { at, CREAM, INK, MONO } from '@/ui/kit';
import { extras, saveExtras } from './extras';
import { host } from './host';
/** The stick that steers, or the other one. Swapping them is for ordinary controllers only. */
const side = (steer: boolean, d: DeviceId) => (steer !== (extras.swapSticks && d !== 'dji') ? 'Right' : 'Left');
const steerHint = (d: DeviceId) => (d !== 'dji' && extras.padStyle === 'stick' ? `${side(true, d)} stick banks the jet. Pull back to turn and climb` : `${side(true, d)} stick steers. Pull back to climb`);
/** The first flight teaches by doing: one hint at a time, gone as soon as you have done it. Off in Settings, Hints. */
export function createHints(prompt: (a: Action) => string, device: () => DeviceId) {
  type Lesson = [text: () => string, done: (i: Input) => boolean, ticks: number];
  const shoot: Lesson = [() => `${prompt('gun')} for the gun, ${prompt('fire')} for a missile`, (i) => i.gun || i.fire, 1];
  const jet: Lesson[] = [
    [() => ({ mouse: 'Move the mouse to steer. Pull back to climb', touch: 'Slide your left thumb to steer. Pull down to climb' } as Record<string, string>)[device()] ?? steerHint(device()), (i) => Math.hypot(i.stick ? i.roll : i.aimX, i.aimY) > 0.35, 45],
    [() => (device() === 'mouse' ? `Hold ${prompt('go')} to go, ${prompt('brake')} to brake` : `${side(false, device())} stick forward to go, back to brake`), (i) => i.throttle > 0.7, 45],
    [() => `Hold ${prompt('boost')} to boost`, (i) => i.boost, 30],
    shoot,
  ];
  const heli: Lesson[] = [
    [() => ({ mouse: 'Move the mouse to turn. Pull back to climb', touch: 'Slide your left thumb to turn. Pull down to climb' } as Record<string, string>)[device()] ?? `${side(true, device())} stick turns. Pull back to climb`, (i) => Math.hypot(i.stick ? i.roll : i.aimX, i.aimY) > 0.35, 45],
    [() => (device() === 'mouse' ? `Hold ${prompt('go')} to go. Let go to hover` : device() === 'touch' ? 'Hold GO to go. Let go to hover' : `${side(false, device())} stick forward to go. Let go to hover`), (i) => i.throttle > 0.7, 45],
    [() => `${prompt('gun')} for the gun, ${prompt('fire')} for a rocket`, (i) => i.gun || i.fire, 1],
  ];
  const text = document.createElement('span');
  Object.assign(text.style, { padding: '8px 18px', background: INK, color: CREAM, font: `30px/1 ${MONO}`, whiteSpace: 'nowrap' });
  const box = at({ left: 0, width: 1440, top: 262, display: 'none', justifyContent: 'center', pointerEvents: 'none' }, text);
  box.setAttribute('role', 'status');
  let n = 0, did = 0, wait = 90, wanted = true, was = jet;
  const hide = () => { box.style.display = 'none'; };
  return {
    tick(i: Input, on: boolean) {
      // Switching hints back on in Settings starts the lesson again.
      if (on && !wanted) { extras.taught = extras.taughtHeli = false; saveExtras(); n = did = 0; }
      wanted = on;
      const me = host()?.game?.me, lessons = me?.loadout.jet === 'uh60' ? heli : jet, known = lessons === heli ? 'taughtHeli' : 'taught';
      if (lessons !== was) { was = lessons; n = did = 0; }
      if (!on || extras[known] || !me?.alive) { if (box.style.display !== 'none') hide(); return; }
      // The missile window needs the room, and riding the missile needs the whole screen. The lesson waits. On a phone the small window is out of the way.
      const stage = document.querySelector<HTMLElement>('#stage');
      if (stage?.dataset.view === 'missile' || (stage?.hasAttribute('data-missile-on') && device() !== 'touch')) { hide(); return; }
      if (wait > 0) { wait--; return; }
      // Throttle is automatic on touch, so that lesson is skipped.
      if (n === 1 && device() === 'touch' && lessons === jet) n++;
      const l = lessons[n];
      if (!l) { extras[known] = true; saveExtras(); hide(); return; }
      if (!box.isConnected) stage?.append(box);
      const t = l[0]();
      if (text.textContent !== t) text.textContent = t;
      // On a phone the read-outs and start lights need the top half. In the helicopter the crosshair and the landing mark do.
      box.style.left = device() === 'touch' ? '-40px' : '0';
      box.style.top = device() === 'touch' ? '590px' : lessons === heli ? '668px' : '262px';
      box.style.display = 'flex';
      if (l[1](i) && ++did >= l[2]) { n++; did = 0; wait = 40; hide(); }
    },
    show(on: boolean) { if (!on) hide(); },
    dispose() { box.remove(); },
  };
}
