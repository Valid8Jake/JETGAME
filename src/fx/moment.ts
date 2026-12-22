/** The kill, BUILD-SPEC 6c, in real seconds. Pure timing, no drawing, so it can be tested. */
export const KILL = { freeze: 0, flash: 0.06, flip: 0.077, clear: 0.094, boom: 0.12, breakup: 0.4, card: 0.7, normal: 1.2, over: 2.6 } as const;
export type Cue = keyof typeof KILL;
/** Never quite 0, so real time can still be read back from world time. */
export const FROZEN = 0.0001;
const SLOW = 0.35, ORDER = Object.keys(KILL) as Cue[];
export const worldSpeed = (t: number, slow: boolean) =>
  t < KILL.flash ? FROZEN : !slow || t >= KILL.normal ? 1 : t < KILL.card ? SLOW : SLOW + ((1 - SLOW) * (t - KILL.card)) / (KILL.normal - KILL.card);
export interface Moment { t: number; done: boolean; /** Cues that fall in this step, in order. */ step(real: number): Cue[] }
export function createMoment(): Moment {
  let next = 0;
  const m: Moment = {
    t: 0, done: false,
    step(real) {
      // The first step is the frame of the hit itself.
      if (next > 0) m.t += real;
      const out: Cue[] = [];
      while (next < ORDER.length && m.t >= KILL[ORDER[next]] - 1e-6) out.push(ORDER[next++]);
      m.done = next === ORDER.length;
      return out;
    },
  };
  return m;
}
