import type { App, JetId, Loadout, WeaponId } from '@/contracts';
import { fits, GUNS, roundsFor, WEAPON_ORDER, WEAPONS } from '@/combat/weapons';
import { SPECS } from '@/flight/specs';
import { SKINS } from '@/jets/skins';

type Stations = Loadout['stations'];
/** Ready-made sets: the design's three, and one for shooting from far off. */
const SETS: [string, Stations][] = [
  ['Dogfight', ['heat', 'radar', 'heat', 'swarm']], ['All-rounder', ['heat', 'radar', 'laser', 'laser']], ['Ground attack', ['heat', 'tank', 'antirad', 'bunker']], ['Long shot', ['radar', 'long', 'long', 'radar']],
];
/** What flies in a locked weapon's place until it arrives. */
const INSTEAD: Partial<Record<WeaponId, WeaponId>> = { long: 'radar', swarm: 'radar', rocket: 'laser', tank: 'laser', antirad: 'laser', cruise: 'laser' };
export const isOpen = (id: WeaponId) => WEAPONS[id].stage1;
export const openOr = (id: WeaponId): WeaponId => (isOpen(id) ? id : (INSTEAD[id] ?? 'heat'));
export const READY_SETS = SETS.map(([name, s]) => ({ name, stations: s.map(openOr) as Stations }));
export const choices = (station: number) => WEAPON_ORDER.filter((id) => isOpen(id) && fits(id, station));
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
  return { ...l, jet: SPECS[l.jet]?.stage1 ? l.jet : 'f22', stations: s, gun: l.gun && Object.hasOwn(GUNS, l.gun) ? l.gun : 'vulcan' };
}
export type Saved = NonNullable<App['profile']['saved']>;
export const SAVED = 5, NAME_MAX = 14;
/** Names to pick from without a keyboard. */
export const NAMES = ['Dogfight', 'All-rounder', 'Ground attack', 'Long shot', 'Bomber', 'Brawler', 'Night shift', 'Show-off'];
const FLOWN: [JetId, NonNullable<Loadout['gun']>, keyof typeof SKINS][] = [['f16', 'twin', 'tiger'], ['f18', 'vulcan', 'arctic'], ['f15', 'heavy', 'ghost'], ['su35', 'vulcan', 'midnight']];
export const cleanName = (n: unknown) => (typeof n === 'string' ? n.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) : '');
const whole = (l: Loadout | undefined) => !!l && Array.isArray(l.stations) && l.stations.length === 4 && typeof l.skin?.main === 'string';
/** The five saved loadouts, mended if the save is old or broken. The one in use is always what is on the jet. */
export function savedOf(p: App['profile']): Saved {
  p.loadout = tidy(p.loadout);
  const had = Array.isArray(p.saved?.list) ? p.saved.list : [], at = had.length && Number.isInteger(p.saved!.at) && p.saved!.at >= 0 && p.saved!.at < SAVED ? p.saved!.at : 0;
  const fresh = (i: number) => {
    if (!i) return { name: 'My loadout', loadout: structuredClone(p.loadout) };
    const [jet, gun, skin] = FLOWN[i - 1];
    return { name: READY_SETS[i - 1].name, loadout: tidy({ jet, gun, skin: { ...SKINS[skin] }, callsign: p.loadout.callsign, stations: [...READY_SETS[i - 1].stations] }) };
  };
  const list = Array.from({ length: SAVED }, (_, i) => (whole(had[i]?.loadout) ? { name: cleanName(had[i].name) || `Loadout ${i + 1}`, loadout: tidy(had[i].loadout) } : fresh(i)));
  list[at].loadout = structuredClone(p.loadout);
  return (p.saved = { at, list });
}
/** Put another saved loadout on the jet. */
export function useSaved(p: App['profile'], i: number) {
  const s = savedOf(p);
  s.at = ((i % SAVED) + SAVED) % SAVED;
  p.loadout = { ...structuredClone(s.list[s.at].loadout), callsign: p.loadout.callsign };
}
