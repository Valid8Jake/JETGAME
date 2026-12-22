import type { Game, GameEvent } from '@/contracts';
import { WEAPONS } from '@/combat/weapons';
import { fmtKm } from '@/core/units';
import { SPECS } from '@/flight';
type Down = Extract<GameEvent, { t: 'down' }>;
const GROUND = { sam: 'SAM site', radar: 'Radar', truck: 'Truck', ship: 'Patrol boat', bunker: 'Bunker', jet: 'Jet' } as const;
export const weaponName = (w: string) => (w === 'gun' ? 'Gun' : w === 'sam' ? 'SAM' : w === 'crash' ? 'Crash' : (WEAPONS[w as keyof typeof WEAPONS]?.name ?? w));
/** "Su-57 Felon. Radar missile, 2.4 KM" */
export function killLine(g: Game, e: Down): string {
  const jet = g.jets.get(e.target), kind = g.targets.get(e.target)?.kind;
  const who = jet ? SPECS[jet.loadout.jet].name : kind ? GROUND[kind] : 'Target';
  return `${who}. ${weaponName(e.weapon)}, ${fmtKm(e.dist)} KM`;
}
export interface SkillFacts { cobraAgo: number; missilesFired: number; roundsLeft: number; savedMate: boolean }
/** The extra lines for skill. */
export function skillLines(e: Pick<Down, 'weapon' | 'dist'>, f: SkillFacts): string[] {
  const out: string[] = [], missile = e.weapon !== 'gun' && e.weapon !== 'crash';
  if (f.cobraAgo < 3) out.push('Cobra kill');
  if (e.weapon === 'gun' && f.missilesFired === 0) out.push('Guns only');
  if (missile && e.dist > 5000) out.push('Long shot');
  if (missile && f.roundsLeft === 0) out.push('Last bullet');
  if (f.savedMate) out.push('Saved your mate');
  return out;
}
