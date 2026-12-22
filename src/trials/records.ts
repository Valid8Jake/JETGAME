/** Best times, medals and which rows are open. Kept in the player's profile, one entry overall and one for each jet. */
import type { App, JetId, Profile } from '@/contracts';
import { LEVELS, medalFor, type Level, type Medal } from './levels';

type Book = Pick<Profile, 'trials'>;
export const bestOf = (p: Book, l: Level): number | null => p.trials[l.id]?.best ?? null;
export const medalOf = (p: Book, l: Level): Medal | null => { const b = bestOf(p, l); return b === null ? null : medalFor(l, b); };
/** Bronze on three levels opens the next row. */
export function isOpen(p: Book, l: Level): boolean {
  return l.tier === 0 || LEVELS.filter((x) => x.tier === l.tier - 1 && medalOf(p, x)).length >= 3;
}
/** Ghost of one leg. Pole Position keeps one for each map. */
export const ghostOf = (p: Book, l: Level, leg = 0): number[] | null => p.trials[leg ? `${l.id}/${leg}` : l.id]?.ghost ?? null;

export interface Finished { time: number; jet: JetId; splits: number[]; ghosts: number[][] }
/** Files a finished run. Says what it beat. */
export function record(p: Book, l: Level, r: Finished): { best: boolean; before: number | null } {
  const before = bestOf(p, l), mine = `${l.id}:${r.jet}`, best = before === null || r.time < before;
  if (!p.trials[mine] || r.time < p.trials[mine].best) p.trials[mine] = { best: r.time, jet: r.jet, splits: [] };
  if (best) r.ghosts.forEach((ghost, i) => { p.trials[i ? `${l.id}/${i}` : l.id] = { best: r.time, jet: r.jet, splits: i ? [] : r.splits, ghost }; });
  return { best, before };
}
/** The running app. Modes are only handed the match, and records live in the profile. */
export const theApp = (): App | undefined => (globalThis as { app?: App }).app;
