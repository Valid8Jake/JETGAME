import type { Settings } from '@/contracts';
export type Skill = Settings['difficulty'];
export interface SkillSpec {
  /** Seconds between something happening and the pilot acting on it. */
  react: number;
  /** How far the aim wanders, radians. */
  wobble: number;
  /** Share of the jet's turn rate the pilot dares to plan corners with. A slow hand leaves more room. */
  nerve: number;
  /** Seconds between missiles, and how long it holds a full lock before it dares to fire. */
  patience: number; settle: number;
  /** Fires at someone a friend already has a missile on the way to. */
  gang: boolean;
  /** Chance that a flare goes out in time. */
  flares: number;
  /** Most it pulls on the stick in a fight, 1 = all of it. Less is easier to follow and easier to shake off. */
  pull: number;
  /** The gun: seconds of fire, seconds of rest, and how close it wants to be, metres. */
  burst: number; rest: number; reach: number;
  /** Lets a close pursuer fly past with a cobra. */
  cobra: boolean;
}
/**
 * The jets are the same for everyone. Set for people, not for other bots: Jake found the first version "way too hard", so on
 * 2026-12-24 every level went down by more than one step. Ace is now about what normal was.
 */
export const SKILLS: Record<Skill, SkillSpec> = {
  easy: { react: 0.95, wobble: 0.1, nerve: 0.5, patience: 12, settle: 1.6, gang: false, flares: 0.1, pull: 0.65, burst: 0.45, rest: 2.2, reach: 500, cobra: false },
  normal: { react: 0.6, wobble: 0.065, nerve: 0.68, patience: 8, settle: 0.9, gang: false, flares: 0.3, pull: 0.82, burst: 0.65, rest: 1.4, reach: 680, cobra: false },
  ace: { react: 0.38, wobble: 0.04, nerve: 0.86, patience: 5, settle: 0.5, gang: true, flares: 0.65, pull: 0.88, burst: 0.9, rest: 0.8, reach: 780, cobra: true },
};
