/** What a 1v1 is doing right now, for bots and anyone else who has to play along. Read only. */
import type { DuelRule, Game } from '@/contracts';

export interface DuelState {
  rule: DuelRule;
  /** Rules with rounds: which one, whether it still counts, and seconds since it started. */
  round: number; live: boolean; time: number;
  /** Cat and mouse: id of the jet being hunted. It has no weapons and must stay low. */
  mouse: string | null;
  /** Shrinking ring: radius in metres round x 0, z 0, now. `ringAt(time + n)` from './rules' looks ahead. */
  ring: number | null;
  /** Joust: ids of those who have fired their one missile this pass. */
  spent: ReadonlySet<string>;
  /** Joust: true once the two have passed each other. */
  passed: boolean;
}
const store = new WeakMap<Game, () => DuelState>();
export const shareDuel = (g: Game, read: () => DuelState) => { store.set(g, read); };
/** Null when this match is not a 1v1. */
export const duelState = (g: Game): DuelState | null => store.get(g)?.() ?? null;
