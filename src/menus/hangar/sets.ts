import type { JetId, Loadout, MatchSetup, WeaponId } from '@/contracts';
import { fits, roundsFor, WEAPON_ORDER, WEAPONS } from '@/combat/weapons';
import { SPECS } from '@/flight/specs';
type Stations = Loadout['stations'];
/** The design's three ready-made sets. */
const SETS: [string, Stations][] = [
  ['Dogfight', ['heat', 'radar', 'heat', 'swarm']], ['All-rounder', ['heat', 'radar', 'laser', 'laser']], ['Ground', ['heat', 'tank', 'antirad', 'bunker']],
];
/** What flies in a locked weapon's place until it arrives. */
const INSTEAD: Partial<Record<WeaponId, WeaponId>> = { long: 'radar', swarm: 'radar', rocket: 'laser', tank: 'laser', antirad: 'laser', cruise: 'laser' };
export const isOpen = (id: WeaponId) => WEAPONS[id].stage1;
export const openOr = (id: WeaponId): WeaponId => (isOpen(id) ? id : (INSTEAD[id] ?? 'heat'));
export const READY_SETS = SETS.map(([name, s]) => ({ name, stations: s.map(openOr) as Stations }));
export const choices = (station: number) => WEAPON_ORDER.filter((id) => isOpen(id) && fits(id, station));
/** Next weapon that may hang at a station. */
export function nextFor(id: WeaponId, station: number): WeaponId { const c = choices(station); return c[(c.indexOf(id) + 1) % c.length]; }
export const setIndex = (s: Stations) => READY_SETS.findIndex((r) => r.stations.every((id, i) => id === s[i]));
/** Why a weapon cannot hang there, or null if it can. */
export function refusal(id: WeaponId, station: number): string | null {
  if (!isOpen(id)) return 'Locked for now. It arrives in a later update.';
  if (fits(id, station)) return null;
  return station === 0 ? 'Wingtips only take heat seekers and radar missiles.' : 'Too heavy for the wing. Hang it under the belly.';
}
export const rounds = (jet: JetId, id: WeaponId) => roundsFor(id, SPECS[jet].rounds, jet);
/** Old saves or a locked jet must never reach a match. */
export function tidy(l: Loadout): Loadout {
  const s = l.stations.map((id, i) => { const w = WEAPONS[id] ? openOr(id) : 'heat'; return fits(w, i) ? w : choices(i)[0]; }) as Stations;
  return { ...l, jet: SPECS[l.jet]?.stage1 ? l.jet : 'f22', stations: s };
}
/** The setup with what each person picked on the way to their jet. */
export function withLoadouts(setup: MatchSetup, picked: Record<string, Loadout | undefined>): MatchSetup {
  return { ...setup, players: setup.players.map((p) => ({ ...p, loadout: picked[p.id] ?? p.loadout })) };
}
