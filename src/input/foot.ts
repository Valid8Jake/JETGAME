import type {} from '@/contracts';
/**
 * On-foot input. A mode calls hub.readFoot(out, view) once a tick for as long as the player is on foot; the first tick without it
 * hands the controls back to the aircraft. What the fields mean:
 * moveX, moveY, lookX, lookY: sticks, -1..1, + right, + forward and + up, round dead zone, no curve.
 * turnX, turnY: radians to turn this tick from the mouse or a thumb, + right and + up, speed already in.
 * Up always looks up. The "Climb with" setting is about flying and does not flip it.
 */
declare module '@/contracts' {
  interface FootInput { turnX: number; turnY: number; /** One tick, 0 = none. */ pick: 0 | 1 | 2 | 3 | 4; /** One tick. */ grenade: boolean }
  interface InputHub { readFoot(out: import('@/contracts').FootInput, view: import('@/contracts').ViewInput): void }
}
/** What the touch buttons need to know from the soldier. */
export interface FootHelp {
  /** Touch fires by itself while this is true. */
  onTarget(): boolean;
  /** Shows the use button. A string becomes its label, such as 'BREACH'. */
  canUse(): boolean | string;
  /** On the next-weapon button, such as 'RIFLE 24'. */
  weapon?(): string;
}
let help: FootHelp | null = null;
/** Set on the way out of the aircraft, null when the mode ends. */
export const setFootHelp = (h: FootHelp | null) => { help = h; };
export const footHelp = () => help;
