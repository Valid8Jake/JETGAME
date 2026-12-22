import type { Game, JetState, Target } from '@/contracts';
/** Numbers a mode may change for its own match, at any time. See combatRules(). */
export interface CombatRules {
  /** SAMs see jets higher than this over the ground, metres. */
  samFloor: number; samRange: number;
  /** Seconds of warning before a SAM leaves the rail, and between launches. */
  samWarn: number; samReload: number;
  /** False = radar missiles get no lock and lose the one they have, for both sides. */
  radar: boolean;
  /** How hard the guns on the ground hit. 1 = normal. */
  flak: number;
  /** Set by a mode: may this gun on the ground see this jet? Left out, guns see every jet in range. */
  sight?: (gun: Target, jet: JetState) => boolean;
  /** Set by a mode: true when it draws this ground target itself, so combat does not put a plain vehicle there. */
  drawn?: (t: Target) => boolean;
  /** False = nobody can shoot, drop or lase. */
  weapons: boolean;
  /** Ids of jets whose gun is switched off. */
  noGun: Set<string>;
}
const store = new WeakMap<Game, CombatRules>();
export function combatRules(g: Game): CombatRules {
  let r = store.get(g);
  if (!r) store.set(g, (r = { samFloor: 90, samRange: 2500, samWarn: 1.6, samReload: 7, radar: true, flak: 1, weapons: true, noGun: new Set() }));
  return r;
}
/** Just respawned: weapons pass by and nothing can lock on. */
export const isSafe = (s: JetState) => s.safe > 0;
/** Anti-aircraft guns are targets of kind 'truck' whose id starts with "gun". */
export const isGun = (t: Target) => t.kind === 'truck' && t.id.startsWith('gun');
