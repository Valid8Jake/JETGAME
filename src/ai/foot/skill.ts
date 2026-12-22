import type { Settings } from '@/contracts';
export interface FootSkill {
  /** Seconds in plain view at 15 m before a guard is sure of what it sees. */
  notice: number;
  /** Seconds between being sure and the first round. Long enough to get behind something. */
  first: number;
  /** Aim lags this far behind a running target, seconds. */
  react: number;
  /** Half-width of the cone of fire, radians, once settled. The first burst is three times as wide. */
  spread: number;
  damage: number;
  /** Rounds in a burst, and seconds hidden between bursts. */
  burst: [number, number]; hide: [number, number];
  /** Guards that may fire at one player at once. */
  guns: number;
}
export const FOOT_SKILLS: Record<Settings['difficulty'], FootSkill> = {
  easy: { notice: 1.3, first: 1.5, react: 0.4, spread: 0.05, damage: 6, burst: [2, 3], hide: [1.8, 3.2], guns: 1 },
  normal: { notice: 0.8, first: 1, react: 0.25, spread: 0.032, damage: 8, burst: [3, 4], hide: [1.2, 2.4], guns: 2 },
  ace: { notice: 0.45, first: 0.65, react: 0.14, spread: 0.02, damage: 10, burst: [3, 6], hide: [0.8, 1.6], guns: 3 },
};
