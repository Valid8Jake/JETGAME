import type { Settings } from '@/contracts';
export type Skill = Settings['difficulty'];
export interface SkillSpec {
  /** Seconds between something happening and the pilot acting on it. */
  react: number;
  /** How far the aim wanders, radians. */
  wobble: number;
  /** Share of the jet's turn rate the pilot dares to plan corners with. A slow hand leaves more room. */
  nerve: number;
  /** Seconds between missiles. */
  patience: number;
}
/** The jets are the same for everyone. Only reaction and aim differ, and what follows from them. */
export const SKILLS: Record<Skill, SkillSpec> = {
  easy: { react: 0.6, wobble: 0.055, nerve: 0.5, patience: 7 },
  normal: { react: 0.32, wobble: 0.024, nerve: 0.68, patience: 4.5 },
  ace: { react: 0.14, wobble: 0.007, nerve: 0.86, patience: 3 },
};
