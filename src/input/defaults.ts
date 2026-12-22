import type { Action, Binding, Bindings, FootInput } from '@/contracts';
import './foot';
type Row = Partial<Record<Action, [Binding | null, Binding | null]>>;
const b = (a: string, c?: string): [Binding | null, Binding | null] => {
  const one = (s?: string): Binding | null => (s ? (s.endsWith('+hold') ? { code: s.slice(0, -5), hold: true } : { code: s }) : null);
  return [one(a), one(c)];
};
/** Defaults from BUILD-SPEC section 5b. Pad numbers follow the browser's standard gamepad layout. DJI sticks are put in that layout by its setup. */
export function defaultBindings(): Bindings {
  const mouseAir: Row = {
    go: b('KeyW'), brake: b('KeyS'), rollLeft: b('KeyA'), rollRight: b('KeyD'), boost: b('ShiftLeft'), gun: b('Mouse0'), fire: b('Mouse2', 'KeyF'),
    swap: b('KeyQ', 'WheelDown'), flare: b('KeyX'), view: b('Space', 'KeyV'), lookBehind: b('KeyR'), lookTarget: b('KeyT'), missileCam: b('KeyC'),
    level: b('KeyZ'), use: b('KeyE'), pause: b('Escape'), recentre: b('Home'), station1: b('Digit1'), station2: b('Digit2'), station3: b('Digit3'), station4: b('Digit4'),
  };
  const mouseFoot: Row = {
    go: b('KeyW'), brake: b('KeyS'), rollLeft: b('KeyA'), rollRight: b('KeyD'), shoot: b('Mouse0'), aim: b('Mouse2'), reload: b('KeyR'), swap: b('KeyQ', 'WheelDown'),
    sprint: b('ShiftLeft'), crouch: b('KeyC'), jump: b('Space'), use: b('KeyE'), pause: b('Escape'), station1: b('Digit1'), station2: b('Digit2'), station3: b('Digit3'), station4: b('Digit4'), grenade: b('KeyG'),
  };
  const sticks = (): Row => ({ go: b('Axis1-'), brake: b('Axis1+'), rollLeft: b('Axis0-'), rollRight: b('Axis0+'), aimX: b('Axis2+'), aimY: b('Axis3+') });
  const padAir = (): Row => ({
    ...sticks(), boost: b('Pad6'), gun: b('Pad7'), fire: b('Pad5'), swap: b('Pad2'),
    flare: b('Pad4'), view: b('Pad3'), lookBehind: b('Pad1'), lookTarget: b('Pad11'), recentre: b('Pad11+hold'), missileCam: b('Pad5+hold'), level: b('Pad10'), use: b('Pad0'), pause: b('Pad9'),
    station1: b('Pad12'), station2: b('Pad15'), station3: b('Pad13'), station4: b('Pad14'),
  });
  const padFoot = (): Row => ({ ...sticks(), shoot: b('Pad7'), aim: b('Pad6'), reload: b('Pad2'), use: b('Pad2+hold'), swap: b('Pad3'), grenade: b('Pad5'), sprint: b('Pad10'), crouch: b('Pad1'), jump: b('Pad0'), pause: b('Pad9'), station1: b('Pad12'), station2: b('Pad15'), station3: b('Pad13'), station4: b('Pad14') });
  return {
    mouse: { air: mouseAir, foot: mouseFoot },
    ps5: { air: padAir(), foot: padFoot() }, pad: { air: padAir(), foot: padFoot() },
    dji: { air: { ...sticks(), gun: b('Pad0'), fire: b('Pad1'), boost: b('Pad2'), missileCam: b('Pad1+hold') }, foot: sticks() },
    touch: { air: {}, foot: {} },
  };
}
export const blankInput = () => ({ aimX: 0, aimY: 0, roll: 0, throttle: 0.5, boost: false, gun: false, fire: false, swap: false, flare: false, level: false, use: false, fireHeld: false, pick: 0 as const, stick: false });
export const blankView = () => ({ view: false, pause: false, recentre: false, missileCam: false, lookBehind: false, lookTarget: false });
export const blankFoot = (): FootInput => ({ moveX: 0, moveY: 0, lookX: 0, lookY: 0, sprint: false, crouch: false, aim: false, shoot: false, jump: false, reload: false, swap: false, use: false, turnX: 0, turnY: 0, pick: 0, grenade: false });
